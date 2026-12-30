import * as THREE from 'three';

/**
 * High-detail 512x512 tileable tangent-space normal map for sculpted wet mud ruts:
 * combines deep chevron tire-tread lugs, squeezed mud ridges, and organic clods/pebbles.
 */
export function createMudNormalMap() {
  const size = 512;
  const pixels = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;

  function hash2(ix, iy) {
    const s = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  function tileNoise(u, v, freq) {
    const x = u * freq;
    const y = v * freq;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix % freq, iy % freq);
    const b = hash2((ix + 1) % freq, iy % freq);
    const c = hash2(ix % freq, (iy + 1) % freq);
    const d = hash2((ix + 1) % freq, (iy + 1) % freq);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }

  function height(u, v) {
    // Sculpted V-chevron tire tread impressions inside wheel ruts
    const chevronPhase = v * 12.0 + Math.abs(Math.sin(tau * u)) * 0.85;
    const lug = Math.pow(Math.max(0, Math.cos(tau * chevronPhase)), 2.4);

    // Longitudinal squeezed-mud striations + organic mud clods
    const clods = tileNoise(u, v, 10) * 0.36 + tileNoise(u, v, 24) * 0.22;
    const grit = tileNoise(u, v, 56) * 0.12;
    const striation = Math.sin(tau * (u * 4.0 + tileNoise(u, v, 6) * 0.35)) * 0.14;

    return lug * 0.62 + clods + grit + striation;
  }

  const e = 1 / size;
  const strength = 3.2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const nx = (height((u - e + 1) % 1, v) - height((u + e) % 1, v)) * strength;
      const ny = (height(u, (v - e + 1) % 1) - height(u, (v + e) % 1)) * strength;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      pixels[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      pixels[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      pixels[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      pixels[i + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipMapLinearFilter;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
