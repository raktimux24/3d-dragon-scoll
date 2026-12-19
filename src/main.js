import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

import { createEnvironment, createStormEnvMap } from './scene/Environment.js';
import { createDragonRig } from './scene/DragonRig.js';
import { createFireSystem } from './scene/FireSystem.js';
import { HeatHazeShader } from './shaders/heatHaze.js';
import { FireAudio } from './audio/FireAudio.js';
import { createHUD } from './ui/HUD.js';

gsap.registerPlugin(ScrollTrigger);

const scrollContainer = document.getElementById('scroll-container');
const canvasStage = document.getElementById('canvas-stage');
const canvas = document.getElementById('webgl-canvas');
const hudRoot = document.getElementById('hud-root');

const loadingScreen = document.getElementById('loading-screen');
const loadingBarFill = document.getElementById('loading-bar-fill');
const loadingPct = document.getElementById('loading-pct');
const loadingStatus = document.getElementById('loading-status');

function setLoadingProgress(frac, label) {
  const pct = Math.round(Math.max(0.05, Math.min(1, frac)) * 100);
  if (loadingBarFill) loadingBarFill.style.width = `${pct}%`;
  if (loadingPct) loadingPct.textContent = `${pct}%`;
  if (loadingStatus && label) loadingStatus.textContent = label;
}

// ---- Quality Presets & Renderer ----
const QUALITY_PRESETS = {
  low: { dprCap: 1.0, particleScale: 0.78 },
  med: { dprCap: 1.5, particleScale: 0.92 },
  high: { dprCap: 2.0, particleScale: 1.0 },
};
let qualityPreset = window.innerWidth < 680 ? 'med' : 'high';
let autoDpr = true;
let dprOverride = null;

function computeActiveDpr() {
  const cap = QUALITY_PRESETS[qualityPreset].dprCap;
  const target = dprOverride !== null ? Math.min(dprOverride, cap) : cap;
  return Math.max(0.75, Math.min(window.devicePixelRatio || 1, target));
}

let pixelRatio = computeActiveDpr();
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// ---- Scene & Camera ----
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0b0e);
scene.environment = createStormEnvMap(renderer);

const camera = new THREE.PerspectiveCamera(
  44,
  window.innerWidth / window.innerHeight,
  0.1,
  140
);

const HERO_CAM_POS = new THREE.Vector3(-0.35, 0.72, 12.6);
const HERO_CAM_TARGET = new THREE.Vector3(-0.12, 0.45, 0.0);
const HERO_ACTIVE_POS = HERO_CAM_POS.clone();
const HERO_ACTIVE_TARGET = HERO_CAM_TARGET.clone();

function updateResponsiveHeroFraming() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  if (aspect < 0.85) {
    // Portrait phone: widen FOV & pull back so dragon wings stay framed cleanly above bottom copy
    camera.fov = 56;
    HERO_ACTIVE_POS.set(1.2, 1.35, 16.4);
    HERO_ACTIVE_TARGET.set(1.1, -0.55, 0.2);
  } else if (aspect < 1.2) {
    camera.fov = 49;
    HERO_ACTIVE_POS.set(0.35, 0.95, 14.4);
    HERO_ACTIVE_TARGET.set(0.35, 0.15, 0.0);
  } else {
    camera.fov = 44;
    HERO_ACTIVE_POS.copy(HERO_CAM_POS);
    HERO_ACTIVE_TARGET.copy(HERO_CAM_TARGET);
  }
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
}

updateResponsiveHeroFraming();
camera.position.copy(HERO_ACTIVE_POS);
camera.lookAt(HERO_ACTIVE_TARGET);

