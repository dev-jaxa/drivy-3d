import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createSpeedPass } from './speedPass.js';
import { createPuddleReflections } from './puddleReflections.js';
import { createWheelSpray } from './wheelSpray.js';

import { LANE_OFFSET, getRoadX, getRoadY, getRoadSlope } from './roadMath.js';
import { createCar } from './g63.js';
import { createWorldChunks } from './worldChunks.js';
import { createAtmosphere } from './atmosphere.js';
import { createParticles } from './particles.js';
import { createTireTracks } from './tireTracks.js';
import { createRainLensOverlay } from './rainLens.js';
import { createSoundEngine } from './audio.js';
import { initChatWidget } from './chatWidget.js';

const VALID_WEATHERS = new Set(['auto', 'rain', 'mud', 'snow', 'sunset']);
const VALID_CAMERAS = new Set(['chase', 'side']);
const CAMERA_LABELS = { chase: 'Сзади', side: 'Сбоку' };

// =========================================================
// RENDERER, SCENE, CAMERA & POST-PROCESSING (60 FPS TUNED)
// =========================================================
const canvas = document.getElementById('scene');
const MAX_DPR = 1.0;
let renderScale = Math.min(window.devicePixelRatio || 1, MAX_DPR);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  stencil: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(renderScale);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  window.innerWidth < window.innerHeight ? 60 : 50,
  window.innerWidth / window.innerHeight,
  0.25,
  380
);
camera.position.set(6, 3.2, 9);

const composer = new EffectComposer(renderer);
composer.setPixelRatio(renderScale);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.floor(window.innerWidth * 0.25), Math.floor(window.innerHeight * 0.25)),
  0.42,
  0.5,
  0.94
);
composer.addPass(bloomPass);
const speedPass = createSpeedPass();
composer.addPass(speedPass);
composer.addPass(new OutputPass());

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let qualityTimer = 0;
let frameAverage = 1 / 60;
let qualityCooldown = 0;

// =========================================================
// SUBSYSTEMS
// =========================================================
const world = createWorldChunks(scene);
const puddleReflections = createPuddleReflections(scene, world);
const atmosphere = createAtmosphere(scene, renderer);
const car = createCar({ onLoaded: () => atmosphere.loadHDRI() });
scene.add(car.root);
const particles = createParticles(scene);
const wheelSpray = createWheelSpray(scene);
const tireTracks = createTireTracks(scene);
const rainLens = createRainLensOverlay(document.getElementById('rain-lens'));
const sound = createSoundEngine();

// =========================================================
// STATE (Single full-quality mode, 4 weathers, 2 cameras)
// =========================================================
const state = {
  paint: 'nero',
  weatherMode: 'auto',
  weatherCycleT: 0.0,
  weatherCycleDuration: 48.0,
  cameraMode: 'chase',
  speed: 28.0,
  travelDistance: 0.0,
  hudHidden: false,
  popoverOpen: false,
};

// =========================================================
// MINIMALIST HUD BINDINGS
// =========================================================
const weatherLabelEl = document.getElementById('weather-label');
const speedReadoutEl = document.getElementById('speed-readout');

const hudPopover = document.getElementById('hud-popover');
const btnPopover = document.getElementById('btn-popover');
const btnQuickCam = document.getElementById('btn-quick-cam');
const btnCamText = document.getElementById('btn-cam-text');
const btnAudio = document.getElementById('btn-audio');
const btnAudioText = document.getElementById('btn-audio-text');
const btnHideHud = document.getElementById('btn-hide-hud');
const btnShowHud = document.getElementById('btn-show-hud');
const speedSlider = document.getElementById('speed-slider');

const weatherButtons = document.querySelectorAll('#weather-group .pill');
const cameraButtons = document.querySelectorAll('#camera-group .pill');
const paintButtons = document.querySelectorAll('#paint-group .paint-dot');

