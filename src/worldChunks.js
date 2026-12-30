import { createMudNormalMap } from './mudNormals.js';
import { createTreeShadowOverlay } from './treeShadows.js';
import { snowScatter } from './snowScatter.js';
import { createLightShafts } from './lightShafts.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ROAD_WIDTH,
  getRoadX,
  getRoadY,
  getTerrainHeight,
} from './roadMath.js';
import {
  createAsphaltTextures,
  createBarkTexture,
  createRockBumpTexture,
  createLightPoolTexture,
} from './textures.js';

export const CHUNK_LEN = 26;
export const CHUNK_COUNT = 11; // 286m corridor — optimal fog + max FPS balance
const ROAD_SEGMENTS = 10;
const TERRAIN_Z_SEGMENTS = 7;
const TERRAIN_X_SEGMENTS = 18;
const TERRAIN_HALF_WIDTH = 86;
const POSTS_PER_SIDE = 6;
const TREE_COUNT = 32;
const ROCK_COUNT = 10;

function seededRandom(seed) {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function createDetailedSpruceFoliageGeometry() {
  const tiers = [
    { y: 2.35, radius: 2.05, height: 2.45, radialSegs: 9, droop: 0.26 },
    { y: 3.75, radius: 1.68, height: 2.30, radialSegs: 9, droop: 0.22 },
    { y: 5.05, radius: 1.25, height: 2.15, radialSegs: 8, droop: 0.17 },
    { y: 6.25, radius: 0.78, height: 1.95, radialSegs: 8, droop: 0.11 },
  ];

  const geos = [];
  tiers.forEach((tier, tIdx) => {
    const raw = new THREE.ConeGeometry(tier.radius, tier.height, tier.radialSegs, 2, false);
    const geo = raw.index ? raw.toNonIndexed() : raw;
    const pos = geo.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      const angle = Math.atan2(z, x);
      const radialDist = Math.hypot(x, z);
      const normalizedH = (y + tier.height * 0.5) / tier.height;

      if (radialDist > 0.08 && normalizedH < 0.88) {
        const boughWave =
          Math.sin(angle * (tier.radialSegs * 0.5) + tIdx * 1.7) * 0.16 +
          Math.cos(angle * 3.0 + tIdx * 2.3) * 0.1;
        const scaleR = 1.0 + boughWave * (1.0 - normalizedH * 0.5);
        x *= scaleR;
        z *= scaleR;
        y -= (1.0 - normalizedH) * tier.droop * (0.7 + 0.3 * Math.sin(angle * 5.0 + tIdx));
      }

      pos.setXYZ(i, x, y + tier.y, z);
    }

    geo.computeVertexNormals();
    geos.push(geo);
  });

  return mergeGeometries(geos, false);
}

function createDetailedTrunkGeometry() {
  const raw = new THREE.CylinderGeometry(0.14, 0.38, 3.6, 7, 3);
  const geo = raw.index ? raw.toNonIndexed() : raw;
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const t = (y + 1.8) / 3.6;
    if (t < 0.25) {
      const flare = 1.0 + (0.25 - t) * 1.3;
      x *= flare;
      z *= flare;
    }
    pos.setXYZ(i, x, y + 1.7, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createDetailedLampGeometries() {
  const parts = [];

  const flange = new THREE.CylinderGeometry(0.28, 0.32, 0.14, 8);
  flange.translate(0, 0.52, 0);
  parts.push(flange.toNonIndexed());

  const pole = new THREE.CylinderGeometry(0.085, 0.16, 6.8, 8);
  pole.translate(0, 3.9, 0);
  parts.push(pole.toNonIndexed());

  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 6.95, 0),
    new THREE.Vector3(0.35, 7.55, 0),
    new THREE.Vector3(1.15, 7.78, 0),
    new THREE.Vector3(1.95, 7.74, 0),
  ]);
  const arm = new THREE.TubeGeometry(armCurve, 12, 0.062, 7, false);
  parts.push(arm.toNonIndexed());

  const head = new THREE.BoxGeometry(0.82, 0.14, 0.34);
  head.translate(2.15, 7.74, 0);
  parts.push(head.toNonIndexed());

  const crown = new THREE.BoxGeometry(0.64, 0.08, 0.26);
  crown.translate(2.12, 7.83, 0);
  parts.push(crown.toNonIndexed());

  const metalGeo = mergeGeometries(parts, false);

  const plinthGeo = new THREE.CylinderGeometry(0.34, 0.42, 0.52, 8);
  plinthGeo.translate(0, 0.26, 0);

  const lensGeo = new THREE.BoxGeometry(0.64, 0.06, 0.24);
  lensGeo.translate(2.18, 7.66, 0);

  const coneGeo = new THREE.ConeGeometry(4.2, 7.7, 14, 1, true);
  coneGeo.translate(2.18, 3.8, 0);

  return { metalGeo, plinthGeo, lensGeo, coneGeo };
}

/**
 * ZERO-GC Infinite Chunk Manager:
 * Every chunk allocates its BufferGeometries & InstancedMeshes ONCE at startup
 * and updates vertex arrays & matrices IN-PLACE on recycle -> silky 60 FPS with zero stutters!
 */
