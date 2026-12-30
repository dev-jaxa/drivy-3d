import * as THREE from 'three';

/**
 * Volumetric Forest God Rays / Diagonal Light Shafts slicing between alpine spruces.
 * Dynamically tinted by the sun/moon color (golden at sunset, rose at dawn, silver-blue at night)
 * with drifting volumetric mist striations and soft Fresnel falloff.
 */
export function createLightShafts(count) {
  const geometry = new THREE.CylinderGeometry(0.55, 2.45, 24, 14, 1, true);
  const uniforms = {
    uTime: { value: 0 },
    uStrength: { value: 0 },
    uColor: { value: new THREE.Color(0xffedcf) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vHeight;
      varying float vRadial;
      void main() {
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * normal);
        vWorld = world.xyz;
        vNormal = n;
        vView = cameraPosition - world.xyz;
        vHeight = position.y / 24.0 + 0.5;
        vRadial = atan(position.z, position.x);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uStrength;
      uniform vec3 uColor;
      varying vec3 vWorld, vNormal, vView;
      varying float vHeight;
      varying float vRadial;
      void main() {
        float facing = abs(dot(normalize(vNormal), normalize(vView)));
        float softEdge = pow(smoothstep(0.06, 0.85, facing), 1.35);

        // Smooth fade at ground & high canopy top
        float ends = smoothstep(0.0, 0.24, vHeight) * (1.0 - smoothstep(0.68, 1.0, vHeight));

        // Subtle volumetric streaks & drifting forest mist inside each sunbeam
        float streaks = 0.72 + 0.28 * sin(vRadial * 3.0 + vWorld.z * 0.15);
        float mist = 0.78
          + 0.14 * sin(dot(vWorld, vec3(0.45, 0.25, 0.35)) + uTime * 0.35)
          + 0.08 * sin(dot(vWorld, vec3(1.1, 0.6, 0.8)) - uTime * 0.22);

        float dist = length(vView);
        float distanceFade = smoothstep(3.0, 11.0, dist) * (1.0 - smoothstep(42.0, 95.0, dist));

        float alpha = softEdge * ends * streaks * mist * distanceFade * uStrength;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  material.forceSinglePass = true;

  const dummy = new THREE.Object3D();
  // Diagonal god-ray angle slicing dramatically across the highway from the left alpine ridge
  const direction = new THREE.Vector3(-42, 46, -54).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const rotation = new THREE.Quaternion().setFromUnitVectors(up, direction);

  function createChunk() {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    return mesh;
  }

  function place(mesh, index, x, y, z, scale) {
    dummy.position.set(x, y + 2.5, z);
    dummy.quaternion.copy(rotation);
    dummy.scale.set(scale * 1.15, 0.9 + scale * 0.28, scale * 1.15);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  }

  return { createChunk, place, uniforms };
}
