// Deterministic endless mountain highway & procedural terrain math

export const ROAD_WIDTH = 10.5;
export const LANE_OFFSET = 0; // Car drives in right lane (or centered nicely)

// Smooth winding mountain road centerline X as a function of world distance wz
export function getRoadX(wz) {
  return (
    Math.sin(wz * 0.0085) * 18.0 +
    Math.cos(wz * 0.0037) * 11.0 +
    Math.sin(wz * 0.019) * 3.5
  );
}

// Smooth rolling elevation Y as a function of world distance wz
export function getRoadY(wz) {
  return (
    Math.sin(wz * 0.0065) * 2.8 +
    Math.cos(wz * 0.014) * 1.15
  );
}

// Derivative dX/dwz and dY/dwz
export function getRoadSlope(wz) {
  const eps = 0.25;
  const dx = (getRoadX(wz + eps) - getRoadX(wz - eps)) / (2 * eps);
  const dy = (getRoadY(wz + eps) - getRoadY(wz - eps)) / (2 * eps);
  return { dx, dy };
}

// Simple fast deterministic 2D hash & value noise for procedural FBM mountains
function hash2(ix, iz) {
  let n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;

  const ux = fx * fx * (3.0 - 2.0 * fx);
  const uz = fz * fz * (3.0 - 2.0 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x, z, octaves = 4) {
  let value = 0.0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise2D(x * freq, z * freq);
    freq *= 2.05;
    amp *= 0.48;
  }
  return value;
}

// Ridged multifractal for dramatic alpine mountain peaks
export function ridgeNoise2D(x, z) {
  let n = fbm2D(x, z, 4);
  let r = 1.0 - Math.abs(n * 2.0 - 1.0);
  return r * r;
}

/**
 * Returns terrain height at (worldX, worldZ) given road centerline.
 * displacementStrength in [0, 1] lets us smoothly toggle Stage 2 (Displacement)!
 */
export function getTerrainHeight(worldX, wz, displacementStrength = 1.0) {
  const roadX = getRoadX(wz);
  const roadY = getRoadY(wz);
  const distFromRoad = Math.abs(worldX - roadX);

  // Flat shoulder near the road
  const halfRoad = ROAD_WIDTH * 0.5 + 1.8;
  if (distFromRoad <= halfRoad) {
    return roadY - 0.35;
  }

  // Smooth blend from road shoulder into surrounding alpine valley/mountains
  const t = Math.min(1.0, (distFromRoad - halfRoad) / 28.0);
  const smoothT = t * t * (3.0 - 2.0 * t);

  if (displacementStrength <= 0.01) {
    // Stage 0–1 flat cartoon hills
    const flatHill = Math.max(0, (distFromRoad - halfRoad - 18) * 0.14);
    return roadY - 0.5 + flatHill;
  }

  // Left side rises into dramatic snowy alpine mountains, right side has a valley + far peaks
  const side = worldX - roadX;
  const ridge = ridgeNoise2D(worldX * 0.022, wz * 0.022);
  const detail = fbm2D(worldX * 0.075, wz * 0.075, 3);

  let mountainH;
  if (side < 0) {
    // Steep rocky mountain wall on left
    mountainH = (ridge * 38.0 + detail * 10.0 - 3.0) * smoothT;
  } else {
    // Valley dip near right side, then rising peaks further out
    const valley = -Math.sin(Math.min(1, (distFromRoad - halfRoad) / 26.0) * Math.PI) * 5.5;
    const farPeak = Math.max(0, (distFromRoad - 30.0) / 45.0);
    mountainH =
      valley * smoothT +
      (ridge * 34.0 + detail * 8.0) * farPeak * farPeak;
  }

  const baseH = roadY - 0.4;
  return baseH + mountainH * displacementStrength;
}
