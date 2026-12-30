import * as THREE from 'three';

/**
 * 2,400-Particle GPU 4-Wheel Splash & Rooster-Tail Spray System (Zero-CPU per frame):
 * - Emits crisp ballistic water droplets & mud clods + soft billowing spray mist
 *   from all 4 Ferrari 458 wheels (concentrated on the rear drive tires).
 * - Adapts color & texture dynamically between Rain (silvery-lit water + crimson taillight glow)
 *   and Wet Mud (dark brown mud clods & muddy splash spray).
 */
export function createWheelSpray(scene) {
  const count = 1400;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);

  let seed = 17321;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  for (let i = 0; i < count; i++) {
    seeds[i * 4] = random();     // phase
    seeds[i * 4 + 1] = random(); // lateral & speed spread
    seeds[i * 4 + 2] = random(); // particle type: <0.68 = crisp droplet/clod, >=0.68 = soft mist
    seeds[i * 4 + 3] = random(); // wheel index selector
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

  const uniforms = {
    uTime: { value: 0 },
    uSpeed: { value: 28 },
    uWet: { value: 0 },
    uMud: { value: 0 },
    uNight: { value: 0 },
    uYaw: { value: 0 },
    uCar: { value: new THREE.Vector3() },
    uPixelRatio: { value: 1 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime, uSpeed, uWet, uMud, uNight, uYaw, uPixelRatio;
      uniform vec3 uCar;

      varying float vAlpha;
      varying float vIsMist;
      varying float vIsRear;
      varying float vTone;

      void main() {
        // 65% rear drive wheels (z=+1.58), 35% front wheels (z=-1.22), exact Ferrari 458 track width (±0.88)
        float isRear = step(0.35, aSeed.w);
        float side = mod(floor(aSeed.w * 100.0), 2.0) < 1.0 ? -1.0 : 1.0;
        float axle = mix(-1.22, 1.58, isRear);
        float isMist = step(0.68, aSeed.z);

        float life = mix(0.28 + aSeed.z * 0.34, 0.45 + aSeed.z * 0.42, isMist);
        float age = fract(uTime / life + aSeed.x);
        float t = age * life;

        // Spawn directly at tire-to-road contact patch
        vec3 p = vec3(side * (0.88 + (aSeed.y - 0.5) * 0.24), 0.08, axle + 0.25);

        // Ballistic parabolic arc: outward spray + upward kick + backward rush
        float speedFactor = clamp(uSpeed / 28.0, 0.4, 2.2);
        float spreadOut = mix(0.7 + aSeed.y * 3.4, 0.5 + aSeed.y * 2.2, isMist);
        float lift = mix(1.8 + aSeed.z * 4.4, 1.6 + aSeed.z * 2.8, isMist) * (0.75 + 0.35 * isRear);
        float gravity = mix(9.8, 3.2, isMist);

        p.x += side * spreadOut * t * speedFactor;
        p.y += lift * t * speedFactor - 0.5 * gravity * t * t;
        p.z += (uSpeed * (0.36 + aSeed.y * 0.46) + 1.4) * t;

        // Rotate into car heading
        float c = cos(uYaw), s = sin(uYaw);
        p.xz = mat2(c, -s, s, c) * p.xz;

        vec4 mv = modelViewMatrix * vec4(uCar + p, 1.0);
        float dist = max(1.0, -mv.z);

        float fade = smoothstep(0.0, 0.09, age) * (1.0 - smoothstep(0.32, 1.0, age));
        vAlpha = fade * uWet * smoothstep(0.0, 0.07, p.y);
        vIsMist = isMist;
        vIsRear = isRear;
        vTone = aSeed.y;

        float baseSize = mix(2.2 + aSeed.z * 4.8, 12.0 + age * 22.0, isMist);
        gl_PointSize = clamp((baseSize * uPixelRatio * 5.2) / dist, 1.5, mix(11.0, 34.0, isMist));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uMud;
      uniform float uNight;
      varying float vAlpha;
      varying float vIsMist;
      varying float vIsRear;
      varying float vTone;

      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        uv.x *= mix(1.3, 1.0, vIsMist);
        float d = length(uv);
        if (d > 1.0) discard;

        // Crisp droplet falloff vs soft fluffy mist falloff
        float shape = vIsMist > 0.5
          ? pow(1.0 - d, 1.85) * 0.36
          : (1.0 - smoothstep(0.2, 1.0, d)) * 0.82;

        // Water spray color vs dark muddy clods/spray color
        vec3 waterCol = mix(vec3(0.58, 0.70, 0.84), vec3(0.88, 0.93, 0.98), vTone);
        vec3 mudCol = mix(vec3(0.11, 0.07, 0.04), vec3(0.28, 0.19, 0.11), vTone);
        vec3 col = mix(waterCol, mudCol, uMud);

        // Warm crimson taillight glow illuminating rear wheel spray at night!
        vec3 tailGlow = vec3(1.0, 0.22, 0.26) * vIsRear * uNight * (0.28 + 0.22 * vIsMist) * (1.0 - uMud * 0.5);
        col += tailGlow;

        float a = shape * vAlpha;
        if (a < 0.008) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);

  return {
    update(time, speed, wetness, yaw, car, mudAmount = 0, nightFactor = 0) {
      const intensity = Math.max(wetness, mudAmount * 0.95);
      points.visible = intensity > 0.1 && speed > 1;
      if (!points.visible) return;
      uniforms.uTime.value = time;
      uniforms.uSpeed.value = speed;
      uniforms.uWet.value = Math.min(1, (intensity * speed) / 20);
      uniforms.uMud.value = mudAmount;
      uniforms.uNight.value = nightFactor;
      uniforms.uYaw.value = yaw;
      uniforms.uCar.value.copy(car);
      uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 1.5);
    },
  };
}