// 5-waypoint choreographed camera tour positions for 3D Explore Mode
const CAMERA_WAYPOINTS = [
  { name: 'HERO', pos: new THREE.Vector3(-0.35, 0.72, 12.6), target: new THREE.Vector3(-0.12, 0.45, 0.0) },
  { name: 'JAW & FLAME', pos: new THREE.Vector3(-4.2, 0.95, 6.2), target: new THREE.Vector3(-0.1, 0.15, 2.7) },
  { name: 'WING BACKLIGHT', pos: new THREE.Vector3(5.6, 1.9, 6.8), target: new THREE.Vector3(1.1, 0.75, 0.2) },
  { name: 'LAVA PERCH', pos: new THREE.Vector3(-2.8, -0.75, 7.6), target: new THREE.Vector3(1.1, -1.85, 0.75) },
  { name: 'CREST OVERVIEW', pos: new THREE.Vector3(0.8, 5.6, 13.8), target: new THREE.Vector3(0.8, 0.15, 0.2) },
];

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- Orbit Controls (Enabled in Free-Orbit Inspection Mode) ----
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 4.2;
controls.maxDistance = 18.0;
controls.maxPolarAngle = Math.PI * 0.56;
controls.target.copy(HERO_CAM_TARGET);
controls.enabled = false;

// ---- Stormy Fantasy Lighting ----
const hemiLight = new THREE.HemisphereLight(0x708eb5, 0x3a1c10, 1.05);
scene.add(hemiLight);

// Cool stormy moonlight outlining horns, wing tops, and tail crest
const moonKey = new THREE.DirectionalLight(0xaac8ef, 2.35);
moonKey.position.set(3.5, 9.0, -7.5);
moonKey.castShadow = true;
moonKey.shadow.mapSize.set(1024, 1024);
moonKey.shadow.camera.near = 1;
moonKey.shadow.camera.far = 30;
moonKey.shadow.bias = -0.0005;
scene.add(moonKey);

// Subtle cool front-left rim & scale-relief fill light
const rimLight = new THREE.DirectionalLight(0x8bb0da, 1.25);
rimLight.position.set(-6.5, 5.8, 6.2);
scene.add(rimLight);

// Subtle warm volcanic bounce fill from lower-left abyss
const underGlow = new THREE.DirectionalLight(0xff5e18, 0.72);
underGlow.position.set(-4.0, -5.0, 2.8);
scene.add(underGlow);

// ---- Post-Processing Composer ----
const sceneRenderStats = { calls: 0, triangles: 0 };

const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

// Capture accurate 3D scene draw calls & triangles right after RenderPass (before fullscreen post passes overwrite info)
const statsCapturePass = {
  enabled: true,
  needsSwap: false,
  clear: false,
  renderToScreen: false,
  setSize() {},
  dispose() {},
  render(r) {
    sceneRenderStats.calls = r.info.render.calls;
    sceneRenderStats.triangles = r.info.render.triangles;
  },
};
composer.addPass(statsCapturePass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.24, // Calibrated so ONLY white-hot fire core, slit eyes, and lava seams glow richly
  0.52,
  0.88
);
composer.addPass(bloomPass);

const heatHazePass = new ShaderPass(HeatHazeShader);
composer.addPass(heatHazePass);

const outputPass = new OutputPass();
composer.addPass(outputPass);

// ---- Scene Modules ----
setLoadingProgress(0.12, 'Building storm environment...');
const env = createEnvironment(scene);
const fire = createFireSystem(scene);
fire.setParticleScale(QUALITY_PRESETS[qualityPreset].particleScale);
const audio = new FireAudio();
const dragon = await createDragonRig(scene, (frac, msg) => {
  setLoadingProgress(0.18 + frac * 0.74, msg);
});
setLoadingProgress(1.0, 'Awakening Ignis...');
requestAnimationFrame(() => {
  if (loadingScreen) loadingScreen.classList.add('is-done');
});

// ---- Interactive State ----
const mouseTarget = { x: -0.15, y: 0.12 };
const mouseSmooth = { x: -0.15, y: 0.12 };

const scrollState = { progress: 0 };
let manualIgnition = null;
let orbitMode = false;
let currentIgnition = 0;
let autoTour = false;
let autoTourTimer = 0;
let activeWaypoint = 0;
let lastFrameTimeMs = 16.7;

// GSAP ScrollTrigger pinning the WebGL stage for 300vh with smooth scrubbing
const scrollTriggerInstance = ScrollTrigger.create({
  trigger: scrollContainer,
  start: 'top top',
  end: 'bottom bottom',
  pin: canvasStage,
  scrub: 0.8,
  onUpdate: (self) => {
    scrollState.progress = self.progress;
  },
});

window.addEventListener('pointermove', (e) => {
  mouseTarget.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouseTarget.y = -((e.clientY / window.innerHeight) * 2 - 1);
});

