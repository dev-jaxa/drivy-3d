import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

export const WEATHER_PHASES = [
  {
    id: 'rain',
    label: 'Ночной ливень',
    skyTop: new THREE.Color(0x090f1d),
    skyHorizon: new THREE.Color(0x1e2c44),
    fogColor: new THREE.Color(0x162236),
    fogDensity: 0.0092,
    sunColor: new THREE.Color(0x7ca2cc),
    sunIntensity: 0.85,
    sunPos: new THREE.Vector3(25, 45, -60),
    hemiSky: new THREE.Color(0x3b5275),
    hemiGround: new THREE.Color(0x121926),
    hemiIntensity: 0.65,
    nightFactor: 0.92,
    snowAmount: 0.0,
    mudAmount: 0.22,
    snowParticles: 0.0,
    rainParticles: 1.0,
    wetness: 1.0,
    stars: 0.04,
    cloudDensity: 0.9,
    bloomStrength: 0.52,
  },
  {
    id: 'mud',
    label: 'Мокрая грунтовка',
    skyTop: new THREE.Color(0x758d9e),
    skyHorizon: new THREE.Color(0xc4cfd6),
    fogColor: new THREE.Color(0xb2c0c9),
    fogDensity: 0.0062,
    sunColor: new THREE.Color(0xe4e9ee),
    sunIntensity: 1.85,
    sunPos: new THREE.Vector3(32, 42, -55),
    hemiSky: new THREE.Color(0xc7d9e8),
    hemiGround: new THREE.Color(0x6e6456),
    hemiIntensity: 1.2,
    nightFactor: 0.1,
    snowAmount: 0.0,
    mudAmount: 1.0,
    snowParticles: 0.0,
    rainParticles: 0.45,
    wetness: 0.95,
    stars: 0.0,
    cloudDensity: 0.82,
    bloomStrength: 0.14,
  },
  {
    id: 'snow',
    label: 'Снежный перевал',
    skyTop: new THREE.Color(0x91aabc),
    skyHorizon: new THREE.Color(0xe1e8ed),
    fogColor: new THREE.Color(0xcbd8e2),
    fogDensity: 0.0095,
    sunColor: new THREE.Color(0xe5efff),
    sunIntensity: 2.0,
    sunPos: new THREE.Vector3(-32, 52, -65),
    hemiSky: new THREE.Color(0xd5e5f6),
    hemiGround: new THREE.Color(0x8799ad),
    hemiIntensity: 1.45,
    nightFactor: 0.06,
    snowAmount: 1.0,
    mudAmount: 0.0,
    snowParticles: 0.72,
    rainParticles: 0.0,
    wetness: 0.08,
    stars: 0.0,
    cloudDensity: 0.8,
    bloomStrength: 0.12,
  },
  {
    id: 'sunset',
    label: 'Золотой закат',
    skyTop: new THREE.Color(0x1d1c47),
    skyHorizon: new THREE.Color(0xff6b35),
    fogColor: new THREE.Color(0xc95f3c),
    fogDensity: 0.0054,
    sunColor: new THREE.Color(0xff8c42),
    sunIntensity: 2.6,
    sunPos: new THREE.Vector3(-75, 13, -85),
    hemiSky: new THREE.Color(0xff9f68),
    hemiGround: new THREE.Color(0x3a242b),
    hemiIntensity: 0.85,
    nightFactor: 0.38,
    snowAmount: 0.08,
    mudAmount: 0.0,
    snowParticles: 0.0,
    rainParticles: 0.0,
    wetness: 0.14,
    stars: 0.18,
    cloudDensity: 0.55,
    bloomStrength: 0.42,
  },
];

