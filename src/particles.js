import * as THREE from 'three';
import { createSoftSmokeTexture, createSnowflakeTexture } from './textures.js';

/**
 * High-Performance Weather & Smoke FX:
 * - GLSL 3D Ray-Marched FBM Volumetric Exhaust Smoke (12 optimized steps)
 * - GPU Snowstorm, Storm Rain Streaks + Road Splashes + Tire Mist
 */
export function createParticles(scene) {
  const snowTex = createSnowflakeTexture();
  const smokeTex = createSoftSmokeTexture();

  // =========================================================
  // 1. GLSL 3D RAY-MARCHED VOLUMETRIC SMOKE PLUME
  // =========================================================
  const raymarchUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.92 },
    uSmokeColor: { value: new THREE.Color(0xdbe6f5) },
    uTailLightColor: { value: new THREE.Color(0xff3848) },
    uNightFactor: { value: 0.6 },
  };

  // Bounding volume trailing directly behind the Ferrari exhaust (+Z)
  const raymarchGeo = new THREE.BoxGeometry(3.4, 2.5, 9.2);
  const raymarchMat = new THREE.ShaderMaterial({
    uniforms: raymarchUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide, // Render back faces so camera inside or outside always raymarches cleanly
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      varying vec3 vCamLocal;
      void main() {
        vLocalPos = position;
        vCamLocal = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uSmokeColor;
      uniform vec3 uTailLightColor;
      uniform float uNightFactor;

      varying vec3 vLocalPos;
      varying vec3 vCamLocal;

      const vec3 BOX_HALF = vec3(1.7, 1.25, 4.6);

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(
            mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
            mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x),
            f.y
          ),
          mix(
            mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
            mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x),
            f.y
          ),
          f.z
        );
      }

      float fbm3(vec3 p) {
        return noise3(p) * 0.64 + noise3(p * 2.1 + vec3(1.7, -1.2, 2.3)) * 0.36;
      }

      vec2 intersectBox(vec3 ro, vec3 rd) {
        vec3 inv = 1.0 / rd;
        vec3 t0 = (-BOX_HALF - ro) * inv;
        vec3 t1 = (BOX_HALF - ro) * inv;
        vec3 tmin = min(t0, t1);
        vec3 tmax = max(t0, t1);
        float tNear = max(max(tmin.x, tmin.y), tmin.z);
        float tFar = min(min(tmax.x, tmax.y), tmax.z);
        return vec2(max(tNear, 0.0), tFar);
      }

      float smokeDensity(vec3 p) {
        // p.z in [-4.6 (exhaust tip), +4.6 (far trailing plume)]
        float zNorm = clamp((p.z + BOX_HALF.z) / (2.0 * BOX_HALF.z), 0.0, 1.0);
        // Plume expands & rises softly as it trails behind the car
        float targetY = -0.62 + zNorm * 1.15;
        float radius = mix(0.28, 1.48, pow(zNorm, 0.72));
        float distFromCore = length(vec2(p.x, p.y - targetY));

        float coneMask = smoothstep(radius, radius * 0.14, distFromCore);
        float lengthMask = smoothstep(0.0, 0.16, zNorm) * smoothstep(1.0, 0.3, zNorm);
        // Smoothly fade near all 6 bounding-box walls so NO rectangular quad edge ever appears
        vec3 boxNorm = abs(p) / BOX_HALF;
        float boxFade = smoothstep(1.0, 0.68, max(boxNorm.x, max(boxNorm.y, boxNorm.z)));
        if (coneMask * lengthMask * boxFade < 0.01) return 0.0;

        // Advect 3D FBM noise backward along +Z & upward along +Y
        vec3 q = p * vec3(1.15, 1.25, 0.85) - vec3(0.0, uTime * 1.15, uTime * 5.8);
        float n = fbm3(q);
        float d = smoothstep(0.35, 0.80, n) * coneMask * lengthMask * boxFade;
        return d;
      }

      void main() {
        vec3 ro = vCamLocal;
        vec3 rd = normalize(vLocalPos - vCamLocal);

        vec2 hit = intersectBox(ro, rd);
        if (hit.x >= hit.y) discard;

        const int STEPS = 8;
        float stepLen = (hit.y - hit.x) / float(STEPS);
        float t = hit.x + stepLen * 0.5;

        vec3 accumColor = vec3(0.0);
        float transmittance = 1.0;

        for (int i = 0; i < STEPS; i++) {
          vec3 p = ro + rd * t;
          float d = smokeDensity(p);
          if (d > 0.005) {
            // Simple directional top-light + crimson taillight glow near exhaust origin
            float zNorm = clamp((p.z + BOX_HALF.z) / (2.0 * BOX_HALF.z), 0.0, 1.0);
            float topLight = clamp((p.y + 0.8) * 0.55, 0.25, 1.0);
            vec3 lit = uSmokeColor * mix(0.55, 1.15, topLight);
            float tailGlow = exp(-zNorm * 4.5) * (0.35 + 0.85 * uNightFactor);
            lit += uTailLightColor * tailGlow * 0.85;

            float alpha = 1.0 - exp(-d * stepLen * 1.65);
            accumColor += transmittance * lit * alpha;
            transmittance *= (1.0 - alpha);
            if (transmittance < 0.03) break;
          }
          t += stepLen;
        }

        float finalAlpha = (1.0 - transmittance) * uOpacity;
        if (finalAlpha < 0.01) discard;
        gl_FragColor = vec4(accumColor, finalAlpha);
      }
    `,
  });

  const raymarchMesh = new THREE.Mesh(raymarchGeo, raymarchMat);
  raymarchMesh.frustumCulled = false;
  scene.add(raymarchMesh);

  // =========================================================
  // 3. STAGE 10/11+: GPU SNOW PARTICLES
  // =========================================================
  const SNOW_COUNT = 1600;
  const snowPositions = new Float32Array(SNOW_COUNT * 3);
  const snowSeeds = new Float32Array(SNOW_COUNT * 3);

  for (let i = 0; i < SNOW_COUNT; i++) {
    snowPositions[i * 3] = (Math.random() - 0.5) * 90;
    snowPositions[i * 3 + 1] = Math.random() * 40 - 4;
    snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 90;

    snowSeeds[i * 3] = Math.random() * Math.PI * 2;
    snowSeeds[i * 3 + 1] = 0.6 + Math.random() * 1.4;
    snowSeeds[i * 3 + 2] = (Math.random() - 0.5) * 2.0;
  }

  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  snowGeo.setAttribute('aSeed', new THREE.BufferAttribute(snowSeeds, 3));

  const snowUniforms = {
    uTime: { value: 0 },
    uTravel: { value: 0 },
    uOpacity: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uMap: { value: snowTex },
    uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.5) },
  };

  const snowMat = new THREE.ShaderMaterial({
    uniforms: snowUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uTravel;
      uniform vec3 uCenter;
      uniform float uPixelRatio;
      varying float vAlpha;

      void main() {
        vec3 p = position;
        float speed = aSeed.y;
        p.y = mod(p.y - uTime * (4.5 + speed * 2.2), 40.0) - 4.0;
        p.z = mod(p.z + uTravel * 1.05, 90.0) - 45.0;
        p.x = mod(p.x + sin(uTime * 1.4 + aSeed.x) * 2.5 - uTime * 2.4, 90.0) - 45.0;

        vec3 worldPos = uCenter + p;
        vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
        float dist = max(1.0, -mvPos.z);

        gl_PointSize = clamp((135.0 * aSeed.y * uPixelRatio) / dist, 2.0, 24.0);
        vAlpha = smoothstep(50.0, 10.0, dist) * smoothstep(0.5, 3.0, dist);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        gl_FragColor = vec4(0.92, 0.96, 1.0, tex.a * vAlpha * uOpacity * 0.85);
      }
    `,
  });

  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  scene.add(snowPoints);

  // =========================================================
  // 4. STAGE 10/11+: REALISTIC STORM RAIN STREAKS + GROUND SPLASHES
  // =========================================================
  const RAIN_COUNT = 1800;
  const rainPos = new Float32Array(RAIN_COUNT * 2 * 3);
  const rainAttr = new Float32Array(RAIN_COUNT * 2 * 3);

  for (let i = 0; i < RAIN_COUNT; i++) {
    const x = (Math.random() - 0.5) * 68;
    const y = Math.random() * 34;
    const z = (Math.random() - 0.5) * 72;
    const spd = 0.85 + Math.random() * 0.75;
    const len = 0.85 + Math.random() * 1.15;

    const i0 = i * 6;
    rainPos[i0] = x; rainPos[i0 + 1] = y; rainPos[i0 + 2] = z;
    rainPos[i0 + 3] = x; rainPos[i0 + 4] = y; rainPos[i0 + 5] = z;

    const a0 = i * 6;
    rainAttr[a0] = spd; rainAttr[a0 + 1] = 0.0; rainAttr[a0 + 2] = len;
    rainAttr[a0 + 3] = spd; rainAttr[a0 + 4] = 1.0; rainAttr[a0 + 5] = len;
  }

  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  rainGeo.setAttribute('aRain', new THREE.BufferAttribute(rainAttr, 3));

  const rainUniforms = {
    uTime: { value: 0 },
    uTravel: { value: 0 },
    uOpacity: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uLightning: { value: 0 },
  };

  const rainMat = new THREE.ShaderMaterial({
    uniforms: rainUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aRain;
      uniform float uTime;
      uniform float uTravel;
      uniform vec3 uCenter;
      varying float vAlpha;
      varying float vHeadlightGlow;

      void main() {
        float spd = aRain.x;
        float isTail = aRain.y;
        float len = aRain.z;

        float windX = sin(uTime * 0.65) * 1.8 - 2.6;
        float dropY = mod(position.y - uTime * (34.0 * spd), 34.0) - 1.5;
        float dropZ = mod(position.z + uTravel * 1.18, 72.0) - 36.0;
        float dropX = mod(position.x + uTime * windX * 0.6, 68.0) - 34.0;

        vec3 offset = vec3(dropX, dropY, dropZ);
        offset += isTail * vec3(-windX * 0.08 * len, 1.35 * len, -0.58 * len);

        vec3 worldPos = uCenter + offset;
        vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
        float dist = max(1.0, -mvPos.z);

        float aheadMask = smoothstep(0.0, -18.0, offset.z) * smoothstep(-32.0, -12.0, offset.z);
        float coneWidth = smoothstep(6.5, 0.8, abs(offset.x)) * smoothstep(5.5, 0.2, offset.y);
        vHeadlightGlow = aheadMask * coneWidth;

        float distFade = smoothstep(46.0, 6.0, dist) * smoothstep(0.6, 2.2, dist);
        vAlpha = (1.0 - isTail * 0.78) * distFade;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uLightning;
      varying float vAlpha;
      varying float vHeadlightGlow;

      void main() {
        vec3 baseCol = mix(vec3(0.68, 0.82, 0.98), vec3(1.0, 0.94, 0.78), vHeadlightGlow * 0.85);
        baseCol += vec3(0.35, 0.42, 0.55) * uLightning;
        float intensity = 0.42 + vHeadlightGlow * 0.75 + uLightning * 0.35;
        gl_FragColor = vec4(baseCol, vAlpha * uOpacity * intensity);
      }
    `,
  });

  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  scene.add(rainLines);

  const SPLASH_COUNT = 200;
  const splashPos = new Float32Array(SPLASH_COUNT * 3);
  const splashSeed = new Float32Array(SPLASH_COUNT * 2);
  for (let i = 0; i < SPLASH_COUNT; i++) {
    splashPos[i * 3] = (Math.random() - 0.5) * 16;
    splashPos[i * 3 + 1] = 0.08;
    splashPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
    splashSeed[i * 2] = Math.random() * 6.28;
    splashSeed[i * 2 + 1] = 1.4 + Math.random() * 1.6;
  }
  const splashGeo = new THREE.BufferGeometry();
  splashGeo.setAttribute('position', new THREE.BufferAttribute(splashPos, 3));
  splashGeo.setAttribute('aSplash', new THREE.BufferAttribute(splashSeed, 2));

  const splashUniforms = {
    uTime: { value: 0 },
    uTravel: { value: 0 },
    uOpacity: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uMap: { value: snowTex },
    uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.5) },
  };

  const splashMat = new THREE.ShaderMaterial({
    uniforms: splashUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec2 aSplash;
      uniform float uTime;
      uniform float uTravel;
      uniform vec3 uCenter;
      uniform float uPixelRatio;
      varying float vLife;

      void main() {
        float life = fract(uTime * aSplash.y + aSplash.x);
        vec3 p = position;
        p.z = mod(p.z + uTravel, 44.0) - 22.0;
        p.y = 0.06 + sin(life * 3.14159) * 0.24;

        vec3 worldPos = uCenter + p;
        vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
        float dist = max(1.0, -mvPos.z);
        gl_PointSize = clamp((72.0 * (0.4 + life * 0.9) * uPixelRatio) / dist, 2.0, 14.0);
        vLife = sin(life * 3.14159) * smoothstep(30.0, 4.0, dist);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uOpacity;
      varying float vLife;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        gl_FragColor = vec4(0.76, 0.88, 1.0, tex.a * vLife * uOpacity * 0.45);
      }
    `,
  });

  const splashPoints = new THREE.Points(splashGeo, splashMat);
  splashPoints.frustumCulled = false;
  scene.add(splashPoints);

  // =========================================================
  // 5. TIRE WATER SPRAY MIST (Stage 9+ during rain)
  // =========================================================
  const SPRAY_COUNT = 18;
  const sprayGroup = new THREE.Group();
  scene.add(sprayGroup);
  const sprays = [];
  for (let i = 0; i < SPRAY_COUNT; i++) {
    const mat = new THREE.SpriteMaterial({
      map: smokeTex,
      color: 0xaec6e2,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sprayGroup.add(sp);
    sprays.push({
      sprite: sp,
      age: 99,
      life: 0.75,
      vel: new THREE.Vector3(),
      side: i % 2,
    });
  }
  let sprayTimer = 0;
  let sprayCursor = 0;

  function update({
    dt,
    time,
    travelDistance,
    speed,
    carPos,
    carYaw = 0,
    snowOpacity,
    rainOpacity,
    wetness = 0,
    lightningFlash = 0,
    nightFactor,
  }) {
    // 1. Ray-Marched volumetric smoke behind exhaust in wet conditions
    raymarchMesh.visible = wetness > 0.6;
    if (raymarchMesh.visible) {
      raymarchMesh.position.set(carPos.x, carPos.y + 1.05, carPos.z + 6.7);
      raymarchMesh.rotation.y = carYaw * 0.45;
      raymarchUniforms.uTime.value = time;
      raymarchUniforms.uNightFactor.value = nightFactor;
      raymarchUniforms.uSmokeColor.value.setHex(nightFactor > 0.45 ? 0xb7c9e2 : 0xeff4fb);
    }

    // 2. GPU Snow & Rain
    snowPoints.visible = snowOpacity > 0.01;
    if (snowPoints.visible) {
      snowUniforms.uTime.value = time;
      snowUniforms.uTravel.value = travelDistance;
      snowUniforms.uOpacity.value = snowOpacity;
      snowUniforms.uCenter.value.copy(carPos);
    }

    const rainVis = rainOpacity > 0.01;
    rainLines.visible = rainVis;
    splashPoints.visible = rainVis;
    if (rainVis) {
      rainUniforms.uTime.value = time;
      rainUniforms.uTravel.value = travelDistance;
      rainUniforms.uOpacity.value = rainOpacity;
      rainUniforms.uCenter.value.copy(carPos);
      rainUniforms.uLightning.value = lightningFlash;

      splashUniforms.uTime.value = time;
      splashUniforms.uTravel.value = travelDistance;
      splashUniforms.uOpacity.value = rainOpacity;
      splashUniforms.uCenter.value.copy(carPos);
    }

    // 3. Rear-tire water spray mist in wet rain / snow
    const showSpray = wetness > 0.35 || snowOpacity > 0.1;
    sprayGroup.visible = showSpray;
    if (showSpray) {
      sprayTimer += dt;
      while (sprayTimer >= 0.04) {
        sprayTimer -= 0.04;
        const p = sprays[sprayCursor];
        sprayCursor = (sprayCursor + 1) % SPRAY_COUNT;
        const s = p.side === 0 ? -0.92 : 0.92;
        p.sprite.position.set(carPos.x + s, carPos.y + 0.25, carPos.z + 1.85);
        p.age = 0;
        p.life = 0.55 + Math.random() * 0.35;
        p.vel.set(s * (1.2 + Math.random() * 1.2), 1.0 + Math.random() * 1.0, speed * 0.56 + 4.8);
      }

      for (let i = 0; i < SPRAY_COUNT; i++) {
        const p = sprays[i];
        p.age += dt;
        const t = p.age / p.life;
        if (t >= 1.0) {
          p.sprite.material.opacity = 0;
          continue;
        }
        p.sprite.position.addScaledVector(p.vel, dt);
        p.vel.y -= 1.3 * dt;
        const sc = 0.45 + t * 3.1;
        p.sprite.scale.set(sc, sc, 1);
        p.sprite.material.opacity = Math.sin(t * Math.PI) * 0.26 * Math.max(wetness, snowOpacity * 0.65);
      }
    }
  }

  return { update };
}
