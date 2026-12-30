import * as THREE from 'three';
import { LANE_OFFSET, getRoadX, getRoadY } from './roadMath.js';

/**
 * STAGE 11/11 — PROCEDURAL TIRE TRACKS & WEATHER TRAILS (Zero-GC Ribbon Geometry)
 * Leaves twin continuous rear-tire tracks directly on the asphalt behind the Ferrari:
 * - Dry asphalt: subtle dark rubber performance tracks (stronger in curves!)
 * - Rain: dark cleared water channels cutting through wet puddles with glistening edges
 * - Snow: deep carved wheel tracks in snowy/slushy tarmac
 */
export function createTireTracks(scene) {
  const SEGMENTS = 56; // ~36 meters of trailing tire tracks behind the car
  const TRACK_HALF_WIDTH = 0.23;
  const WHEEL_HALF_SPAN = 1.0; // matches Ferrari 458 rear wheel track width

  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const trackUniforms = {
    uColor: { value: new THREE.Color(0x0c0e14) },
    uEdgeColor: { value: new THREE.Color(0x7aa2d4) },
    uOpacity: { value: 0.55 },
    uEdgeStrength: { value: 0.35 },
  };

  const trackMat = new THREE.ShaderMaterial({
    uniforms: trackUniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uEdgeColor;
      uniform float uOpacity;
      uniform float uEdgeStrength;
      varying vec2 vUv;

      void main() {
        // vUv.x: across tire width [0..1], vUv.y: 0 at rear tire -> 1 far behind
        float across = abs(vUv.x - 0.5) * 2.0; // 0 at center, 1 at edge

        // Realistic longitudinal tire tread grooves
        float groove = 0.78 + 0.22 * sin(vUv.x * 25.1327);
        float coreMask = (1.0 - smoothstep(0.45, 1.0, across)) * groove;

        // Subtle glistening displaced water/snow rim on outer edges of tire channel
        float rimMask = smoothstep(0.55, 0.85, across) * (1.0 - smoothstep(0.88, 1.0, across));

        // Smooth fade-in right under rear tires & long graceful fade-out behind
        float alongFade = smoothstep(0.0, 0.06, vUv.y) * pow(1.0 - vUv.y, 1.35);

        vec3 col = mix(uColor, uEdgeColor, rimMask * uEdgeStrength);
        float alpha = (coreMask * 0.85 + rimMask * uEdgeStrength * 0.55) * alongFade * uOpacity;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  function createRibbon() {
    const vertCount = (SEGMENTS + 1) * 2;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = [];

    for (let i = 0; i <= SEGMENTS; i++) {
      const v = i / SEGMENTS;
      uvs[i * 4] = 0;
      uvs[i * 4 + 1] = v;
      uvs[i * 4 + 2] = 1;
      uvs[i * 4 + 3] = v;
      if (i < SEGMENTS) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    const mesh = new THREE.Mesh(geo, trackMat);
    mesh.frustumCulled = false;
    group.add(mesh);
    return { geo, positions };
  }

  const leftRibbon = createRibbon();
  const rightRibbon = createRibbon();

  const cDry = new THREE.Color(0x0a0b10);
  const cWet = new THREE.Color(0x16100b); // rich wet muddy tire tracks in rain
  const cSnow = new THREE.Color(0x232a36);
  const cRimWet = new THREE.Color(0x5c4736); // muddy water rim
  const cRimSnow = new THREE.Color(0xe6effa);
  const cRimDry = new THREE.Color(0x1c202a);
  const tmpCol = new THREE.Color();
  const cMud = new THREE.Color(0x49301e);
  const cMudRim = new THREE.Color(0x997552);

  function updateRibbon(ribbon, travelDistance, wheelSideOffset, totalLen) {
    const pos = ribbon.positions;
    const startZOffset = 1.43; // starts right at Ferrari rear tire contact patch!
    let ptr = 0;

    for (let i = 0; i <= SEGMENTS; i++) {
      const t = i / SEGMENTS;
      const lag = startZOffset + t * totalLen;
      const wz = travelDistance - lag;
      const cx = getRoadX(wz) + LANE_OFFSET + wheelSideOffset;
      const cy = getRoadY(wz) + 0.036; // sits cleanly right on top of asphalt

      pos[ptr++] = cx - TRACK_HALF_WIDTH;
      pos[ptr++] = cy;
      pos[ptr++] = lag;

      pos[ptr++] = cx + TRACK_HALF_WIDTH;
      pos[ptr++] = cy;
      pos[ptr++] = lag;
    }

    ribbon.geo.attributes.position.needsUpdate = true;
  }

  function update({ enabled, travelDistance, wetness = 0, snowAmount = 0, mudAmount = 0, steerIntensity = 0 }) {
    group.visible = enabled;
    if (!enabled) return;

    const trailLength = 34.0;
    updateRibbon(leftRibbon, travelDistance, -WHEEL_HALF_SPAN, trailLength);
    updateRibbon(rightRibbon, travelDistance, WHEEL_HALF_SPAN, trailLength);

    // Blend track appearance smoothly across Dry -> Wet Rain -> Snow
    tmpCol.copy(cDry).lerp(cWet, wetness).lerp(cSnow, snowAmount * 0.65);
    trackUniforms.uColor.value.copy(tmpCol).lerp(cMud, mudAmount);

    tmpCol.copy(cRimDry).lerp(cRimWet, wetness).lerp(cRimSnow, snowAmount);
    trackUniforms.uEdgeColor.value.copy(tmpCol).lerp(cMudRim, mudAmount);

    const weatherBoost = Math.max(wetness, snowAmount);
    trackUniforms.uEdgeStrength.value = THREE.MathUtils.lerp(0.08, 0.72, weatherBoost);
    trackUniforms.uOpacity.value = Math.min(
      0.88,
      0.42 + weatherBoost * 0.36 + Math.min(0.25, steerIntensity * 0.4)
    );
  }

  return { update };
}