function clonePhaseState(p) {
  return {
    skyTop: p.skyTop.clone(),
    skyHorizon: p.skyHorizon.clone(),
    fogColor: p.fogColor.clone(),
    fogDensity: p.fogDensity,
    sunColor: p.sunColor.clone(),
    sunIntensity: p.sunIntensity,
    sunPos: p.sunPos.clone(),
    hemiSky: p.hemiSky.clone(),
    hemiGround: p.hemiGround.clone(),
    hemiIntensity: p.hemiIntensity,
    nightFactor: p.nightFactor,
    snowAmount: p.snowAmount,
    mudAmount: p.mudAmount || 0,
    snowParticles: p.snowParticles,
    rainParticles: p.rainParticles,
    wetness: p.wetness,
    stars: p.stars,
    cloudDensity: p.cloudDensity,
    bloomStrength: p.bloomStrength,
    label: p.label,
  };
}

export function createAtmosphere(scene, renderer) {
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(0x0b162c) },
    uHorizonColor: { value: new THREE.Color(0x2c4268) },
    uSunDir: { value: new THREE.Vector3(-0.4, 0.4, -0.8).normalize() },
    uSunColor: { value: new THREE.Color(0xb8d4ff) },
    uStars: { value: 0.4 },
    uCloudDensity: { value: 0.65 },
    uTime: { value: 0 },
  };

  const skyMesh = new THREE.Mesh(
    new THREE.SphereGeometry(310, 24, 16),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uStars;
        uniform float uCloudDensity;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 3; i++) {
            v += a * noise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.58));

          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 10.0) * 0.35;
          col += uSunColor * pow(sunDot, 160.0) * 1.35;

          if (dir.y > 0.02 && uCloudDensity > 0.01) {
            vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.35 + vec2(uTime * 0.015, uTime * 0.008);
            float c = fbm(cloudUv);
            float mask = smoothstep(0.42, 0.78, c) * smoothstep(0.02, 0.22, dir.y) * uCloudDensity;
            vec3 cloudCol = mix(uHorizonColor * 1.15, vec3(0.95, 0.97, 1.0), 0.35);
            col = mix(col, cloudCol, mask * 0.65);
          }

          if (uStars > 0.02 && dir.y > 0.06) {
            vec2 starGrid = floor(dir.xz / (dir.y + 0.35) * 140.0);
            float s = hash(starGrid);
            if (s > 0.992) {
              float twinkle = 0.6 + 0.4 * sin(uTime * 3.0 + s * 100.0);
              col += vec3(0.9, 0.95, 1.0) * twinkle * uStars * smoothstep(0.06, 0.28, dir.y);
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  scene.add(skyMesh);

  const hemiLight = new THREE.HemisphereLight(0x7aa2d8, 0x233044, 0.85);
  scene.add(hemiLight);

  // Tight-frustum 512x512 shadow map focused on G63: crisp car shadows at 4x less GPU cost
  const dirLight = new THREE.DirectionalLight(0xb8d4ff, 1.8);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(512, 512);
  dirLight.shadow.camera.near = 6;
  dirLight.shadow.camera.far = 96;
  const d = 12;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  dirLight.shadow.bias = -0.0005;
  dirLight.shadow.normalBias = 0.03;
  scene.add(dirLight);
  scene.add(dirLight.target);

  const fog = new THREE.FogExp2(0x1f304d, 0.0075);
  scene.fog = fog;

  // Procedural PMREM environment map for metallic car reflections (IBL Stage 6+)
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  envScene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(20, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0x3b5998, side: THREE.BackSide })
    )
  );
  const envSun = new THREE.Mesh(
    new THREE.SphereGeometry(2.5, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xfff0d4 })
  );
  envSun.position.set(8, 10, -8);
  envScene.add(envSun);
  envScene.add(
    new THREE.Mesh(
      new THREE.CylinderGeometry(18, 18, 5, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8, side: THREE.BackSide })
    )
  );
  const envMapTexture = pmremGenerator.fromScene(envScene, 0.04).texture;
  pmremGenerator.dispose();

  let hdrSky = null;
  let hdrEnvironment = null;
  let hdrStarted = false;

  function loadHDRI() {
    if (hdrStarted) return;
    hdrStarted = true;
    new HDRLoader().load(
      '/models/snow-sky-2k.hdr',
      (texture) => {
        texture.mapping = THREE.EquirectangularReflectionMapping;
        const generator = new THREE.PMREMGenerator(renderer);
        hdrEnvironment = generator.fromEquirectangular(texture);
        generator.dispose();
        hdrSky = texture;
      },
      undefined,
      () => {
        // Keep the procedural sky and lighting if the HDR file cannot be loaded.
      }
    );
  }
  // Fallback timer so HDRI always loads even if car callback is delayed
  setTimeout(loadHDRI, 2500);

  const target = clonePhaseState(WEATHER_PHASES[0]);
  const current = clonePhaseState(WEATHER_PHASES[0]);
  let initialized = false;
  let lightningTimer = 4.0;
  let lightningFlash = 0.0;

  function computeTarget(a, b, t) {
    const s = t * t * (3 - 2 * t);
    target.skyTop.copy(a.skyTop).lerp(b.skyTop, s);
    target.skyHorizon.copy(a.skyHorizon).lerp(b.skyHorizon, s);
    target.fogColor.copy(a.fogColor).lerp(b.fogColor, s);
    target.fogDensity = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, s);
    target.sunColor.copy(a.sunColor).lerp(b.sunColor, s);
    target.sunIntensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, s);
    target.sunPos.copy(a.sunPos).lerp(b.sunPos, s);
    target.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, s);
    target.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, s);
    target.hemiIntensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, s);
    target.nightFactor = THREE.MathUtils.lerp(a.nightFactor, b.nightFactor, s);
    target.snowAmount = THREE.MathUtils.lerp(a.snowAmount, b.snowAmount, s);
    target.mudAmount = THREE.MathUtils.lerp(a.mudAmount || 0, b.mudAmount || 0, s);
    target.snowParticles = THREE.MathUtils.lerp(a.snowParticles, b.snowParticles, s);
    target.rainParticles = THREE.MathUtils.lerp(a.rainParticles, b.rainParticles, s);
    target.wetness = THREE.MathUtils.lerp(a.wetness, b.wetness, s);
    target.stars = THREE.MathUtils.lerp(a.stars, b.stars, s);
    target.cloudDensity = THREE.MathUtils.lerp(a.cloudDensity, b.cloudDensity, s);
    target.bloomStrength = THREE.MathUtils.lerp(a.bloomStrength, b.bloomStrength, s);
    target.label = t < 0.5 ? a.label : b.label;
  }

  function apply({ dt, cycleT, lockedPhaseId, carPos, time }) {
    if (lockedPhaseId) {
      const p = WEATHER_PHASES.find((w) => w.id === lockedPhaseId) || WEATHER_PHASES[0];
      computeTarget(p, p, 0);
    } else {
      const total = WEATHER_PHASES.length;
      const scaled = (((cycleT % 1) + 1) % 1) * total;
      const idxA = Math.floor(scaled) % total;
      const idxB = (idxA + 1) % total;
      computeTarget(WEATHER_PHASES[idxA], WEATHER_PHASES[idxB], scaled - Math.floor(scaled));
    }

    // Silky exponential damping across all manual weather transitions
    const blend = initialized ? 1 - Math.exp(-Math.max(dt, 0.001) * 3.2) : 1.0;
    initialized = true;

    current.skyTop.lerp(target.skyTop, blend);
    current.skyHorizon.lerp(target.skyHorizon, blend);
    current.fogColor.lerp(target.fogColor, blend);
    current.fogDensity = THREE.MathUtils.lerp(current.fogDensity, target.fogDensity, blend);
    current.sunColor.lerp(target.sunColor, blend);
    current.sunIntensity = THREE.MathUtils.lerp(current.sunIntensity, target.sunIntensity, blend);
    current.sunPos.lerp(target.sunPos, blend);
    current.hemiSky.lerp(target.hemiSky, blend);
    current.hemiGround.lerp(target.hemiGround, blend);
    current.hemiIntensity = THREE.MathUtils.lerp(current.hemiIntensity, target.hemiIntensity, blend);
    current.nightFactor = THREE.MathUtils.lerp(current.nightFactor, target.nightFactor, blend);
    current.snowAmount = THREE.MathUtils.lerp(current.snowAmount, target.snowAmount, blend);
    current.mudAmount = THREE.MathUtils.lerp(current.mudAmount, target.mudAmount, blend);
    current.snowParticles = THREE.MathUtils.lerp(current.snowParticles, target.snowParticles, blend);
    current.rainParticles = THREE.MathUtils.lerp(current.rainParticles, target.rainParticles, blend);
    current.wetness = THREE.MathUtils.lerp(current.wetness, target.wetness, blend);
    current.stars = THREE.MathUtils.lerp(current.stars, target.stars, blend);
    current.cloudDensity = THREE.MathUtils.lerp(current.cloudDensity, target.cloudDensity, blend);
    current.bloomStrength = THREE.MathUtils.lerp(current.bloomStrength, target.bloomStrength, blend);
    current.label = target.label;

    // Subtle cinematic distant storm lightning during heavy rain
    if (current.rainParticles > 0.55) {
      lightningTimer -= dt;
      if (lightningTimer <= 0) {
        lightningFlash = 0.85 + Math.random() * 0.45;
        lightningTimer = 3.8 + Math.random() * 6.5;
      }
      lightningFlash *= Math.exp(-dt * 9.5);
    } else {
      lightningFlash = 0.0;
    }

    skyMesh.position.copy(carPos);
    skyUniforms.uTopColor.value.copy(current.skyTop).offsetHSL(0, 0, lightningFlash * 0.14);
    skyUniforms.uHorizonColor.value.copy(current.skyHorizon).offsetHSL(0, 0, lightningFlash * 0.2);
    skyUniforms.uSunDir.value.copy(current.sunPos).normalize();
    skyUniforms.uSunColor.value.copy(current.sunColor);
    skyUniforms.uStars.value = current.stars;
    skyUniforms.uCloudDensity.value = current.cloudDensity;
    skyUniforms.uTime.value = time;

    fog.color.copy(current.fogColor).offsetHSL(0, 0, lightningFlash * 0.12);
    fog.density = current.fogDensity;

    dirLight.color.copy(current.sunColor);
    dirLight.intensity = current.sunIntensity + lightningFlash * 2.4;
    dirLight.position.copy(carPos).add(current.sunPos);
    dirLight.target.position.copy(carPos);

    hemiLight.color.copy(current.hemiSky);
    hemiLight.groundColor.copy(current.hemiGround);
    hemiLight.intensity = current.hemiIntensity + lightningFlash * 0.8;

    // Photorealistic 2K HDRI Sky & Image-Based Lighting (IBL)
    const hasHdr = Boolean(hdrSky && hdrEnvironment);
    skyMesh.visible = !hasHdr;
    scene.background = hasHdr ? hdrSky : null;
    if (hasHdr) {
      scene.backgroundIntensity =
        THREE.MathUtils.lerp(1.12, 0.18, current.nightFactor) + lightningFlash * 0.45;
      scene.backgroundBlurriness = THREE.MathUtils.clamp(current.fogDensity * 6.5, 0.0, 0.08);
    }

    scene.environment = hasHdr ? hdrEnvironment.texture : envMapTexture;
    scene.environmentIntensity = hasHdr
      ? THREE.MathUtils.lerp(1.22, 0.34, current.nightFactor) + lightningFlash * 0.55
      : 1.0;

    if (hasHdr) {
      dirLight.intensity *= THREE.MathUtils.lerp(0.68, 0.85, current.nightFactor);
      hemiLight.intensity *= 0.65;
    }
    current.lightningFlash = lightningFlash;

    return current;
  }

  return { apply, loadHDRI };
}