window.addEventListener(
  'touchmove',
  (e) => {
    if (orbitMode || !e.touches || !e.touches[0]) return;
    const t = e.touches[0];
    mouseTarget.x = (t.clientX / window.innerWidth) * 2 - 1;
    mouseTarget.y = -((t.clientY / window.innerHeight) * 2 - 1);
  },
  { passive: true }
);

// ---- Telemetry State ----
let fpsFrames = 0;
let fpsAccum = 0;
let liveFps = 60;

const totalParticles = fire.particleCount + env.emberCount;

function getSnapshot() {
  return {
    fps: liveFps,
    frameTimeMs: lastFrameTimeMs,
    totalParticles,
    drawCalls: sceneRenderStats.calls,
    triangles: sceneRenderStats.triangles,
    geometries: renderer.info.memory.geometries,
    bloomStrength: bloomPass.strength,
    ignition: currentIgnition,
    scrollProgress: scrollState.progress,
    qualityPreset,
    autoDpr,
    pixelRatio,
    rigStatus: dragon.getStatus(),
    mappedBones: dragon.getMappedBones(),
    rigTelemetry: dragon.getTelemetry(),
  };
}

function goToWaypoint(index, duration = prefersReducedMotion ? 0.2 : 1.35) {
  activeWaypoint = ((index % CAMERA_WAYPOINTS.length) + CAMERA_WAYPOINTS.length) % CAMERA_WAYPOINTS.length;
  const wp = CAMERA_WAYPOINTS[activeWaypoint];
  hud.setActiveWaypoint(activeWaypoint);
  gsap.killTweensOf(camera.position);
  gsap.killTweensOf(controls.target);
  gsap.to(camera.position, {
    x: wp.pos.x,
    y: wp.pos.y,
    z: wp.pos.z,
    duration,
    ease: 'power2.inOut',
  });
  gsap.to(controls.target, {
    x: wp.target.x,
    y: wp.target.y,
    z: wp.target.z,
    duration,
    ease: 'power2.inOut',
  });
}

function setAutoTour(enabled) {
  autoTour = Boolean(enabled);
  autoTourTimer = 0;
  hud.setAutoTourUI(autoTour);
  if (autoTour) {
    goToWaypoint(activeWaypoint);
  }
}

function resetCamera() {
  setAutoTour(false);
  goToWaypoint(0, prefersReducedMotion ? 0.15 : 0.9);
}

function toggleOrbit(forceState) {
  const next = typeof forceState === 'boolean' ? forceState : !orbitMode;
  if (next === orbitMode) return;
  orbitMode = next;
  controls.enabled = orbitMode;
  hud.setOrbitUI(orbitMode);

  if (orbitMode) {
    // Showcase roaring breath immediately inside Free-Orbit Mode unless user dragged slider
    if (manualIgnition === null && scrollState.progress < 0.25) {
      manualIgnition = 0.65;
    }
    hud.syncOrbitSlider(manualIgnition ?? scrollState.progress);
    hud.setActiveWaypoint(activeWaypoint);
  } else {
    setAutoTour(false);
    manualIgnition = null;
    resetCamera();
  }
}

const hud = createHUD(hudRoot, {
  getSnapshot,
  onToggleOrbit: toggleOrbit,
  onResetCamera: resetCamera,
  onSelectWaypoint: (idx) => {
    setAutoTour(false);
    goToWaypoint(idx);
  },
  onToggleAutoTour: () => setAutoTour(!autoTour),
  onHomeReset: () => {
    toggleOrbit(false);
    manualIgnition = null;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    resetCamera();
  },
  onToggleSound: () => audio.toggle(),
  onSetVolume: (v) => audio.setVolume(v),
  onSetQualityPreset: (preset) => {
    if (!QUALITY_PRESETS[preset]) return;
    qualityPreset = preset;
    dprOverride = null;
    fire.setParticleScale(QUALITY_PRESETS[preset].particleScale);
    handleResize();
  },
  onToggleAutoDpr: () => {
    autoDpr = !autoDpr;
    if (!autoDpr) {
      dprOverride = null;
      handleResize();
    }
    return autoDpr;
  },
  onManualIgnition: (val) => {
    manualIgnition = THREE.MathUtils.clamp(val, 0, 1);
    hud.syncOrbitSlider(manualIgnition);
  },
  onClearManualIgnition: () => {
    manualIgnition = null;
  },
});

