# IGNIS // The Wyrm's Inferno

Interactive cinematic 3D volcanic fire dragon hero built with **Three.js (WebGL 2.0)**, **Vite**, **GSAP ScrollTrigger**, custom **GLSL** shaders, and procedural **Web Audio API** synthesis.

## Features
- **Sculpted 3D Dragon (`public/models/dragon.glb`)**: 50K-triangle PBR dragon with JPEG-compressed 2K textures (`3.44 MB`), GPU head/neck cursor tracking, anatomical skull-joint jaw hinge, normal-rotated scroll-driven wing flapping, random-interval tail swagging, inner throat furnace glow, and procedural fallback rig.
- **Volumetric Fire & Impact VFX**: 2-shell displaced GLSL flame stream, 2×2 photographic flame atlas billows, velocity-stretched spark streaks, idle nostril wisps/sparks, and billowing amber-lit ocean impact steam.
- **Stormy Volcanic Ocean & Mountains**: Multi-octave Gerstner swells, Schlick Fresnel sky reflections, silky moonlight glints, domain-warped shoreline surf lace hugging the basalt perch, triplanar mountain rock detail, cool sea-mist ribbons, and synced sheet lightning.
- **Post-Processing**: `ACESFilmicToneMapping`, procedural stormy `PMREM` environment map, `UnrealBloomPass`, screen-projected `HeatHazeShader`, and `OutputPass`.
- **Procedural Web Audio**: Stereo ocean surf (modulated by camera height), volcanic wind, roaring fire filter sweep, boiling steam sizzle, ember crackles, sub-bass rumble, and delayed rolling thunder with live volume slider.
- **Interactive HUD**: Pinned `300vh` scroll ignition gauge, targeting reticle, Free-Orbit Inspection mode with 5 camera waypoints & Auto Tour, `LOW / MED / HIGH` quality presets, auto-adaptive DPR, responsive portrait layout, loading progress screen, and `01–04` slide-over drawers.

## Getting Started
```bash
npm install
npm run dev
```

Build for production:
```bash
npm run build
npm run preview
```

## Controls
- **Move cursor / drag touch**: Direct the dragon's gaze & camera parallax
- **Scroll**: Charge (`0–15%`) and unleash volumetric fire (`15–100%`) with wingbeats
- **`[ ENTER 3D EXPERIENCE ]` / `Esc`**: Toggle Free-Orbit mode & 5-waypoint Camera Tour
- **`R`**: Reset camera to Hero framing
- **`[ SOUND: OFF / ON ]`**: Unlock Web Audio soundscape & adjust volume slider
- **`[ VIEW ENGINE STATS ]`**: Inspect live FPS sparkline, frame time, draw calls, triangles, ignition override, quality presets, and auto-adaptive DPR

## Custom `.glb` Drop-In
Replace `public/models/dragon.glb` (or toggle `hasCustomModel` in `public/models/manifest.json`). Local Draco decoders are bundled under `public/draco/`.