export function createWorldChunks(scene) {
  const shafts = createLightShafts(4);
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const { map: asphaltMap, roughnessMap: asphaltRough, bumpMap: asphaltBump } =
    createAsphaltTextures();
  asphaltMap.repeat.set(1, 2);
  asphaltRough.repeat.set(1, 2);
  asphaltBump.repeat.set(1, 2);

  const barkTex = createBarkTexture();
  const rockBumpTex = createRockBumpTexture();
  const lightPoolTex = createLightPoolTexture();

  const mudNormalMap = createMudNormalMap();
  let reflectionUniforms = {
    uReflectionMap: { value: null },
    uReflectionMatrix: { value: new THREE.Matrix4() },
    uReflectionStrength: { value: 0 }
  };
  const roadUniforms = {
    uTime: { value: 0 },
    uWetness: { value: 0 },
    uSnowAmount: { value: 0 },
    uMudAmount: { value: 0 },
  };

  const roadPBRMat = new THREE.MeshStandardMaterial({
    map: asphaltMap,
    roughnessMap: asphaltRough,
    bumpMap: asphaltBump,
    bumpScale: 0.06,
    roughness: 0.78,
    metalness: 0.08,
  });

  // GPU Wet Asphalt Puddles & Expanding Raindrop Ripples Shader (GitHub WebGL rain technique)
  roadPBRMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = roadUniforms.uTime;
    shader.uniforms.uWetness = roadUniforms.uWetness;
    shader.uniforms.uSnowAmount = roadUniforms.uSnowAmount;
    shader.uniforms.uMudAmount = roadUniforms.uMudAmount;
    shader.uniforms.uMudNormalMap = { value: mudNormalMap };
    Object.assign(shader.uniforms, reflectionUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec2 vRoadUv;
         varying vec3 vRoadWorld;`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
         vRoadUv = uv;
         vRoadWorld = (modelMatrix * vec4(position, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform float uWetness;
         uniform float uSnowAmount;
         uniform float uMudAmount;
         uniform sampler2D uMudNormalMap;
         uniform sampler2D uReflectionMap;
         uniform mat4 uReflectionMatrix;
         uniform float uReflectionStrength;
         varying vec3 vRoadWorld;
         varying vec2 vRoadUv;

         float rainHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
         }

         float soilNoise(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f*f*(3.0-2.0*f);
           return mix(mix(rainHash(i), rainHash(i+vec2(1,0)), f.x),
                      mix(rainHash(i+vec2(0,1)), rainHash(i+vec2(1,1)), f.x), f.y);
         }
         float soilFbm(vec2 p) {
           return soilNoise(p)*0.65 + soilNoise(p*2.07+13.1)*0.35;
         }

         float rainRipples(vec2 uv, float t) {
           vec2 g = uv * vec2(14.0, 26.0);
           vec2 id = floor(g);
           vec2 f = fract(g) - 0.5;
           float h = rainHash(id);
           float cycle = fract(t * (1.3 + h * 0.8) + h * 6.28);
           vec2 center = vec2(rainHash(id + 1.3) - 0.5, rainHash(id + 4.7) - 0.5) * 0.55;
           float d = length(f - center);
           float ring = (1.0 - smoothstep(0.0, 0.05, abs(d - cycle * 0.42))) * (1.0 - cycle);
           return ring;
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // Compute shared procedural masks ONCE per pixel (reused in roughness & reflection!)
         vec2 roadP = vRoadUv * vec2(10.5, 26.0);
         float roadPoolFbm = soilFbm(roadP * 0.27);
         float roadRutDist = min(
           abs(abs(vRoadUv.x - 0.733) - 0.082),
           abs(abs(vRoadUv.x - 0.267) - 0.082)
         );
         float roadRip = uWetness > 0.05 ? rainRipples(vRoadUv, uTime) : 0.0;

         float puddle = smoothstep(0.32, 0.72, sin(vRoadUv.x * 9.0) * cos(vRoadUv.y * 11.0) * 0.5 + 0.5);
         float wetDarken = mix(1.0, 0.54, uWetness * (0.55 + 0.45 * puddle));
         diffuseColor.rgb *= wetDarken;

         if (uSnowAmount > 0.005) {
           float grain = rainHash(floor(vRoadUv * vec2(170.0, 420.0)));
           float wobble = sin(vRoadUv.y * 37.6991) * 0.002 + sin(vRoadUv.y * 100.531) * 0.001;
           float wheelDist = abs(abs(vRoadUv.x - 0.5) - 0.095);
           float channel = 1.0 - smoothstep(0.021, 0.038, wheelDist + wobble + (grain - 0.5) * 0.005);
           float edgeSnow = smoothstep(0.37, 0.49, abs(vRoadUv.x - 0.5));
           vec3 snowCol = vec3(0.70, 0.79, 0.88) * (0.92 + grain * 0.09);
           vec3 packedCol = vec3(0.22, 0.30, 0.38) * (0.83 + grain * 0.24);
           vec3 snowyRoad = mix(snowCol, packedCol, channel * (1.0 - edgeSnow));
           diffuseColor.rgb = mix(diffuseColor.rgb, snowyRoad, uSnowAmount);
         }

         if (uMudAmount > 0.005) {
           float soil = soilFbm(roadP * 1.15);
           float grit = rainHash(floor(roadP * 35.0));
           float pools = smoothstep(0.49, 0.65, roadPoolFbm);
           float wobbleR = (soil - 0.5) * 0.011;
           float rut = 1.0 - smoothstep(0.024, 0.052, roadRutDist + wobbleR);
           float rim = smoothstep(0.036, 0.052, roadRutDist) * (1.0 - smoothstep(0.052, 0.080, roadRutDist));
           vec3 earth = mix(vec3(0.11, 0.06, 0.028), vec3(0.30, 0.18, 0.09), soil);
           earth *= 0.83 + grit * 0.24;
           earth = mix(earth, earth * 1.25, rim * 0.45);
           earth = mix(earth, vec3(0.055, 0.036, 0.022), max(pools * 0.78, rut * 0.78));
           diffuseColor.rgb = mix(diffuseColor.rgb, earth, uMudAmount);
         }

         if (uWetness > 0.05) {
           diffuseColor.rgb += vec3(0.45, 0.58, 0.75) * roadRip * uWetness * 0.55;
         }`
      )
      .replace(
        '#include <opaque_fragment>',
        `if (uReflectionStrength > 0.01) {
           float pool = smoothstep(0.42, 0.60, roadPoolFbm);
           float rutWater = (1.0 - smoothstep(0.022, 0.056, roadRutDist)) * (0.55 + 0.45 * uMudAmount);
           float waterMask = clamp(max(pool, rutWater), 0.0, 1.0);
           if (waterMask > 0.02) {
             vec4 projected = uReflectionMatrix * vec4(vRoadWorld, 1.0);
             vec2 ruv = projected.xy / max(projected.w, 0.0001);
             vec2 warp = vec2(sin(roadP.y * 17.0 + roadP.x * 5.0), cos(roadP.x * 21.0 - roadP.y * 9.0));
             ruv += warp * (0.0009 + roadRip * 0.004);
             float inside = step(0.0, ruv.x) * step(ruv.x, 1.0) * step(0.0, ruv.y) * step(ruv.y, 1.0) * step(0.0, projected.w);
             vec3 reflected = texture2D(uReflectionMap, clamp(ruv, 0.001, 0.999)).rgb;
             float fresnel = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.4);
             float reflectAmount = waterMask * uReflectionStrength * inside * (0.52 + 0.44 * fresnel);
             outgoingLight = mix(outgoingLight, reflected * 1.12, clamp(reflectAmount, 0.0, 0.94));
           }
         }
         ${snowScatter('uSnowAmount')}
         #include <opaque_fragment>`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         float wetPuddle = smoothstep(0.45, 0.65, roadPoolFbm);
         float tireTrackPol = 1.0 - smoothstep(0.025, 0.085, roadRutDist);
         float gritRoughness = soilNoise(roadP * 14.0);
         float dampRoughness = mix(0.44 + gritRoughness * 0.22, 0.03 + gritRoughness * 0.04, clamp(max(wetPuddle, tireTrackPol * 0.58), 0.0, 1.0));
         roughnessFactor = mix(roughnessFactor, dampRoughness, uWetness);
         roughnessFactor = mix(roughnessFactor, 0.76, uSnowAmount);
         if (uMudAmount > 0.005) {
           float wetSoil = smoothstep(0.49, 0.65, roadPoolFbm);
           float inRut = 1.0 - smoothstep(0.022, 0.048, roadRutDist);
           float mudRough = mix(0.72, 0.07, max(wetSoil, inRut * 0.88));
           roughnessFactor = mix(roughnessFactor, mudRough, uMudAmount);
         }`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         if (uMudAmount > 0.005) {
           float soilHeight = soilNoise(roadP * 2.2) * 0.045;
           float rut = 1.0 - smoothstep(0.024, 0.048, roadRutDist);
           float rim = smoothstep(0.030, 0.048, roadRutDist) * (1.0 - smoothstep(0.048, 0.078, roadRutDist));
           soilHeight += rim * 0.075 - rut * 0.065;
           vec2 slope = vec2(dFdx(soilHeight), dFdy(soilHeight));
           vec2 tileUv = vRoadUv * vec2(6.0, 16.0);
           vec3 treadNormal = texture2D(uMudNormalMap, tileUv).xyz * 2.0 - 1.0;
           slope += vec2(dot(treadNormal.xy, dFdx(tileUv)),
                         dot(treadNormal.xy, dFdy(tileUv))) * (0.45 + rut * 1.45 + rim * 0.85);
           normal = perturbNormalArb(-vViewPosition, normal, slope * uMudAmount, faceDirection);
         }`
      );
  };

  const railMat = new THREE.MeshStandardMaterial({
    color: 0xd1dbe6,
    roughness: 0.34,
    metalness: 0.78,
  });
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.55,
    metalness: 0.65,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x707b8a,
    roughness: 0.92,
    metalness: 0.04,
  });
  const reflectorRedMat = new THREE.MeshStandardMaterial({
    color: 0xff2e3d,
    emissive: 0xff1e2d,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const reflectorWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xfff3cc,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  const lampMetalMat = new THREE.MeshStandardMaterial({
    color: 0x3b4758,
    roughness: 0.38,
    metalness: 0.82,
  });
  const lampLensMat = new THREE.MeshStandardMaterial({
    color: 0xfff1cc,
    emissive: 0xffba52,
    emissiveIntensity: 0.25,
    roughness: 0.15,
  });
  const lightPoolMat = new THREE.MeshBasicMaterial({
    map: lightPoolTex,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const lampConeUniforms = { uOpacity: { value: 0.0 } };
  const lampConeMat = new THREE.ShaderMaterial({
    uniforms: lampConeUniforms,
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
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float vertical = pow(vUv.y, 1.85) * smoothstep(1.0, 0.86, vUv.y);
        float edge = pow(abs(dot(normalize(vNormalView), normalize(vViewPos))), 1.35);
        gl_FragColor = vec4(1.0, 0.82, 0.50, vertical * edge * uOpacity);
      }
    `,
  });

  const terrainUniforms = {
    uSnowAmount: { value: 0.0 },
    uSnowColor: { value: new THREE.Color(0xe6effa) },
    uSlopeThreshold: { value: 0.62 },
    uWetness: { value: 0.0 },
    uMudAmount: { value: 0.0 },
  };

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    bumpMap: rockBumpTex,
    bumpScale: 0.45,
    roughness: 0.92,
    metalness: 0.02,
    flatShading: false,
  });

  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowAmount = terrainUniforms.uSnowAmount;
    shader.uniforms.uSnowColor = terrainUniforms.uSnowColor;
    shader.uniforms.uSlopeThreshold = terrainUniforms.uSlopeThreshold;
    shader.uniforms.uWetness = terrainUniforms.uWetness;
    shader.uniforms.uMudAmount = terrainUniforms.uMudAmount;
    Object.assign(shader.uniforms, reflectionUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vWorldNormal;
         varying vec3 vTerrainWorld;
         varying float vWorldY;
         varying vec2 vSoilXZ;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
         vec4 twp = modelMatrix * vec4(transformed, 1.0);
         vTerrainWorld = twp.xyz;
         vWorldY = twp.y;
         vSoilXZ = position.xz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uSnowAmount;
         uniform vec3 uSnowColor;
         uniform float uSlopeThreshold;
         uniform float uWetness;
         uniform float uMudAmount;
         uniform sampler2D uReflectionMap;
         uniform mat4 uReflectionMatrix;
         uniform float uReflectionStrength;
         varying vec3 vWorldNormal;
         varying vec3 vTerrainWorld;
         varying float vWorldY;
         varying vec2 vSoilXZ;
         float groundHash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
         float groundNoise(vec2 p) {
           vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
           return mix(mix(groundHash(i),groundHash(i+vec2(1,0)),f.x),
                      mix(groundHash(i+vec2(0,1)),groundHash(i+vec2(1,1)),f.x),f.y);
         }
         float groundFbm(vec2 p) {
           return groundNoise(p) * 0.65 + groundNoise(p * 2.07 + vec2(7.3, -4.1)) * 0.35;
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float slopeMask = smoothstep(uSlopeThreshold, uSlopeThreshold + 0.22, vWorldNormal.y);
         float altBoost = smoothstep(5.0, 22.0, vWorldY) * 0.42;
         float snowMask = clamp((slopeMask + altBoost * slopeMask) * uSnowAmount, 0.0, 1.0);

         // Compute shared terrain soil & puddle masks ONCE per pixel (reused in roughness & reflection!)
         float soilMacro = groundFbm(vSoilXZ * 0.14);
         float soilGrain = groundNoise(vSoilXZ * 2.4);
         float mudPoolNoise = groundFbm(vSoilXZ * 0.26 + vec2(3.1, -5.7));

         float lowGround = smoothstep(12.0, 1.2, vWorldY);
         float flatArea = smoothstep(0.42, 0.86, vWorldNormal.y);
         float mudMix = clamp(max(uMudAmount, uWetness * 0.65), 0.0, 1.0);
         float soilCoverage = clamp((soilMacro * 0.85 + 0.15) * lowGround * (0.4 + 0.6 * flatArea), 0.0, 1.0);

         vec3 dryEarth = mix(vec3(0.24, 0.18, 0.12), vec3(0.35, 0.27, 0.19), soilGrain);
         vec3 wetMudCol = mix(vec3(0.08, 0.055, 0.036), vec3(0.16, 0.11, 0.072), soilGrain);
         vec3 earthCol = mix(dryEarth, wetMudCol, clamp(0.25 + mudMix * 0.75, 0.0, 1.0));

         float mudPuddle = smoothstep(0.48, 0.72, mudPoolNoise) * mudMix * flatArea * lowGround;
         earthCol = mix(earthCol, vec3(0.045, 0.038, 0.032), mudPuddle * 0.72);

         diffuseColor.rgb *= 0.82 + soilGrain * 0.34;
         diffuseColor.rgb = mix(diffuseColor.rgb, earthCol, soilCoverage * (0.52 + mudMix * 0.42));
         diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor * (0.92 + soilGrain * 0.08), snowMask);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         roughnessFactor = mix(roughnessFactor, 0.36, mudMix * lowGround * 0.65);
         roughnessFactor = mix(roughnessFactor, 0.09, mudPuddle);
         roughnessFactor = mix(roughnessFactor, 0.48, clamp(slopeMask * uSnowAmount, 0.0, 1.0));`
      )
      .replace(
        '#include <opaque_fragment>',
        `if (uReflectionStrength > 0.01 && mudPuddle > 0.02) {
           vec4 tProj = uReflectionMatrix * vec4(vTerrainWorld, 1.0);
           vec2 truv = tProj.xy / max(tProj.w, 0.0001);
           float tInside = step(0.0, truv.x) * step(truv.x, 1.0) * step(0.0, truv.y) * step(truv.y, 1.0) * step(0.0, tProj.w);
           vec3 tRefl = texture2D(uReflectionMap, clamp(truv, 0.001, 0.999)).rgb;
           float tFres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.5);
           outgoingLight = mix(outgoingLight, tRefl * 1.08, clamp(mudPuddle * uReflectionStrength * tInside * (0.48 + 0.42 * tFres), 0.0, 0.88));
         }
         ${snowScatter('snowMask')}
         #include <opaque_fragment>`
      );
  };

  const trunkGeo = createDetailedTrunkGeometry();
  const trunkMat = new THREE.MeshStandardMaterial({
    map: barkTex,
    roughness: 0.94,
    metalness: 0.02,
  });

  const foliageGeo = createDetailedSpruceFoliageGeometry();
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
  });

  foliageMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowAmount = terrainUniforms.uSnowAmount;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vTreeNormal;`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
         vTreeNormal = normalize(objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uSnowAmount;
         varying vec3 vTreeNormal;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float treeSnow = smoothstep(0.24, 0.62, vTreeNormal.y) * uSnowAmount;
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.94, 0.99), treeSnow * 0.88);`
      )
      .replace(
        '#include <opaque_fragment>',
        `${snowScatter('treeSnow')}
         #include <opaque_fragment>`
      );
  };

  const rockGeo = new THREE.IcosahedronGeometry(1.0, 1);
  {
    const pos = rockGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n = 0.82 + 0.35 * Math.sin(vx * 4.1 + vy * 3.7) * Math.cos(vz * 4.3);
      pos.setXYZ(i, vx * n, vy * n * 0.72, vz * n);
    }
    rockGeo.computeVertexNormals();
  }
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x5c6675,
    bumpMap: rockBumpTex,
    bumpScale: 0.2,
    roughness: 0.9,
    metalness: 0.05,
    flatShading: true,
  });

  // Shared static geometries reused across every chunk
  const lampGeos = createDetailedLampGeometries();
  const railPostGeo = new THREE.BoxGeometry(0.11, 0.92, 0.14);
  railPostGeo.translate(0, 0.42, 0);
  const reflectorGeo = new THREE.BoxGeometry(0.05, 0.14, 0.07);
  const lightPoolGeo = new THREE.PlaneGeometry(8.5, 9.5);
  lightPoolGeo.rotateX(-Math.PI / 2);
  const sharedPierGeo = new THREE.BoxGeometry(ROAD_WIDTH + 0.9, 4.5, CHUNK_LEN * 0.14);

  // Precomputed static index arrays & UVs (shared structure across all chunks!)
  const roadIndices = [];
  const roadUvs = new Float32Array((ROAD_SEGMENTS + 1) * 2 * 2);
  for (let i = 0; i <= ROAD_SEGMENTS; i++) {
    const t = i / ROAD_SEGMENTS;
    roadUvs[i * 4] = 0;
    roadUvs[i * 4 + 1] = t;
    roadUvs[i * 4 + 2] = 1;
    roadUvs[i * 4 + 3] = t;
    if (i < ROAD_SEGMENTS) {
      const b = i * 2;
      roadIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  function makeRailIndices(sideSign) {
    const pCount = 5;
    const idx = [];
    for (let i = 0; i < ROAD_SEGMENTS; i++) {
      const rowA = i * pCount;
      const rowB = (i + 1) * pCount;
      for (let p = 0; p < pCount - 1; p++) {
        if (sideSign > 0) {
          idx.push(rowA + p, rowB + p, rowA + p + 1, rowA + p + 1, rowB + p, rowB + p + 1);
        } else {
          idx.push(rowA + p, rowA + p + 1, rowB + p, rowA + p + 1, rowB + p + 1, rowB + p);
        }
      }
    }
    return idx;
  }
  const railIndicesL = makeRailIndices(-1);
  const railIndicesR = makeRailIndices(1);

  const terrainCols = TERRAIN_X_SEGMENTS + 1;
  const terrainRows = TERRAIN_Z_SEGMENTS + 1;
  const terrainIndices = [];
  const terrainUvs = new Float32Array(terrainCols * terrainRows * 2);
  const terrainShapedX = new Float32Array(terrainCols);
  for (let ix = 0; ix < terrainCols; ix++) {
    const signed = (ix / TERRAIN_X_SEGMENTS - 0.5) * 2.0;
    terrainShapedX[ix] = Math.sign(signed) * Math.pow(Math.abs(signed), 1.38) * TERRAIN_HALF_WIDTH;
  }
  {
    let u = 0;
    for (let iz = 0; iz < terrainRows; iz++) {
      const tz = iz / TERRAIN_Z_SEGMENTS;
      for (let ix = 0; ix < terrainCols; ix++) {
        terrainUvs[u++] = (ix / TERRAIN_X_SEGMENTS) * 4.0;
        terrainUvs[u++] = tz * 2.0;
      }
    }
    for (let iz = 0; iz < TERRAIN_Z_SEGMENTS; iz++) {
      for (let ix = 0; ix < TERRAIN_X_SEGMENTS; ix++) {
        const a = iz * terrainCols + ix;
        const b = a + 1;
        const c = (iz + 1) * terrainCols + ix;
        const d = c + 1;
        terrainIndices.push(a, b, c, b, d, c);
      }
    }
  }

  // Reusable scratch objects (zero per-frame/per-recycle allocations!)
  const dummy = new THREE.Object3D();
  const cGrass = new THREE.Color(0x274d2e);
  const cRock = new THREE.Color(0x47505e);
  const cHighRock = new THREE.Color(0x6b7585);
  const cFlatGreen = new THREE.Color(0x34d399);
  const cTmp = new THREE.Color();
  const sprucePalette = [
    new THREE.Color(0x1b452d),
    new THREE.Color(0x235437),
    new THREE.Color(0x183d2e),
    new THREE.Color(0x285a3a),
    new THREE.Color(0x1d4a3a),
  ];

  // =========================================================
  // PRE-ALLOCATED CHUNK FACTORY
  // =========================================================
  const displacementStrength = 1.0;

  function allocateChunk() {
    const group = new THREE.Group();

    // 1. Road mesh (in-place position buffer)
    const roadGeo = new THREE.BufferGeometry();
    const roadPos = new Float32Array((ROAD_SEGMENTS + 1) * 2 * 3);
    roadGeo.setAttribute('position', new THREE.BufferAttribute(roadPos, 3));
    roadGeo.setAttribute('uv', new THREE.BufferAttribute(roadUvs, 2));
    roadGeo.setIndex(roadIndices);
    const roadMesh = new THREE.Mesh(roadGeo, roadPBRMat);
    roadMesh.receiveShadow = true;
    roadMesh.frustumCulled = false;
    group.add(roadMesh);
    const treeShadow = createTreeShadowOverlay(roadGeo);
    group.add(treeShadow.mesh);
    const lightShafts = shafts.createChunk();
    group.add(lightShafts);

    // 2. Detail group (guardrails, posts, reflectors, cobra lamp, pier)
    const detailGroup = new THREE.Group();

    const railGeoL = new THREE.BufferGeometry();
    const railPosL = new Float32Array((ROAD_SEGMENTS + 1) * 5 * 3);
    railGeoL.setAttribute('position', new THREE.BufferAttribute(railPosL, 3));
    railGeoL.setIndex(railIndicesL);
    const railMeshL = new THREE.Mesh(railGeoL, railMat);
    railMeshL.frustumCulled = false;

    const railGeoR = new THREE.BufferGeometry();
    const railPosR = new Float32Array((ROAD_SEGMENTS + 1) * 5 * 3);
    railGeoR.setAttribute('position', new THREE.BufferAttribute(railPosR, 3));
    railGeoR.setIndex(railIndicesR);
    const railMeshR = new THREE.Mesh(railGeoR, railMat);
    railMeshR.frustumCulled = false;

    const postInst = new THREE.InstancedMesh(railPostGeo, postMat, POSTS_PER_SIDE * 2);
    const reflRedInst = new THREE.InstancedMesh(reflectorGeo, reflectorRedMat, POSTS_PER_SIDE);
    const reflWhiteInst = new THREE.InstancedMesh(reflectorGeo, reflectorWhiteMat, POSTS_PER_SIDE);
    postInst.frustumCulled = false;
    reflRedInst.frustumCulled = false;
    reflWhiteInst.frustumCulled = false;

    const lampGroup = new THREE.Group();
    const lampMetal = new THREE.Mesh(lampGeos.metalGeo, lampMetalMat);
    lampGroup.add(
      lampMetal,
      new THREE.Mesh(lampGeos.plinthGeo, concreteMat),
      new THREE.Mesh(lampGeos.lensGeo, lampLensMat),
      new THREE.Mesh(lampGeos.coneGeo, lampConeMat)
    );
    const lightPool = new THREE.Mesh(lightPoolGeo, lightPoolMat);
    lightPool.position.set(2.18, 0.04, 0);
    lampGroup.add(lightPool);

    const pier = new THREE.Mesh(sharedPierGeo, concreteMat);
    detailGroup.add(railMeshL, railMeshR, postInst, reflRedInst, reflWhiteInst, lampGroup, pier);
    group.add(detailGroup);

    // 3. Terrain mesh (in-place position & color buffers)
    const terrainGeo = new THREE.BufferGeometry();
    const terrainPos = new Float32Array(terrainCols * terrainRows * 3);
    const terrainCol = new Float32Array(terrainCols * terrainRows * 3);
    terrainGeo.setAttribute('position', new THREE.BufferAttribute(terrainPos, 3));
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(terrainCol, 3));
    terrainGeo.setAttribute('uv', new THREE.BufferAttribute(terrainUvs, 2));
    terrainGeo.setIndex(terrainIndices);
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    terrainMesh.frustumCulled = false;
    group.add(terrainMesh);

    // 4. Forest group (in-place InstancedMesh matrices & colors; treeShadow handles road shadows 5x faster!)
    const forestGroup = new THREE.Group();
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, TREE_COUNT);
    const foliageInst = new THREE.InstancedMesh(foliageGeo, foliageMat, TREE_COUNT);
    foliageInst.castShadow = false;
    foliageInst.receiveShadow = true;
    trunkInst.frustumCulled = false;
    foliageInst.frustumCulled = false;

    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, ROCK_COUNT);
    rockInst.receiveShadow = true;
    rockInst.frustumCulled = false;

    forestGroup.add(trunkInst, foliageInst, rockInst);
    group.add(forestGroup);

    worldGroup.add(group);
    return {
      group,
      k: 0,
      roadMesh,
      treeShadow,
      lightShafts,
      roadGeo,
      roadPos,
      detailGroup,
      railGeoL,
      railPosL,
      railGeoR,
      railPosR,
      postInst,
      reflRedInst,
      reflWhiteInst,
      lampGroup,
      pier,
      terrainGeo,
      terrainPos,
      terrainCol,
      forestGroup,
      trunkInst,
      foliageInst,
      rockInst,
    };
  }

  function updateRailInPlace(posArr, geo, k, sideSign) {
    const startWZ = k * CHUNK_LEN;
    const baseOffset = sideSign * (ROAD_WIDTH * 0.5 + 0.42);
    const ox0 = 0.0;
    const ox1 = -0.08 * sideSign;
    const ox2 = -0.02 * sideSign;
    let ptr = 0;

    for (let i = 0; i <= ROAD_SEGMENTS; i++) {
      const t = i / ROAD_SEGMENTS;
      const localZ = -t * CHUNK_LEN;
      const wz = startWZ + t * CHUNK_LEN;
      const rx = getRoadX(wz) + baseOffset;
      const ry = getRoadY(wz);

      posArr[ptr++] = rx + ox0; posArr[ptr++] = ry + 0.48; posArr[ptr++] = localZ;
      posArr[ptr++] = rx + ox1; posArr[ptr++] = ry + 0.56; posArr[ptr++] = localZ;
      posArr[ptr++] = rx + ox2; posArr[ptr++] = ry + 0.66; posArr[ptr++] = localZ;
      posArr[ptr++] = rx + ox1; posArr[ptr++] = ry + 0.76; posArr[ptr++] = localZ;
      posArr[ptr++] = rx + ox0; posArr[ptr++] = ry + 0.84; posArr[ptr++] = localZ;
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  }

  // Zero-allocation in-place chunk refill!
  function refillChunk(c, k) {
    c.k = k;
    const startWZ = k * CHUNK_LEN;
    const halfW = ROAD_WIDTH * 0.5;

    // 1. Road vertices
    let rPtr = 0;
    for (let i = 0; i <= ROAD_SEGMENTS; i++) {
      const t = i / ROAD_SEGMENTS;
      const localZ = -t * CHUNK_LEN;
      const wz = startWZ + t * CHUNK_LEN;
      const rx = getRoadX(wz);
      const ry = getRoadY(wz);

      c.roadPos[rPtr++] = rx - halfW;
      c.roadPos[rPtr++] = ry;
      c.roadPos[rPtr++] = localZ;

      c.roadPos[rPtr++] = rx + halfW;
      c.roadPos[rPtr++] = ry;
      c.roadPos[rPtr++] = localZ;
    }
    c.roadGeo.attributes.position.needsUpdate = true;
    c.roadGeo.computeVertexNormals();
    c.treeShadow.rebuild(k, TREE_COUNT, seededRandom, displacementStrength);

    // 2. W-beam guardrails, posts, reflectors, lamp & pier
    updateRailInPlace(c.railPosL, c.railGeoL, k, -1);
    updateRailInPlace(c.railPosR, c.railGeoR, k, 1);

    let pIdx = 0;
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    for (let i = 0; i < POSTS_PER_SIDE; i++) {
      const t = (i + 0.5) / POSTS_PER_SIDE;
      const localZ = -t * CHUNK_LEN;
      const wz = startWZ + t * CHUNK_LEN;
      const rx = getRoadX(wz);
      const ry = getRoadY(wz);

      dummy.position.set(rx - (halfW + 0.5), ry, localZ);
      dummy.updateMatrix();
      c.postInst.setMatrixAt(pIdx++, dummy.matrix);

      dummy.position.set(rx - (halfW + 0.34), ry + 0.66, localZ);
      dummy.updateMatrix();
      c.reflWhiteInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(rx + (halfW + 0.5), ry, localZ);
      dummy.updateMatrix();
      c.postInst.setMatrixAt(pIdx++, dummy.matrix);

      dummy.position.set(rx + (halfW + 0.34), ry + 0.66, localZ);
      dummy.updateMatrix();
      c.reflRedInst.setMatrixAt(i, dummy.matrix);
    }
    c.postInst.instanceMatrix.needsUpdate = true;
    c.reflWhiteInst.instanceMatrix.needsUpdate = true;
    c.reflRedInst.instanceMatrix.needsUpdate = true;

    const lampWZ = startWZ + CHUNK_LEN * 0.5;
    const lampSide = k % 2 === 0 ? -1 : 1;
    const midX = getRoadX(lampWZ);
    const midY = getRoadY(lampWZ);
    c.lampGroup.position.set(midX + lampSide * (halfW + 0.92), midY, -CHUNK_LEN * 0.5);
    c.lampGroup.rotation.y = lampSide < 0 ? 0 : Math.PI;
    c.pier.position.set(midX, midY - 2.35, -CHUNK_LEN * 0.5);

    // 3. Terrain vertices & vertex colors
    let ptr = 0;
    const flatMode = displacementStrength <= 0.05;
    for (let iz = 0; iz < terrainRows; iz++) {
      const tz = iz / TERRAIN_Z_SEGMENTS;
      const localZ = -tz * CHUNK_LEN;
      const wz = startWZ + tz * CHUNK_LEN;
      const roadX = getRoadX(wz);

      for (let ix = 0; ix < terrainCols; ix++) {
        const worldX = roadX + terrainShapedX[ix];
        const h = getTerrainHeight(worldX, wz, displacementStrength);

        c.terrainPos[ptr] = worldX;
        c.terrainPos[ptr + 1] = h;
        c.terrainPos[ptr + 2] = localZ;

        if (flatMode) {
          c.terrainCol[ptr] = cFlatGreen.r;
          c.terrainCol[ptr + 1] = cFlatGreen.g;
          c.terrainCol[ptr + 2] = cFlatGreen.b;
        } else {
          const rockFactor = THREE.MathUtils.clamp((h - 3.0) / 13.0, 0, 1);
          cTmp.copy(cGrass).lerp(cRock, rockFactor);
          if (h > 17.0) {
            cTmp.lerp(cHighRock, THREE.MathUtils.clamp((h - 17.0) / 14.0, 0, 1));
          }
          c.terrainCol[ptr] = cTmp.r;
          c.terrainCol[ptr + 1] = cTmp.g;
          c.terrainCol[ptr + 2] = cTmp.b;
        }
        ptr += 3;
      }
    }
    c.terrainGeo.attributes.position.needsUpdate = true;
    c.terrainGeo.attributes.color.needsUpdate = true;
    c.terrainGeo.computeVertexNormals();

    // 4. Instanced Spruce Forest & Alpine Boulders
    for (let i = 0; i < TREE_COUNT; i++) {
      const seed = k * 197 + i * 31.7;
      const r1 = seededRandom(seed);
      const r2 = seededRandom(seed + 13.3);
      const r3 = seededRandom(seed + 29.1);
      const r4 = seededRandom(seed + 51.7);

      const localZ = -r1 * CHUNK_LEN;
      const wz = startWZ + r1 * CHUNK_LEN;
      const side = r2 < 0.5 ? -1 : 1;
      const dist = halfW + 3.8 + Math.pow(r3, 1.25) * 54.0;
      const worldX = getRoadX(wz) + side * dist;
      const h = getTerrainHeight(worldX, wz, displacementStrength);

      const scale = 0.85 + r4 * 1.15;
      dummy.position.set(worldX, h - 0.3, localZ);
      dummy.rotation.set((r1 - 0.5) * 0.06, r2 * Math.PI * 2, (r3 - 0.5) * 0.06);
      dummy.scale.set(scale, scale * (0.94 + r1 * 0.36), scale);
      dummy.updateMatrix();

      c.trunkInst.setMatrixAt(i, dummy.matrix);
      c.foliageInst.setMatrixAt(i, dummy.matrix);
      c.foliageInst.setColorAt(
        i,
        sprucePalette[Math.floor(r4 * sprucePalette.length) % sprucePalette.length]
      );
    }
    // Broad shafts through gaps near the roadside. Placement is stable per chunk.
    for (let i = 0; i < 6; i++) {
      const r = seededRandom(k * 57 + i * 19.7);
      const wz = startWZ + (i + .5) / 6 * CHUNK_LEN;
      const x = getRoadX(wz) + (r < .5 ? -1 : 1) * (3 + r * 13);
      const z = -(wz - startWZ);
      shafts.place(c.lightShafts, i, x, getRoadY(wz) + 7.5, z, .7 + r * .8);
    }
    c.lightShafts.instanceMatrix.needsUpdate = true;
    c.trunkInst.instanceMatrix.needsUpdate = true;
    c.foliageInst.instanceMatrix.needsUpdate = true;
    if (c.foliageInst.instanceColor) c.foliageInst.instanceColor.needsUpdate = true;

    for (let i = 0; i < ROCK_COUNT; i++) {
      const seed = k * 409 + i * 19.3;
      const r1 = seededRandom(seed);
      const r2 = seededRandom(seed + 7.1);
      const r3 = seededRandom(seed + 23.4);

      const localZ = -r1 * CHUNK_LEN;
      const wz = startWZ + r1 * CHUNK_LEN;
      const side = r2 < 0.5 ? -1 : 1;
      const dist = halfW + 2.8 + r3 * 18.0;
      const worldX = getRoadX(wz) + side * dist;
      const h = getTerrainHeight(worldX, wz, displacementStrength);

      const s = 0.45 + r2 * 1.2;
      dummy.position.set(worldX, h + s * 0.1, localZ);
      dummy.rotation.set(r1 * 3, r2 * 3, r3 * 3);
      dummy.scale.set(s * 1.35, s * 0.78, s);
      dummy.updateMatrix();
      c.rockInst.setMatrixAt(i, dummy.matrix);
    }
    c.rockInst.instanceMatrix.needsUpdate = true;
  }

  // Allocate & populate all chunks once
  const chunks = [];
  for (let i = 0; i < CHUNK_COUNT; i++) {
    const c = allocateChunk();
    refillChunk(c, -2 + i);
    chunks.push(c);
  }

  const shaftWarmTint = new THREE.Color(0xfff4e0);

  function updateEnvironment({ snowAmount, mudAmount = 0, wetness, nightFactor, sunColor, time }) {
    shafts.uniforms.uTime.value = time || 0;
    if (sunColor) {
      shafts.uniforms.uColor.value.copy(sunColor).lerp(shaftWarmTint, 0.25);
    }
    const dayShafts = THREE.MathUtils.lerp(0.19, 0.11, nightFactor);
    shafts.uniforms.uStrength.value = dayShafts;
    for (let i = 0; i < chunks.length; i++) {
      chunks[i].lightShafts.visible = dayShafts > 0.002;
      chunks[i].treeShadow.material.opacity = THREE.MathUtils.lerp(0.54, 0.18, nightFactor);
    }
    terrainUniforms.uSnowAmount.value = snowAmount;
    terrainUniforms.uWetness.value = wetness;
    terrainUniforms.uMudAmount.value = mudAmount;
    roadUniforms.uSnowAmount.value = snowAmount;
    roadUniforms.uMudAmount.value = mudAmount;
    roadUniforms.uTime.value = time || 0;
    roadUniforms.uWetness.value = wetness;
    roadPBRMat.roughness = 0.92;
    roadPBRMat.metalness = THREE.MathUtils.lerp(0.06, 0.22, wetness);

    lampLensMat.emissiveIntensity = THREE.MathUtils.lerp(0.15, 4.6, nightFactor);
    lampConeUniforms.uOpacity.value = nightFactor * 0.22;
    lightPoolMat.opacity = nightFactor > 0.1 ? nightFactor * 0.42 : 0.0;

    reflectorRedMat.emissiveIntensity = THREE.MathUtils.lerp(0.4, 3.0, nightFactor);
    reflectorWhiteMat.emissiveIntensity = THREE.MathUtils.lerp(0.4, 2.8, nightFactor);
  }

  function update(travelDistance) {
    const currentK = Math.floor(travelDistance / CHUNK_LEN);
    const targetMinK = currentK - 2;

    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      if (c.k < targetMinK) {
        let maxK = -Infinity;
        for (let j = 0; j < chunks.length; j++) {
          if (chunks[j].k > maxK) maxK = chunks[j].k;
        }
        refillChunk(c, maxK + 1);
      }
      c.group.position.z = travelDistance - c.k * CHUNK_LEN;
    }
  }

  return {
    update,
    updateEnvironment,
    setReflectionUniforms(uniforms) { reflectionUniforms = uniforms; },
    setRoadReflectionRendering(hidden) {
      for (let i = 0; i < chunks.length; i++) {
        chunks[i].roadMesh.visible = !hidden;
        chunks[i].treeShadow.mesh.visible = !hidden;
      }
    },
  };
}