// On-screen Error Boundary wiring (runtime errors, rejected promises, WebGL context loss)
window.addEventListener('error', (e) => {
  hud.showError(e.message || 'Runtime script error');
});
window.addEventListener('unhandledrejection', (e) => {
  hud.showError(e.reason?.message || String(e.reason || 'Unhandled promise rejection'));
});
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  hud.showError('WebGL context lost — GPU driver reset or tab suspended.');
});

// Expose lightweight debug handle for automated verification & inspection
window.__IGNIS_DEBUG__ = {
  setIgnition(val) {
    manualIgnition = val === null ? null : THREE.MathUtils.clamp(val, 0, 1);
  },
  setOrbit(enabled) {
    toggleOrbit(enabled);
  },
  setCamera(px, py, pz, tx = HERO_CAM_TARGET.x, ty = HERO_CAM_TARGET.y, tz = HERO_CAM_TARGET.z) {
    camera.position.set(px, py, pz);
    controls.target.set(tx, ty, tz);
    camera.lookAt(tx, ty, tz);
  },
  getSnapshot,
  getAudioState() {
    return audio.getState();
  },
  triggerLightning(idx = -1) {
    env.triggerLightning(idx);
    audio.triggerThunder();
  },
};

// ---- Resize Handler ----
function handleResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  pixelRatio = computeActiveDpr();

  updateResponsiveHeroFraming();

  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(w, h);
  bloomPass.resolution.set(w, h);
  ScrollTrigger.refresh();
}
window.addEventListener('resize', handleResize);

