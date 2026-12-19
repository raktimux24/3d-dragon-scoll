import { REVISION } from 'three';

const RING_RADIUS = 36;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Builds and manages the dark-fantasy technical HUD overlay, circular cursor reticle,
 * bottom scroll gauge, live telemetry readout, Orbit Mode controls, and slide-over glass sheets.
 */
export function createHUD(rootEl, callbacks) {
  rootEl.innerHTML = `
    <!-- Top Navigation Bar -->
    <header class="top-nav">
      <button type="button" class="brand" id="btn-home" aria-label="IGNIS home reset">
        <svg class="brand-flame" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="ignisFlameGrad" x1="12" y1="2" x2="12" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#ffe7a6" />
              <stop offset="48%" stop-color="#ff8c2c" />
              <stop offset="100%" stop-color="#b8240c" />
            </linearGradient>
          </defs>
          <path d="M12.4 2.2c.3 3.1-1.9 4.9-2.8 7.1-.7 1.6-.2 3.3.9 4.1-.1-1.3.5-2.6 1.6-3.4.3 2.1 2.2 3.4 2.2 5.9 0 2.5-1.9 4.3-4.3 4.3-2.9 0-5.1-2.3-5.1-5.4 0-3.3 2.2-6.1 4.1-8.4C10.5 4.7 11.7 3.4 12.4 2.2Z" fill="url(#ignisFlameGrad)" opacity="0.92"/>
          <path d="M13.8 5.2c2.9 2.4 5.3 5.7 5.3 9.4 0 4.2-3.1 7.2-7.1 7.2-1.4 0-2.7-.4-3.8-1.1 2.5.4 5.5-.8 6.4-3.7.7-2.2-.1-4.3-1.4-6 1.1-.8 1.5-2.1 1.1-3.5-.2-.8-.3-1.6-.5-2.3Z" fill="url(#ignisFlameGrad)"/>
        </svg>
        <span class="brand-text">IGNIS // THREE.JS</span>
      </button>

      <nav class="nav-links" aria-label="Primary sections">
        <button type="button" class="nav-link" data-drawer="beast">01. THE BEAST</button>
        <button type="button" class="nav-link" id="nav-orbit">02. INTERACTIVE CANVAS</button>
        <button type="button" class="nav-link" data-drawer="lore">03. LORE</button>
        <button type="button" class="nav-link" data-drawer="source">04. SOURCE CODE</button>
      </nav>

      <div class="nav-actions">
        <button type="button" class="hud-btn hud-btn--primary" id="btn-enter-3d">[ ENTER 3D EXPERIENCE ]</button>
        <div class="sound-cluster">
          <button type="button" class="hud-btn" id="btn-sound" aria-pressed="false">[ SOUND: OFF ]</button>
          <div id="volume-wrap" class="volume-wrap" title="Master volume">
            <input id="volume-slider" class="ember-slider ember-slider--compact" type="range" min="0" max="100" value="85" aria-label="Sound volume" />
          </div>
        </div>
      </div>
    </header>

    <!-- Left-Aligned Hero Typography -->
    <section class="hero-content" aria-label="Hero headline">
      <div class="hero-eyebrow">IMMERSIVE THREE.JS 3D EXPERIENCE</div>
      <h1 class="hero-title">THE WYRM’S<br />INFERNO</h1>
      <p class="hero-subtitle">A Real-Time WebGL Interactive Journey</p>
      <p class="hero-helper">Move cursor to direct the beast’s gaze. Scroll down to breathe fire.</p>
      <div class="hero-cta-row">
        <button type="button" class="hud-btn hud-btn--primary" id="btn-launch-3d">[ LAUNCH 3D VIEW ]</button>
        <button type="button" class="hud-btn" id="btn-engine-stats">[ VIEW ENGINE STATS ]</button>
      </div>
    </section>

    <!-- Circular Targeting Reticle following Cursor -->
    <div id="reticle-hud" class="reticle-hud" aria-hidden="true">
      <svg class="reticle-svg" viewBox="0 0 210 210">
        <defs>
          <path id="reticleArc" d="M 105,105 m -68,0 a 68,68 0 1,1 136,0 a 68,68 0 1,1 -136,0" />
        </defs>
        <circle class="reticle-ring-outer" cx="105" cy="105" r="56" />
        <text class="reticle-label-text">
          <textPath href="#reticleArc" startOffset="12%">
            MOUSE TARGET • CAMERA REACTIVITY: ENABLED
          </textPath>
        </text>
        <circle cx="151" cy="59" r="2.8" fill="#ffb866" />
        <circle class="reticle-ring-core" cx="105" cy="105" r="18" />
        <line class="reticle-crosshair" x1="105" y1="80" x2="105" y2="91" />
        <line class="reticle-crosshair" x1="105" y1="119" x2="105" y2="130" />
        <line class="reticle-crosshair" x1="80" y1="105" x2="91" y2="105" />
        <line class="reticle-crosshair" x1="119" y1="105" x2="130" y2="105" />
        <circle cx="105" cy="105" r="1.8" fill="#ffd9a0" />
      </svg>
    </div>

    <!-- Bottom Scroll Gauge + Telemetry Strip -->
    <footer class="bottom-hud">
      <div class="scroll-gauge-wrap">
        <div class="gauge-label gauge-label--left">
          SCROLL DOWN<br />TO BREATHE FIRE
        </div>

        <div class="scroll-ring" aria-label="Scroll ignition progress">
          <svg class="scroll-ring-svg" viewBox="0 0 82 82" aria-hidden="true">
            <circle class="scroll-ring-track" cx="41" cy="41" r="${RING_RADIUS}" />
            <circle
              id="scroll-ring-progress"
              class="scroll-ring-progress"
              cx="41"
              cy="41"
              r="${RING_RADIUS}"
              stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}"
              stroke-dashoffset="${RING_CIRCUMFERENCE.toFixed(2)}"
            />
          </svg>
          <div class="scroll-mouse-icon" aria-hidden="true">
            <div class="mouse-body"><span class="mouse-wheel"></span></div>
            <div class="scroll-chevrons"><span></span><span></span></div>
          </div>
        </div>

        <div class="gauge-label gauge-label--right">
          SCROLL IGNITION:<br />
          <span id="gauge-pct" class="gauge-pct">0%</span>
        </div>
      </div>

      <div class="telemetry-strip">
        <div id="telemetry-left">
          <span class="telemetry-live-dot"></span>THREE.JS r${REVISION} • WEBGL 2.0 • <span id="stat-fps">60</span> FPS • <span id="stat-particles">--</span> PARTICLES
        </div>
        <div id="telemetry-right">
          SCROLL TRIGGER: ON • VOLUMETRIC FIRE SIMULATION
        </div>
      </div>
    </footer>

    <!-- Compact Floating Dock for Free-Orbit Inspection & 5-Waypoint Camera Tour -->
    <div class="orbit-bar" role="region" aria-label="Orbit inspection and camera tour controls">
      <div class="waypoint-group" role="group" aria-label="Camera waypoints">
        <button type="button" class="hud-btn waypoint-btn is-active" data-waypoint="0">1. HERO</button>
        <button type="button" class="hud-btn waypoint-btn" data-waypoint="1">2. JAW &amp; FLAME</button>
        <button type="button" class="hud-btn waypoint-btn" data-waypoint="2">3. WING BACKLIGHT</button>
        <button type="button" class="hud-btn waypoint-btn" data-waypoint="3">4. LAVA PERCH</button>
        <button type="button" class="hud-btn waypoint-btn" data-waypoint="4">5. CREST OVERVIEW</button>
      </div>
      <div class="orbit-controls-row">
        <span class="orbit-hint">Drag to orbit • Scroll to zoom</span>
        <div class="orbit-slider-group">
          <label for="orbit-ignition-slider">IGNITION</label>
          <input id="orbit-ignition-slider" class="ember-slider" type="range" min="0" max="100" value="65" />
          <span id="orbit-ignition-val">65%</span>
        </div>
        <button type="button" class="hud-btn" id="btn-auto-tour" aria-pressed="false">[ AUTO TOUR ]</button>
        <button type="button" class="hud-btn" id="btn-reset-cam">[ RESET CAM ]</button>
        <button type="button" class="hud-btn hud-btn--primary" id="btn-exit-orbit">[ EXIT 3D VIEW ]</button>
      </div>
    </div>

    <!-- On-Screen Error Boundary Banner -->
    <div id="error-banner" class="error-banner" role="alert" aria-live="assertive" hidden>
      <span class="error-banner-tag">RENDER ERROR</span>
      <span id="error-banner-msg"></span>
      <button type="button" class="drawer-close" id="btn-error-dismiss" aria-label="Dismiss error">✕</button>
    </div>

    <!-- Drawer Backdrop & Slide-Over Glass Sheets -->
    <div id="drawer-backdrop" class="drawer-backdrop" aria-hidden="true"></div>
    <aside id="drawer-panel" class="drawer-panel" aria-live="polite" aria-label="Information panel">
      <div class="drawer-header">
        <div>
          <div id="drawer-kicker" class="drawer-kicker">SYSTEM</div>
          <h2 id="drawer-title" class="drawer-title">PANEL</h2>
        </div>
        <button type="button" class="drawer-close" id="btn-drawer-close" aria-label="Close panel">✕</button>
      </div>
      <div id="drawer-body" class="drawer-body"></div>
    </aside>
  `;

  const ringEl = rootEl.querySelector('#scroll-ring-progress');
  const pctEl = rootEl.querySelector('#gauge-pct');
  const fpsEl = rootEl.querySelector('#stat-fps');
  const particlesEl = rootEl.querySelector('#stat-particles');
  const telemetryRightEl = rootEl.querySelector('#telemetry-right');
  const reticleEl = rootEl.querySelector('#reticle-hud');
  const btnSound = rootEl.querySelector('#btn-sound');
  const volumeWrap = rootEl.querySelector('#volume-wrap');
  const volumeSlider = rootEl.querySelector('#volume-slider');
  const btnEnter3D = rootEl.querySelector('#btn-enter-3d');
  const btnLaunch3D = rootEl.querySelector('#btn-launch-3d');
  const navOrbit = rootEl.querySelector('#nav-orbit');
  const btnResetCam = rootEl.querySelector('#btn-reset-cam');
  const btnExitOrbit = rootEl.querySelector('#btn-exit-orbit');
  const btnAutoTour = rootEl.querySelector('#btn-auto-tour');
  const waypointBtns = Array.from(rootEl.querySelectorAll('.waypoint-btn'));
  const errorBanner = rootEl.querySelector('#error-banner');
  const errorMsg = rootEl.querySelector('#error-banner-msg');
  const btnErrorDismiss = rootEl.querySelector('#btn-error-dismiss');
  const btnStats = rootEl.querySelector('#btn-engine-stats');
  const btnHome = rootEl.querySelector('#btn-home');
  const orbitSlider = rootEl.querySelector('#orbit-ignition-slider');
  const orbitVal = rootEl.querySelector('#orbit-ignition-val');

  const drawerBackdrop = rootEl.querySelector('#drawer-backdrop');
  const drawerPanel = rootEl.querySelector('#drawer-panel');
  const drawerKicker = rootEl.querySelector('#drawer-kicker');
  const drawerTitle = rootEl.querySelector('#drawer-title');
  const drawerBody = rootEl.querySelector('#drawer-body');
  const btnDrawerClose = rootEl.querySelector('#btn-drawer-close');
  const drawerButtons = Array.from(rootEl.querySelectorAll('[data-drawer]'));

  let activeDrawer = null;
  let reticleX = window.innerWidth * 0.44;
  let reticleY = window.innerHeight * 0.42;
  let targetReticleX = reticleX;
  let targetReticleY = reticleY;
  const fpsHistory = new Array(48).fill(60);

  // Dim reticle gently over interactive controls so it never gets stuck invisible
  window.addEventListener('pointermove', (e) => {
    targetReticleX = e.clientX;
    targetReticleY = e.clientY;
    const overUI = Boolean(e.target?.closest?.('button, input, .drawer-panel, .orbit-bar'));
    reticleEl.classList.toggle('is-hidden', overUI);
  });

  function formatParticleCount(n) {
    if (n >= 1000) return `${Math.round(n / 1000)}K`;
    return `${n}`;
  }

  function renderDrawerContent(type, snapshot) {
    if (type === 'beast') {
      drawerKicker.textContent = '01 // RIG ARCHITECTURE';
      drawerTitle.textContent = 'THE BEAST';
      const bonesHtml = snapshot.mappedBones
        .map((b) => `<span class="bone-pill">${b}</span>`)
        .join('');
      drawerBody.innerHTML = `
        <p>Ignis is perched atop a volcanic obsidian crest with a real-time articulated skeleton tracking your pointer across anatomical pitch and yaw limits while leaning into the scroll-driven inferno.</p>
        <div class="stat-grid">
          <div class="stat-card">
            <div class="stat-label">Active Rig Source</div>
            <div class="stat-value stat-value--amber" style="font-size:12px">${snapshot.rigStatus}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Jaw Gape Angle</div>
            <div class="stat-value" id="beast-jaw">${snapshot.rigTelemetry.jawOpenDeg}°</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Head Yaw</div>
            <div class="stat-value" id="beast-yaw">${snapshot.rigTelemetry.headYawDeg}°</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Head Pitch</div>
            <div class="stat-value" id="beast-pitch">${snapshot.rigTelemetry.headPitchDeg}°</div>
          </div>
        </div>
        <div>
          <span class="drawer-section-label">Mapped Skeletal Bones</span>
          <div class="bone-pill-list">${bonesHtml}</div>
        </div>
        <div>
          <span class="drawer-section-label">Custom GLB Drop-In</span>
          <div class="drawer-code-block">public/models/dragon.glb
// GLTFLoader + local DRACOLoader (/draco/)
// Auto-maps Head, Neck, Jaw, Wing_L, Wing_R, Chest</div>
        </div>
      `;
      return;
    }

    if (type === 'lore') {
      drawerKicker.textContent = '03 // CHRONICLES OF ASHVAIL';
      drawerTitle.textContent = 'LORE';
      drawerBody.innerHTML = `
        <p style="color:#f6e7cb;font-family:var(--font-display);font-size:15px;letter-spacing:0.04em;">“Before the ridge cooled, the Wyrm remembered.”</p>
        <p>High above the shattered caldera of Mount Ashveil perches Ignis, last of the magma-blooded drakes forged in the first tectonic breach. Beneath plates of vitrified obsidian, his veins run molten—brightening into a furnace chorus whenever storm pressure falls and ash sweeps across the basin.</p>
        <p>Sailors beyond the basalt shoals watch for two omens: cool slate moonlight gleaming along a serrated crown of horns, and the brief blue-white stutter inside the storm clouds moments before the mountain exhales liquid fire down into the abyss.</p>
        <div class="stat-grid">
          <div class="stat-card">
            <div class="stat-label">Domain</div>
            <div class="stat-value" style="font-size:13px">Mount Ashveil</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Core Temp</div>
            <div class="stat-value stat-value--amber" style="font-size:13px">~1,950°C</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Wingspan</div>
            <div class="stat-value" style="font-size:13px">~28 Meters</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Breath Profile</div>
            <div class="stat-value" style="font-size:13px">Curl Torrent</div>
          </div>
        </div>
      `;
      return;
    }

    if (type === 'source') {
      drawerKicker.textContent = '04 // ARCHITECTURE & SHADERS';
      drawerTitle.textContent = 'SOURCE CODE';
      drawerBody.innerHTML = `
        <p>Modular Vite + Three.js ES-module pipeline with custom GLSL shaders, GSAP ScrollTrigger scrubbing, post-processing bloom & heat haze, and Web Audio synthesis.</p>
        <div>
          <span class="drawer-section-label">Project Modules</span>
          <div class="code-list">
            <div class="code-row"><code>src/main.js</code><span>Renderer, Bloom, PMREM, loop</span></div>
            <div class="code-row"><code>src/scene/DragonRig.js</code><span>GLB/DRACO + GPU rig &amp; normals</span></div>
            <div class="code-row"><code>src/scene/FireSystem.js</code><span>Fire, smoke, steam &amp; nostril wisps</span></div>
            <div class="code-row"><code>src/scene/Environment.js</code><span>Sky, peaks, ocean, lightning &amp; mist</span></div>
            <div class="code-row"><code>src/scene/textures.js</code><span>PBR loader + Sobel normal gen</span></div>
            <div class="code-row"><code>src/shaders/ocean.vert/frag</code><span>Gerstner waves, Fresnel &amp; foam</span></div>
            <div class="code-row"><code>src/shaders/sky.vert/frag</code><span>Storm dome &amp; sheet lightning</span></div>
            <div class="code-row"><code>src/shaders/fireStream.vert/frag</code><span>2-shell turbulent core jet</span></div>
            <div class="code-row"><code>src/shaders/fire.vert/frag</code><span>3D Simplex curl &amp; flame atlas</span></div>
            <div class="code-row"><code>src/shaders/smoke.vert/frag</code><span>Fire-lit volumetric ash billows</span></div>
            <div class="code-row"><code>src/shaders/heatHaze.js</code><span>Projected thermal ripple pass</span></div>
            <div class="code-row"><code>src/audio/FireAudio.js</code><span>Surf, roar, steam &amp; thunder synth</span></div>
            <div class="code-row"><code>src/ui/HUD.js</code><span>Reticle, gauge, presets &amp; drawers</span></div>
          </div>
        </div>
      `;
      return;
    }

    if (type === 'stats') {
      drawerKicker.textContent = 'LIVE DIAGNOSTICS';
      drawerTitle.textContent = 'ENGINE STATS';
      const pct = Math.round(snapshot.ignition * 100);
      drawerBody.innerHTML = `
        <canvas id="fps-sparkline" class="fps-sparkline" width="360" height="58"></canvas>
        <div class="stat-grid">
          <div class="stat-card">
            <div class="stat-label">Frame Rate</div>
            <div class="stat-value stat-value--amber" id="d-stat-fps">${snapshot.fps} FPS</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Frame Time</div>
            <div class="stat-value" id="d-stat-frametime">${snapshot.frameTimeMs.toFixed(1)} ms</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">GPU Particles</div>
            <div class="stat-value" id="d-stat-particles">${snapshot.totalParticles.toLocaleString()}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Draw Calls</div>
            <div class="stat-value" id="d-stat-calls">${snapshot.drawCalls}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Triangles</div>
            <div class="stat-value" id="d-stat-tris">${snapshot.triangles.toLocaleString()}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Scroll Progress</div>
            <div class="stat-value stat-value--amber" id="d-stat-scroll">${Math.round(snapshot.scrollProgress * 100)}%</div>
          </div>
        </div>
        <div>
          <span class="drawer-section-label">Quality Preset</span>
          <div class="preset-row" role="group" aria-label="Render quality preset">
            <button type="button" class="hud-btn preset-btn ${snapshot.qualityPreset === 'low' ? 'is-active' : ''}" data-preset="low">LOW</button>
            <button type="button" class="hud-btn preset-btn ${snapshot.qualityPreset === 'med' ? 'is-active' : ''}" data-preset="med">MED</button>
            <button type="button" class="hud-btn preset-btn ${snapshot.qualityPreset === 'high' ? 'is-active' : ''}" data-preset="high">HIGH</button>
          </div>
          <div style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;font-family:var(--font-mono);font-size:10px;color:var(--text-muted);">
            <span>AUTO-ADAPTIVE DPR</span>
            <button type="button" class="hud-btn" id="btn-auto-dpr" style="padding:4px 9px;font-size:9.5px;" aria-pressed="${snapshot.autoDpr}">${snapshot.autoDpr ? 'ON' : 'OFF'}</button>
          </div>
        </div>
        <div class="drawer-slider-row">
          <div class="drawer-slider-header">
            <span>MANUAL IGNITION OVERRIDE</span>
            <span id="d-ignition-pct">${pct}%</span>
          </div>
          <input id="drawer-ignition-slider" class="ember-slider" type="range" min="0" max="100" value="${pct}" />
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button type="button" class="hud-btn" id="btn-sync-scroll">[ SYNC TO SCROLL ]</button>
          </div>
        </div>
        <p style="font-size:12px;color:var(--text-dim);">Active DPR: <code id="d-stat-dpr" style="color:#ffd096">${snapshot.pixelRatio.toFixed(2)}×</code>. Rendering via ACESFilmicToneMapping + PMREM + UnrealBloomPass + HeatHazePass + OutputPass.</p>
      `;

      const slider = drawerBody.querySelector('#drawer-ignition-slider');
      const dPct = drawerBody.querySelector('#d-ignition-pct');
      const syncBtn = drawerBody.querySelector('#btn-sync-scroll');
      const presetBtns = Array.from(drawerBody.querySelectorAll('.preset-btn'));
      const btnAutoDpr = drawerBody.querySelector('#btn-auto-dpr');
      slider.addEventListener('input', () => {
        const v = Number(slider.value) / 100;
        dPct.textContent = `${slider.value}%`;
        callbacks.onManualIgnition(v);
      });
      syncBtn.addEventListener('click', () => {
        callbacks.onClearManualIgnition();
      });
      presetBtns.forEach((pb) => {
        pb.addEventListener('click', () => {
          callbacks.onSetQualityPreset(pb.dataset.preset);
          presetBtns.forEach((b) => b.classList.toggle('is-active', b === pb));
        });
      });
      btnAutoDpr.addEventListener('click', () => {
        const enabled = callbacks.onToggleAutoDpr();
        btnAutoDpr.textContent = enabled ? 'ON' : 'OFF';
        btnAutoDpr.setAttribute('aria-pressed', String(enabled));
      });
    }
  }

  function openDrawer(type) {
    if (activeDrawer === type) {
      closeDrawer();
      return;
    }
    activeDrawer = type;
    const snap = callbacks.getSnapshot();
    renderDrawerContent(type, snap);
    drawerPanel.classList.add('is-open');
    drawerBackdrop.classList.add('is-open');
    document.body.classList.add('drawer-open');
    drawerButtons.forEach((b) => b.classList.toggle('is-active', b.dataset.drawer === type));
    btnStats.classList.toggle('is-active', type === 'stats');
  }

  function closeDrawer() {
    activeDrawer = null;
    drawerPanel.classList.remove('is-open');
    drawerBackdrop.classList.remove('is-open');
    document.body.classList.remove('drawer-open');
    drawerButtons.forEach((b) => b.classList.remove('is-active'));
    btnStats.classList.remove('is-active');
  }

  function setOrbitUI(enabled) {
    document.body.classList.toggle('orbit-active', enabled);
    navOrbit.classList.toggle('is-active', enabled);
    btnEnter3D.classList.toggle('is-active', enabled);
    btnLaunch3D.classList.toggle('is-active', enabled);
    btnEnter3D.textContent = enabled ? '[ EXIT 3D EXPERIENCE ]' : '[ ENTER 3D EXPERIENCE ]';
    telemetryRightEl.textContent = enabled
      ? 'ORBIT INSPECTION: ON • VOLUMETRIC FIRE SIMULATION'
      : 'SCROLL TRIGGER: ON • VOLUMETRIC FIRE SIMULATION';
  }

  // Event wiring
  drawerButtons.forEach((btn) =>
    btn.addEventListener('click', () => openDrawer(btn.dataset.drawer))
  );
  btnStats.addEventListener('click', () => openDrawer('stats'));
  btnDrawerClose.addEventListener('click', closeDrawer);
  drawerBackdrop.addEventListener('click', closeDrawer);

  btnEnter3D.addEventListener('click', () => callbacks.onToggleOrbit());
  btnLaunch3D.addEventListener('click', () => callbacks.onToggleOrbit(true));
  navOrbit.addEventListener('click', () => callbacks.onToggleOrbit());
  btnExitOrbit.addEventListener('click', () => callbacks.onToggleOrbit(false));
  btnResetCam.addEventListener('click', () => callbacks.onResetCamera());
  btnAutoTour.addEventListener('click', () => callbacks.onToggleAutoTour());
  waypointBtns.forEach((btn) =>
    btn.addEventListener('click', () => callbacks.onSelectWaypoint(Number(btn.dataset.waypoint)))
  );
  btnErrorDismiss.addEventListener('click', () => {
    errorBanner.hidden = true;
  });
  btnHome.addEventListener('click', () => {
    closeDrawer();
    callbacks.onHomeReset();
  });

  btnSound.addEventListener('click', async () => {
    const on = await callbacks.onToggleSound();
    btnSound.textContent = on ? '[ SOUND: ON ]' : '[ SOUND: OFF ]';
    btnSound.setAttribute('aria-pressed', String(on));
    btnSound.classList.toggle('is-active', on);
    volumeWrap.classList.toggle('is-visible', on);
  });

  volumeSlider.addEventListener('input', () => {
    callbacks.onSetVolume(Number(volumeSlider.value) / 100);
  });

  orbitSlider.addEventListener('input', () => {
    const v = Number(orbitSlider.value);
    orbitVal.textContent = `${v}%`;
    callbacks.onManualIgnition(v / 100);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (activeDrawer) closeDrawer();
      else callbacks.onToggleOrbit(false);
    } else if (e.key.toLowerCase() === 'r') {
      callbacks.onResetCamera();
    }
  });

  function drawSparkline(canvas) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle 60fps guide line
    ctx.strokeStyle = 'rgba(255, 198, 134, 0.14)';
    ctx.lineWidth = 1;
    const y60 = h - (60 / 90) * (h - 10) - 4;
    ctx.beginPath();
    ctx.moveTo(0, y60);
    ctx.lineTo(w, y60);
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i < fpsHistory.length; i++) {
      const x = (i / (fpsHistory.length - 1)) * w;
      const y = h - (Math.min(90, fpsHistory[i]) / 90) * (h - 10) - 4;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#ffaa4a';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  return {
    setOrbitUI,
    setActiveWaypoint(idx) {
      waypointBtns.forEach((b, i) => b.classList.toggle('is-active', i === idx));
    },
    setAutoTourUI(enabled) {
      btnAutoTour.classList.toggle('is-active', enabled);
      btnAutoTour.setAttribute('aria-pressed', String(enabled));
      btnAutoTour.textContent = enabled ? '[ STOP TOUR ]' : '[ AUTO TOUR ]';
    },
    showError(message) {
      errorMsg.textContent = String(message || 'Unknown rendering error');
      errorBanner.hidden = false;
    },
    syncOrbitSlider(ignition) {
      const pct = Math.round(ignition * 100);
      orbitSlider.value = String(pct);
      orbitVal.textContent = `${pct}%`;
    },
    update(dt, ignition, snapshot, pushFpsSample) {
      // Smoothly damp circular cursor reticle
      const k = Math.min(1, dt * 8.5);
      reticleX += (targetReticleX - reticleX) * k;
      reticleY += (targetReticleY - reticleY) * k;
      reticleEl.style.transform = `translate3d(${reticleX.toFixed(1)}px, ${reticleY.toFixed(1)}px, 0)`;

      // Scroll ring progress readout
      const pct = Math.round(ignition * 100);
      const offset = RING_CIRCUMFERENCE * (1 - ignition);
      ringEl.style.strokeDashoffset = offset.toFixed(2);
      pctEl.textContent = `${pct}%`;

      if (pushFpsSample) {
        fpsEl.textContent = String(snapshot.fps);
        particlesEl.textContent = formatParticleCount(snapshot.totalParticles);
        fpsHistory.push(snapshot.fps);
        fpsHistory.shift();

        if (activeDrawer === 'stats') {
          const sf = drawerBody.querySelector('#d-stat-fps');
          const sft = drawerBody.querySelector('#d-stat-frametime');
          const sp = drawerBody.querySelector('#d-stat-particles');
          const sc = drawerBody.querySelector('#d-stat-calls');
          const st = drawerBody.querySelector('#d-stat-tris');
          const ss = drawerBody.querySelector('#d-stat-scroll');
          const sdpr = drawerBody.querySelector('#d-stat-dpr');
          const spark = drawerBody.querySelector('#fps-sparkline');
          if (sf) sf.textContent = `${snapshot.fps} FPS`;
          if (sft) sft.textContent = `${snapshot.frameTimeMs.toFixed(1)} ms`;
          if (sp) sp.textContent = snapshot.totalParticles.toLocaleString();
          if (sc) sc.textContent = String(snapshot.drawCalls);
          if (st) st.textContent = snapshot.triangles.toLocaleString();
          if (ss) ss.textContent = `${Math.round(snapshot.scrollProgress * 100)}%`;
          if (sdpr) sdpr.textContent = `${snapshot.pixelRatio.toFixed(2)}×`;
          if (spark) drawSparkline(spark);
        } else if (activeDrawer === 'beast') {
          const bj = drawerBody.querySelector('#beast-jaw');
          const by = drawerBody.querySelector('#beast-yaw');
          const bp = drawerBody.querySelector('#beast-pitch');
          if (bj) bj.textContent = `${snapshot.rigTelemetry.jawOpenDeg}°`;
          if (by) by.textContent = `${snapshot.rigTelemetry.headYawDeg}°`;
          if (bp) bp.textContent = `${snapshot.rigTelemetry.headPitchDeg}°`;
        }
      }
    },
  };
}
