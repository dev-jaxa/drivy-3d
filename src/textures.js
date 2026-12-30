import * as THREE from 'three';

// Fast, crisp procedural PBR textures (optimized 512px startup for instant load)

export function createAsphaltTextures() {
  const size = 512;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d');

  ctx.fillStyle = '#20242c';
  ctx.fillRect(0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (Math.random() - 0.5) * 30;
    const speckle = Math.random() > 0.965 ? 16 : 0;
    data[i] = Math.max(10, Math.min(255, data[i] + n + speckle));
    data[i + 1] = Math.max(12, Math.min(255, data[i + 1] + n + speckle));
    data[i + 2] = Math.max(15, Math.min(255, data[i + 2] + n + speckle));
  }
  ctx.putImageData(imgData, 0, 0);

  for (const cx of [0.22, 0.36, 0.64, 0.78]) {
    const g = ctx.createLinearGradient(size * (cx - 0.06), 0, size * (cx + 0.06), 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(8,10,14,0.34)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  ctx.strokeStyle = 'rgba(10, 12, 16, 0.5)';
  ctx.lineWidth = 1.5;
  for (let c = 0; c < 5; c++) {
    ctx.beginPath();
    let x = Math.random() * size;
    let y = Math.random() * size;
    ctx.moveTo(x, y);
    for (let s = 0; s < 4; s++) {
      x += (Math.random() - 0.5) * 24;
      y += 14 + Math.random() * 24;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const shL = ctx.createLinearGradient(0, 0, size * 0.06, 0);
  shL.addColorStop(0, 'rgba(14,16,20,0.65)');
  shL.addColorStop(1, 'rgba(14,16,20,0)');
  ctx.fillStyle = shL;
  ctx.fillRect(0, 0, size * 0.06, size);

  const shR = ctx.createLinearGradient(size * 0.94, 0, size, 0);
  shR.addColorStop(0, 'rgba(14,16,20,0)');
  shR.addColorStop(1, 'rgba(14,16,20,0.65)');
  ctx.fillStyle = shR;
  ctx.fillRect(size * 0.94, 0, size * 0.06, size);

  // Crisp vector edge lines & dashed amber center divider
  ctx.fillStyle = 'rgba(238, 243, 250, 0.88)';
  ctx.fillRect(size * 0.052, 0, size * 0.017, size);
  ctx.fillRect(size * 0.931, 0, size * 0.017, size);

  ctx.fillStyle = 'rgba(248, 200, 74, 0.92)';
  ctx.fillRect(size * 0.491, size * 0.06, size * 0.018, size * 0.38);
  ctx.fillRect(size * 0.491, size * 0.56, size * 0.018, size * 0.38);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  // Roughness & Bump texture (256px for ultra-fast startup)
  const rSize = 256;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = rSize;
  roughCanvas.height = rSize;
  const rctx = roughCanvas.getContext('2d');
  rctx.fillStyle = '#c4c4c4';
  rctx.fillRect(0, 0, rSize, rSize);

  const rData = rctx.getImageData(0, 0, rSize, rSize);
  for (let i = 0; i < rData.data.length; i += 4) {
    const v = 175 + Math.floor((Math.random() - 0.5) * 65);
    rData.data[i] = v;
    rData.data[i + 1] = v;
    rData.data[i + 2] = v;
  }
  rctx.putImageData(rData, 0, 0);

  for (let p = 0; p < 10; p++) {
    const px = 30 + Math.random() * (rSize - 60);
    const py = Math.random() * rSize;
    const rad = 14 + Math.random() * 34;
    const g = rctx.createRadialGradient(px, py, 1, px, py, rad);
    g.addColorStop(0, 'rgba(35,35,35,0.55)');
    g.addColorStop(1, 'rgba(180,180,180,0)');
    rctx.fillStyle = g;
    rctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 8;

  return { map, roughnessMap, bumpMap: roughnessMap };
}

export function createBarkTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#3c2a1d';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 80; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const rw = 1.5 + Math.random() * 4;
    const rh = 12 + Math.random() * 32;
    ctx.fillStyle = Math.random() > 0.45 ? 'rgba(24,15,9,0.55)' : 'rgba(86,62,42,0.45)';
    ctx.fillRect(x, y, rw, rh);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRockBumpTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 110 + Math.floor(Math.random() * 110);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  ctx.strokeStyle = 'rgba(40,40,40,0.4)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    const y = Math.random() * size;
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (Math.random() - 0.5) * 24);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

export function createSoftSmokeTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const puffs = [
    [0.5, 0.5, 0.48, 0.65],
    [0.38, 0.44, 0.32, 0.45],
    [0.62, 0.48, 0.30, 0.42],
    [0.48, 0.60, 0.30, 0.40],
  ];

  for (const [cx, cy, r, alpha] of puffs) {
    const g = ctx.createRadialGradient(
      cx * size,
      cy * size,
      0,
      cx * size,
      cy * size,
      r * size
    );
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.55, `rgba(235,242,250,${alpha * 0.45})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSnowflakeTexture() {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(230,242,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export function createLightPoolTexture() {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255, 214, 145, 0.72)');
  g.addColorStop(0.45, 'rgba(255, 196, 110, 0.25)');
  g.addColorStop(1, 'rgba(255, 180, 90, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Fine matte rubber micro-grain bump & roughness texture for realistic non-glossy tires
export function createRubberTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    // High values (225..255) keep rubber deeply matte with subtle micro-grain
    const v = 225 + Math.floor(Math.random() * 30);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

// Soft elliptical ambient-occlusion contact shadow directly under each tire
export function createWheelContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.scale(0.68, 1.0); // elongated along tire rolling direction
  const g = ctx.createRadialGradient(0, 0, size * 0.06, 0, 0, size * 0.48);
  g.addColorStop(0.0, 'rgba(3, 5, 9, 0.92)');
  g.addColorStop(0.45, 'rgba(4, 6, 11, 0.62)');
  g.addColorStop(0.78, 'rgba(5, 8, 14, 0.18)');
  g.addColorStop(1.0, 'rgba(5, 8, 14, 0.0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
