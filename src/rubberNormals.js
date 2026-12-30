import * as THREE from 'three';

export function createRubberNormalMap() {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  function height(x, y) {
    x = (x + size) % size;
    y = (y + size) % size;
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = (height(x-1,y)-height(x+1,y)) * 0.35;
    const ny = (height(x,y-1)-height(x,y+1)) * 0.35;
    const inv = 1 / Math.hypot(nx,ny,1);
    const i = (y*size+x)*4;
    data[i] = (nx*inv*.5+.5)*255;
    data[i+1] = (ny*inv*.5+.5)*255;
    data[i+2] = (inv*.5+.5)*255;
    data[i+3] = 255;
  }
  const texture = new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipMapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