function setWeatherMode(mode) {
  const safe = VALID_WEATHERS.has(mode) ? mode : 'auto';
  state.weatherMode = safe;
  weatherButtons.forEach((b) =>
    b.classList.toggle('active', b.dataset.weather === safe)
  );
}

function setCameraMode(mode) {
  const safe = VALID_CAMERAS.has(mode) ? mode : 'chase';
  state.cameraMode = safe;
  if (btnCamText) btnCamText.textContent = CAMERA_LABELS[safe];
  cameraButtons.forEach((b) =>
    b.classList.toggle('active', b.dataset.cam === safe)
  );
}

function setPaint(paintKey) {
  state.paint = paintKey;
  car.setPaintColor(paintKey);
  paintButtons.forEach((b) =>
    b.classList.toggle('active', b.dataset.paint === paintKey)
  );
}

btnPopover.addEventListener('click', () => {
  state.popoverOpen = !state.popoverOpen;
  hudPopover.classList.toggle('hidden', !state.popoverOpen);
  btnPopover.classList.toggle('active', state.popoverOpen);
});

btnQuickCam.addEventListener('click', () => {
  setCameraMode(state.cameraMode === 'chase' ? 'side' : 'chase');
});

function syncAudioBtn(playing) {
  btnAudio.classList.toggle('playing', playing);
  btnAudioText.textContent = playing ? 'Играет' : 'Звук';
}

btnAudio.addEventListener('click', (e) => {
  e.stopPropagation();
  const nowPlaying = sound.toggle();
  syncAudioBtn(nowPlaying);
});

sound.tryAutoStart((running) => syncAudioBtn(running));

function unlockAudioOnGesture(e) {
  if (e.target?.closest?.('#btn-audio')) return;
  if (!sound.wasUserMuted()) {
    sound.start();
    syncAudioBtn(true);
  }
  window.removeEventListener('pointerdown', unlockAudioOnGesture);
  window.removeEventListener('keydown', unlockAudioOnGesture);
  window.removeEventListener('wheel', unlockAudioOnGesture);
  window.removeEventListener('touchstart', unlockAudioOnGesture);
}
window.addEventListener('pointerdown', unlockAudioOnGesture, { passive: true });
window.addEventListener('keydown', unlockAudioOnGesture, { passive: true });
window.addEventListener('wheel', unlockAudioOnGesture, { passive: true });
window.addEventListener('touchstart', unlockAudioOnGesture, { passive: true });

weatherButtons.forEach((btn) =>
  btn.addEventListener('click', () => setWeatherMode(btn.dataset.weather))
);
cameraButtons.forEach((btn) =>
  btn.addEventListener('click', () => setCameraMode(btn.dataset.cam))
);
paintButtons.forEach((btn) =>
  btn.addEventListener('click', () => setPaint(btn.dataset.paint))
);
speedSlider.addEventListener('input', (e) => {
  state.speed = parseFloat(e.target.value);
});

function setHudHidden(hidden) {
  state.hudHidden = hidden;
  document.body.classList.toggle('hud-hidden', hidden);
  btnShowHud.classList.toggle('hidden', !hidden);
  if (hidden && state.popoverOpen) {
    state.popoverOpen = false;
    hudPopover.classList.add('hidden');
    btnPopover.classList.remove('active');
  }
}

btnHideHud.addEventListener('click', () => setHudHidden(true));
btnShowHud.addEventListener('click', () => setHudHidden(false));

window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') {
    setHudHidden(!state.hudHidden);
  } else if (e.key === 'c' || e.key === 'C' || e.key === 'с' || e.key === 'С') {
    setCameraMode(state.cameraMode === 'chase' ? 'side' : 'chase');
  }
});

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.fov = w < h ? 60 : 50;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderScale = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  renderer.setPixelRatio(renderScale);
  composer.setPixelRatio(renderScale);
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.setSize(Math.floor(w * 0.25), Math.floor(h * 0.25));
});