// ---- Main Animation Loop ----
const clock = new THREE.Clock();
const mouthPos = new THREE.Vector3();
const nostrilL = new THREE.Vector3();
const nostrilR = new THREE.Vector3();
const breathDir = new THREE.Vector3();
const fireGlowCenter = new THREE.Vector3();
const fireTailPos = new THREE.Vector3();
const projectedFire = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);

  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);
  lastFrameTimeMs = THREE.MathUtils.lerp(lastFrameTimeMs, rawDt * 1000, 0.12);
  const elapsed = clock.elapsedTime;

  // Rolling FPS measurement (updates HUD readout every ~0.35s)
  fpsFrames += 1;
  fpsAccum += dt;
  let pushFpsSample = false;
  if (fpsAccum >= 0.35) {
    liveFps = Math.max(1, Math.round(fpsFrames / fpsAccum));
    fpsFrames = 0;
    fpsAccum = 0;
    pushFpsSample = true;

    // Gentle auto-adaptive DPR downshift on slower laptops/phones when enabled
    if (autoDpr && liveFps < 36 && pixelRatio > 1.0) {
      dprOverride = Math.max(0.85, pixelRatio - 0.25);
      handleResize();
    }
  }

  // Smooth cursor damping
  const damp = Math.min(1, dt * 6.0);
  mouseSmooth.x = THREE.MathUtils.lerp(mouseSmooth.x, mouseTarget.x, damp);
  mouseSmooth.y = THREE.MathUtils.lerp(mouseSmooth.y, mouseTarget.y, damp);

  // Auto Tour gently glides across all 5 camera waypoints while pulsing fire breath
  if (orbitMode && autoTour) {
    autoTourTimer += dt;
    const cycleDur = prefersReducedMotion ? 7.0 : 4.6;
    if (autoTourTimer >= cycleDur) {
      autoTourTimer = 0;
      goToWaypoint(activeWaypoint + 1, prefersReducedMotion ? 0.4 : 1.55);
    }
    manualIgnition = 0.22 + (Math.sin(elapsed * 0.95) * 0.5 + 0.5) * 0.72;
    hud.syncOrbitSlider(manualIgnition);
  }

  // Target ignition from GSAP ScrollTrigger or Orbit/Stats manual override
  const targetIgnition = manualIgnition !== null ? manualIgnition : scrollState.progress;
  currentIgnition = THREE.MathUtils.lerp(currentIgnition, targetIgnition, Math.min(1, dt * 7.5));

  // Update dragon rig, world-space mouth & nostril anchors, volumetric fire + impact steam, and reactive environment
  dragon.update(elapsed, dt, mouseSmooth, currentIgnition);
  dragon.getMouthWorldTransform(mouthPos, breathDir, currentIgnition);
  dragon.getNostrilWorldPositions(nostrilL, nostrilR);
  fire.update(elapsed, mouthPos, breathDir, currentIgnition, pixelRatio, nostrilL, nostrilR);
  fireGlowCenter.copy(mouthPos).addScaledVector(breathDir, 2.5 + currentIgnition * 1.6);
  fireTailPos.copy(mouthPos).addScaledVector(breathDir, 5.8 + currentIgnition * 2.2);
  fireTailPos.y += 0.4;
  const envFx = env.update(elapsed, currentIgnition, pixelRatio, fireGlowCenter, mouthPos, breathDir, fireTailPos, dt);
  if (envFx.triggerThunder) {
    audio.triggerThunder();
  }

  // Dynamic post-processing bloom, lightning key boost & screen-projected heat haze synced live
  const roar = THREE.MathUtils.smoothstep(currentIgnition, 0.1, 0.98);
  const flicker = prefersReducedMotion ? 1.0 : 0.94 + 0.06 * Math.sin(elapsed * 21.0);
  bloomPass.strength = (0.24 + roar * 0.44) * flicker;
  underGlow.intensity = 0.58 + roar * 1.15;
  moonKey.intensity = 2.35 + envFx.lightningValue * 4.25;
  moonKey.color.setHex(envFx.lightningValue > 0.12 ? 0xd2e4ff : 0xaac8ef);
  projectedFire.copy(fireGlowCenter).project(camera);
  heatHazePass.uniforms.uCenter.value[0] = THREE.MathUtils.clamp(projectedFire.x * 0.5 + 0.5, 0.08, 0.92);
  heatHazePass.uniforms.uCenter.value[1] = THREE.MathUtils.clamp(projectedFire.y * 0.5 + 0.5, 0.08, 0.92);
  heatHazePass.uniforms.uTime.value = elapsed;
  heatHazePass.uniforms.uIgnition.value = prefersReducedMotion ? 0.0 : currentIgnition;

  // Camera parallax & roaring camera shake in Hero Mode; free damping in Orbit Mode
  if (orbitMode) {
    controls.update();
  } else {
    const shakeAmp = prefersReducedMotion ? 0.0 : roar * roar * 0.065 + envFx.lightningValue * 0.032;
    const shakeX = (Math.sin(elapsed * 37.0) + Math.cos(elapsed * 23.4)) * 0.5 * shakeAmp;
    const shakeY = (Math.cos(elapsed * 41.2) + Math.sin(elapsed * 19.8)) * 0.5 * shakeAmp;

    const parallaxScale = prefersReducedMotion ? 0.25 : 1.0;
    const parallaxX = mouseSmooth.x * 0.72 * parallaxScale;
    const parallaxY = mouseSmooth.y * 0.36 * parallaxScale;
    const scrollPushZ = -currentIgnition * 0.65;

    camera.position.x = THREE.MathUtils.lerp(camera.position.x, HERO_ACTIVE_POS.x + parallaxX + shakeX, Math.min(1, dt * 6.0));
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, HERO_ACTIVE_POS.y + parallaxY + shakeY, Math.min(1, dt * 6.0));
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, HERO_ACTIVE_POS.z + scrollPushZ, Math.min(1, dt * 6.0));
    camera.lookAt(
      HERO_ACTIVE_TARGET.x + mouseSmooth.x * 0.22 * parallaxScale,
      HERO_ACTIVE_TARGET.y + mouseSmooth.y * 0.14 * parallaxScale,
      HERO_ACTIVE_TARGET.z
    );
  }

  audio.update(currentIgnition, elapsed, dt, camera.position.y);
  composer.render();
  hud.update(dt, currentIgnition, getSnapshot(), pushFpsSample);
}

animate();

// Clean disposal hook
window.addEventListener('beforeunload', () => {
  scrollTriggerInstance.kill();
  audio.dispose();
  renderer.dispose();
});
