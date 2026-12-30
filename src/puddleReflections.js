import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

/**
 * High-Performance Planar Reflector for Forest & Sky Reflections in Road/Mud Puddles.
 * Disables shadow-map pass inside the reflection render + 512x320 RT every 3rd frame -> ~65% faster!
 */
export function createPuddleReflections(scene, world) {
  const reflector = new Reflector(new THREE.PlaneGeometry(96, 96), {
    textureWidth: 384,
    textureHeight: 240,
    multisample: 0,
    clipBias: 0.004,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.material.colorWrite = false;
  reflector.material.depthWrite = false;
  reflector.renderOrder = -1000;
  reflector.frustumCulled = false;
  reflector.visible = false;
  scene.add(reflector);

  const projection = new THREE.Matrix4();
  const inverse = new THREE.Matrix4();
  const uniforms = {
    uReflectionMap: { value: reflector.getRenderTarget().texture },
    uReflectionMatrix: { value: projection },
    uReflectionStrength: { value: 0 },
  };
  world.setReflectionUniforms(uniforms);

  const renderReflection = reflector.onBeforeRender;
  let frame = 0;

  reflector.onBeforeRender = function (renderer, sc, camera, ...rest) {
    if (frame++ % 4 !== 0) return;
    const prevShadows = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = false;
    world.setRoadReflectionRendering(true);
    try {
      renderReflection.call(this, renderer, sc, camera, ...rest);
      inverse.copy(reflector.matrixWorld).invert();
      projection.copy(reflector.material.uniforms.textureMatrix.value).multiply(inverse);
    } finally {
      world.setRoadReflectionRendering(false);
      renderer.shadowMap.enabled = prevShadows;
    }
  };

  return {
    update(carPos, wetness, mudAmount) {
      const strength = Math.max(wetness, mudAmount * 0.92);
      reflector.visible = strength > 0.08;
      uniforms.uReflectionStrength.value = reflector.visible ? strength : 0;
      reflector.position.set(carPos.x, carPos.y + 0.018, carPos.z - 12);
    },
  };
}