// =========================================================
// AI GUIDE CHAT WIDGET CONNECTION (МАКС)
// =========================================================
initChatWidget({
  getSceneState: () => ({
    paint: state.paint,
    weatherMode: state.weatherMode,
    cameraMode: state.cameraMode,
    speed: state.speed,
  }),
  onSceneAction: (actions) => {
    if (!actions || typeof actions !== 'object') return;
    if (actions.weather && VALID_WEATHERS.has(actions.weather)) {
      setWeatherMode(actions.weather);
    }
    if (actions.paint) setPaint(actions.paint);
    if (actions.camera && VALID_CAMERAS.has(actions.camera)) {
      setCameraMode(actions.camera);
    }
    if (typeof actions.speed === 'number') {
      state.speed = THREE.MathUtils.clamp(actions.speed, 10, 65);
      speedSlider.value = String(Math.round(state.speed));
    }
  },
});

setPaint('nero');
setWeatherMode('auto');
setCameraMode('chase');

// =========================================================
// MAIN ANIMATION LOOP (ZERO PER-FRAME ALLOCATIONS)
// =========================================================
const clock = new THREE.Clock();
const camTargetPos = new THREE.Vector3();
const camLookAt = new THREE.Vector3();
const smoothLookAt = new THREE.Vector3();
let prevYaw = 0;
let hudTimer = 0;
let lastWeatherText = '';
let lastSpeedText = '';
let smoothChatShift = 0;

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  // 1. Advance G63 forward along infinite winding mountain road (-Z)
  state.travelDistance += state.speed * dt;
  const wz = state.travelDistance;

  const roadX = getRoadX(wz);
  const roadY = getRoadY(wz);
  const { dx, dy } = getRoadSlope(wz);

  const laneX = roadX + LANE_OFFSET;
  car.root.position.set(laneX, roadY, 0);

  const yaw = -Math.atan2(dx, 1.0);
  const pitch = Math.atan2(dy, 1.0);
  car.root.rotation.set(pitch, yaw, 0, 'YXZ');

  const steerRate = (yaw - prevYaw) / Math.max(dt, 0.001);
  prevYaw = yaw;

  car.updateMotion(dt, state.speed, steerRate * 0.45, elapsed);

  // 2. Scroll endless zero-GC world chunks
  world.update(wz);

  // 3. Weather auto-cycle across 4 modes (rain -> mud -> snow -> sunset)
  if (state.weatherMode === 'auto') {
    state.weatherCycleT = (state.weatherCycleT + dt / state.weatherCycleDuration) % 1.0;
  }

  const env = atmosphere.apply({
    dt,
    cycleT: state.weatherCycleT,
    lockedPhaseId: state.weatherMode === 'auto' ? null : state.weatherMode,
    carPos: car.root.position,
    time: elapsed,
  });

  const activeMud = env.mudAmount || 0;

  car.updateLights(env.nightFactor);

  world.updateEnvironment({
    snowAmount: env.snowAmount,
    mudAmount: activeMud,
    wetness: env.wetness,
    nightFactor: env.nightFactor,
    sunColor: env.sunColor,
    time: elapsed,
  });

  // 4. Particles, wheel spray, tire tracks, puddle reflections & rain lens
  particles.update({
    dt,
    time: elapsed,
    travelDistance: wz,
    speed: state.speed,
    carPos: car.root.position,
    carYaw: yaw,
    snowOpacity: env.snowParticles,
    rainOpacity: env.rainParticles,
    wetness: env.wetness,
    lightningFlash: env.lightningFlash || 0,
    nightFactor: env.nightFactor,
  });

  wheelSpray.update(
    elapsed,
    state.speed,
    env.wetness,
    yaw,
    car.root.position,
    activeMud,
    env.nightFactor
  );

  tireTracks.update({
    enabled: true,
    travelDistance: wz,
    wetness: env.wetness,
    snowAmount: env.snowAmount,
    mudAmount: activeMud,
    steerIntensity: Math.abs(steerRate),
  });

  puddleReflections.update(car.root.position, env.wetness, activeMud);
  rainLens.update(dt, env.rainParticles, elapsed);
  sound.update({ rainOpacity: env.rainParticles, speed: state.speed });

  // 5. Smooth Steady Camera (Chase / Side only — zero shake)
  const carPos = car.root.position;
  const targetShift = document.body.classList.contains('chat-open') ? 2.0 : 0.0;
  smoothChatShift = THREE.MathUtils.lerp(smoothChatShift, targetShift, 1 - Math.exp(-dt * 4.5));

  if (state.cameraMode === 'chase') {
    camTargetPos.set(carPos.x - dx * 2.0 + smoothChatShift, carPos.y + 2.65, 7.1);
    camLookAt.set(carPos.x + dx * 4.0 + smoothChatShift * 0.6, carPos.y + 1.25, -4.0);
  } else {
    camTargetPos.set(roadX - 5.4, carPos.y + 1.85, 2.4);
    camLookAt.set(carPos.x, carPos.y + 0.65, -1.6);
  }

  const posBlend = 1 - Math.exp(-dt * 4.8);
  const lookBlend = 1 - Math.exp(-dt * 6.0);
  camera.position.lerp(camTargetPos, posBlend);
  smoothLookAt.lerp(camLookAt, lookBlend);
  camera.lookAt(smoothLookAt);

  // 6. Adaptive Dynamic Resolution Scaling for locked 60 FPS
  frameAverage += (dt - frameAverage) * 0.06;
  qualityTimer += dt;
  qualityCooldown = Math.max(0, qualityCooldown - dt);
  if (qualityTimer > 1.5 && qualityCooldown === 0) {
    qualityTimer = 0;
    const ceiling = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const next =
      frameAverage > 0.021
        ? Math.max(0.65, renderScale - 0.12)
        : frameAverage < 0.017
        ? Math.min(ceiling, renderScale + 0.08)
        : renderScale;
    if (Math.abs(next - renderScale) > 0.01) {
      renderScale = next;
      renderer.setPixelRatio(next);
      composer.setPixelRatio(next);
      qualityCooldown = 3.0;
    }
  }

  // 7. Dynamic Speed FOV + Combined Speed Blur & Cinema Film Grade
  const baseFov = window.innerWidth < window.innerHeight ? 60 : 50;
  const speedNorm = THREE.MathUtils.clamp((state.speed - 10) / 55, 0, 1);
  const targetFov = baseFov + speedNorm * 11.0;
  if (Math.abs(camera.fov - targetFov) > 0.04) {
    camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-dt * 4.5));
    camera.updateProjectionMatrix();
  }

  const blurTarget = reducedMotion.matches ? 0 : 0.04 + speedNorm * speedNorm * 0.2;
  speedPass.uniforms.uStrength.value = THREE.MathUtils.lerp(
    speedPass.uniforms.uStrength.value,
    blurTarget,
    1 - Math.exp(-dt * 5.0)
  );
  if (speedPass.uniforms.uStrength.value < 0.001) speedPass.uniforms.uStrength.value = 0;
  speedPass.uniforms.uTime.value = elapsed;

  bloomPass.enabled = env.bloomStrength >= 0.16;
  bloomPass.strength = env.bloomStrength;
  composer.render();

  // 8. Throttled 8 Hz HUD update
  hudTimer += dt;
  if (hudTimer >= 0.125) {
    hudTimer = 0;
    if (env.label !== lastWeatherText) {
      weatherLabelEl.textContent = env.label;
      lastWeatherText = env.label;
    }
    const spdStr = String(Math.round(state.speed * 3.6));
    if (spdStr !== lastSpeedText) {
      speedReadoutEl.textContent = spdStr;
      lastSpeedText = spdStr;
    }
  }
}

animate();
