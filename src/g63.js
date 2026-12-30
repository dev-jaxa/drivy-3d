import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRubberNormalMap } from './rubberNormals.js';
import { createWheelContactShadowTexture } from './textures.js';

export const CAR_PAINTS = {
  nero: { name: 'Nero Daytona', hex: 0x151922 },
  rosso: { name: 'Rosso Corsa', hex: 0xc8101c },
  blu: { name: 'Blu Corsa', hex: 0x0e4da4 },
  giallo: { name: 'Giallo Modena', hex: 0xeab308 },
  argento: { name: 'Argento', hex: 0x9aa4b2 },
  verde: { name: 'Verde British', hex: 0x0d5c38 },
};

/**
 * High-Efficiency Mercedes-AMG G63 Controller (Single Full-Quality Mode):
 * - Separates all 4 wheel groups (3DWheel_Front_L/R, 3DWheel_Rear_L/R) for true forward spin & steering
 * - Presses tires solidly onto asphalt with exact per-wheel contact shadows + chassis AO (zero floating)
 * - Static body baked by material for minimal draw calls
 */
export function createCar({ onLoaded } = {}) {
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);

  // Contact shadows anchored to root (always flush on asphalt)
  const shadowGroup = new THREE.Group();
  root.add(shadowGroup);

  const contactTex = createWheelContactShadowTexture();
  const wheelShadowMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.94,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const chassisShadowMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.62,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const chassisAO = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, 5.15).rotateX(-Math.PI / 2),
    chassisShadowMat
  );
  chassisAO.position.set(0, 0.022, 0.02);
  shadowGroup.add(chassisAO);

  const wheelShadowGeo = new THREE.PlaneGeometry(0.88, 1.32).rotateX(-Math.PI / 2);
  const wheelShadowMeshes = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(wheelShadowGeo, wheelShadowMat);
    m.position.set(i % 2 === 0 ? -0.96 : 0.96, 0.028, i < 2 ? -1.42 : 1.42);
    shadowGroup.add(m);
    wheelShadowMeshes.push(m);
  }

  // Headlight SpotLight + Taillight PointLight + Volumetric Cones
  const headlightSpot = new THREE.SpotLight(0xfff5dc, 0.0, 78, Math.PI / 5.0, 0.6, 1.2);
  headlightSpot.position.set(0, 1.02, -2.18);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, -0.3, -32);
  rig.add(spotTarget);
  headlightSpot.target = spotTarget;
  rig.add(headlightSpot);

  const tailPointLight = new THREE.PointLight(0xff1a2b, 1.4, 8.5, 2.0);
  tailPointLight.position.set(0, 0.95, 2.55);
  rig.add(tailPointLight);

  const beamUniforms = {
    uColor: { value: new THREE.Color(0xfff2cf) },
    uOpacity: { value: 0.2 },
  };
  const beamMat = new THREE.ShaderMaterial({
    uniforms: beamUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float along = pow(vUv.y, 1.9);
        float tipFade = smoothstep(1.0, 0.91, vUv.y);
        vec3 viewDir = normalize(vViewPos);
        float fresnel = pow(abs(dot(normalize(vNormalView), viewDir)), 1.75);
        gl_FragColor = vec4(uColor, along * tipFade * fresnel * uOpacity);
      }
    `,
  });

  const volumetricGroup = new THREE.Group();
  const coneGeo = new THREE.ConeGeometry(2.4, 21.0, 16, 1, true);
  coneGeo.translate(0, -10.5, 0);
  coneGeo.rotateX(-Math.PI / 2);
  for (const sx of [-0.74, 0.74]) {
    const beam = new THREE.Mesh(coneGeo, beamMat);
    beam.position.set(sx, 0.98, -2.18);
    beam.rotation.x = -0.05;
    volumetricGroup.add(beam);
  }
  rig.add(volumetricGroup);

  let paintMat = null;
  let wheelRadius = 0.44;
  const wheelSpinners = [];
  const frontSteerPivots = [];
  let wheelAngle = 0;

  const targetPaintColor = new THREE.Color(CAR_PAINTS.nero.hex);
  const rubberNormal = createRubberNormalMap();

  function findWheelAncestor(obj) {
    let cur = obj;
    while (cur) {
      if (/3dwheel[\s_]+(front|rear)[\s_]+[lr]/i.test(cur.name || '')) return cur;
      cur = cur.parent;
    }
    return null;
  }

  function bakeMeshList(meshList, receiveShadow = true) {
    const batches = new Map();
    const leftovers = [];
    for (const o of meshList) {
      if (Array.isArray(o.material) || o.isSkinnedMesh) {
        const copy = o.clone();
        copy.matrixAutoUpdate = false;
        copy.matrix.copy(o.matrixWorld);
        leftovers.push(copy);
        continue;
      }
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      geo.applyMatrix4(o.matrixWorld);
      const key = o.material.uuid + ':' + Object.keys(geo.attributes).sort().join(',');
      if (!batches.has(key)) batches.set(key, { mat: o.material, geos: [] });
      batches.get(key).geos.push(geo);
    }
    const out = new THREE.Group();
    for (const { mat, geos } of batches.values()) {
      const merged = mergeGeometries(geos, false);
      if (merged) {
        const m = new THREE.Mesh(merged, mat);
        m.castShadow = true;
        m.receiveShadow = receiveShadow;
        out.add(m);
      } else {
        for (const g of geos) {
          const m = new THREE.Mesh(g, mat);
          m.castShadow = true;
          m.receiveShadow = receiveShadow;
          out.add(m);
        }
      }
    }
    for (const l of leftovers) out.add(l);
    return out;
  }

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('/draco/');
  dracoLoader.setWorkerLimit(4);
  dracoLoader.preload();
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  gltfLoader.load('/models/g63.glb', ({ scene: model }) => {
    model.updateMatrixWorld(true);
    const rawBounds = new THREE.Box3().setFromObject(model);
    const rawSize = rawBounds.getSize(new THREE.Vector3());
    const rawCenter = rawBounds.getCenter(new THREE.Vector3());
    const scale = 4.6 / rawSize.z;

    const seenMats = new Set();
    const bodyMeshes = [];
    const wheelGroupsMap = new Map();

    model.traverse((o) => {
      if (!o.isMesh) return;

      const mat = o.material;
      if (mat && !Array.isArray(mat) && !seenMats.has(mat.uuid)) {
        seenMats.add(mat.uuid);
        const mName = mat.name || '';
        if (/wheel1a_3d|tire.*rubber|rubber/i.test(mName)) {
          mat.roughness = 0.96;
          mat.metalness = 0.0;
          mat.envMapIntensity = 0.22;
          mat.normalMap = rubberNormal;
          mat.normalScale = new THREE.Vector2(0.28, 0.28);
          mat.needsUpdate = true;
        } else if (/carpaint/i.test(mName)) {
          paintMat = mat;
          paintMat.metalness = 0.78;
          paintMat.roughness = 0.18;
          if ('clearcoat' in paintMat) paintMat.clearcoat = 1.0;
          paintMat.color.copy(targetPaintColor);
        } else if (/glass/i.test(mName)) {
          mat.metalness = 0.22;
          mat.roughness = 0.06;
        }
      }

      const wheelNode = findWheelAncestor(o);
      if (wheelNode) {
        if (!wheelGroupsMap.has(wheelNode)) {
          wheelGroupsMap.set(wheelNode, { name: wheelNode.name, spinMeshes: [], brakeMeshes: [] });
        }
        const isCaliper = /brake/i.test(o.name || '') || /brake/i.test(o.material?.name || '');
        if (isCaliper) wheelGroupsMap.get(wheelNode).brakeMeshes.push(o);
        else wheelGroupsMap.get(wheelNode).spinMeshes.push(o);
      } else {
        bodyMeshes.push(o);
      }
    });

    let minTireY = Infinity;
    const wheelBoxes = new Map();
    for (const [node, info] of wheelGroupsMap.entries()) {
      const box = new THREE.Box3();
      for (const m of info.spinMeshes) box.expandByObject(m);
      wheelBoxes.set(node, box);
      if (box.min.y < minTireY) minTireY = box.min.y;
    }
    if (!Number.isFinite(minTireY)) minTireY = rawBounds.min.y;

    const g63Container = new THREE.Group();
    g63Container.scale.setScalar(scale);
    g63Container.rotation.y = Math.PI;
    const groundOffsetY = -minTireY - 0.012 / scale;

    const bakedBody = bakeMeshList(bodyMeshes, true);
    bakedBody.position.set(-rawCenter.x, groundOffsetY, -rawCenter.z);
    g63Container.add(bakedBody);

    let shadowIdx = 0;
    const tmpCenter = new THREE.Vector3();
    const tmpSize = new THREE.Vector3();

    for (const [node, info] of wheelGroupsMap.entries()) {
      const box = wheelBoxes.get(node);
      box.getCenter(tmpCenter);
      box.getSize(tmpSize);
      wheelRadius = Math.max(0.32, (tmpSize.y * 0.5) * scale);

      const localX = tmpCenter.x - rawCenter.x;
      const localY = tmpCenter.y + groundOffsetY;
      const localZ = tmpCenter.z - rawCenter.z;

      const steerPivot = new THREE.Group();
      steerPivot.position.set(localX, localY, localZ);

      const spinPivot = new THREE.Group();
      const bakedSpin = bakeMeshList(info.spinMeshes, false);
      bakedSpin.position.set(-tmpCenter.x, -tmpCenter.y, -tmpCenter.z);
      spinPivot.add(bakedSpin);
      steerPivot.add(spinPivot);

      if (info.brakeMeshes.length > 0) {
        const bakedBrake = bakeMeshList(info.brakeMeshes, false);
        bakedBrake.position.set(-tmpCenter.x, -tmpCenter.y, -tmpCenter.z);
        steerPivot.add(bakedBrake);
      }

      g63Container.add(steerPivot);
      wheelSpinners.push(spinPivot);
      if (/front/i.test(info.name)) frontSteerPivots.push(steerPivot);

      if (shadowIdx < wheelShadowMeshes.length) {
        wheelShadowMeshes[shadowIdx++].position.set(-localX * scale, 0.026, -localZ * scale);
      }
    }

    rig.add(g63Container);
    dracoLoader.dispose();
    if (onLoaded) onLoaded();
  }, undefined, (err) => {
    console.error('[DRIVY] Failed to load /models/g63.glb:', err);
    if (onLoaded) onLoaded();
  });

  function setPaintColor(colorKeyOrHex) {
    if (typeof colorKeyOrHex === 'string' && CAR_PAINTS[colorKeyOrHex]) {
      targetPaintColor.setHex(CAR_PAINTS[colorKeyOrHex].hex);
    } else {
      targetPaintColor.set(colorKeyOrHex);
    }
  }

  function updateLights(nightFactor) {
    headlightSpot.intensity = THREE.MathUtils.lerp(0.0, 48.0, nightFactor);
    tailPointLight.intensity = THREE.MathUtils.lerp(0.4, 2.8, nightFactor);

    const beamAlpha = nightFactor * 0.22;
    volumetricGroup.visible = beamAlpha > 0.005;
    beamUniforms.uOpacity.value = beamAlpha;
  }

  function updateMotion(dt, speed, steerAngle, time) {
    if (paintMat) {
      paintMat.color.lerp(targetPaintColor, 1 - Math.exp(-dt * 6.5));
    }

    wheelAngle += (speed / wheelRadius) * dt;
    for (let i = 0; i < wheelSpinners.length; i++) {
      wheelSpinners[i].rotation.x = wheelAngle;
    }

    const clampedSteer = THREE.MathUtils.clamp(steerAngle * 0.55, -0.32, 0.32);
    for (let i = 0; i < frontSteerPivots.length; i++) {
      frontSteerPivots[i].rotation.y = THREE.MathUtils.lerp(
        frontSteerPivots[i].rotation.y,
        clampedSteer,
        Math.min(1, dt * 8)
      );
    }

    rig.position.y = Math.sin(time * 10.5) * 0.004;
    rig.rotation.z = THREE.MathUtils.lerp(rig.rotation.z, -steerAngle * 0.08, Math.min(1, dt * 6));
  }

  return { root, setPaintColor, updateLights, updateMotion };
}
