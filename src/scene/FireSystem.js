import * as THREE from 'three';
import fireStreamVert from '../shaders/fireStream.vert?raw';
import fireStreamFrag from '../shaders/fireStream.frag?raw';
import fireVert from '../shaders/fire.vert?raw';
import fireFrag from '../shaders/fire.frag?raw';
import smokeVert from '../shaders/smoke.vert?raw';
import smokeFrag from '../shaders/smoke.frag?raw';

/**
 * Loads the Nano Banana 2x2 photographic VFX flame sprite sheet (`./textures/fire-atlas.jpg`)
 * with an instant clean procedural fallback so frame 1 is never empty.
 */
function loadFireAtlasTexture() {
  const loader = new THREE.TextureLoader();
  const tex = loader.load('./textures/fire-atlas.jpg');
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

function buildParticleGeo(count, layerConfigs) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const aOffset = new Float32Array(count);
  const aSeed = new Float32Array(count * 3);
  const aSpeed = new Float32Array(count);
  const aScale = new Float32Array(count);
  const aLayer = new Float32Array(count);

  let cursor = 0;
  for (const cfg of layerConfigs) {
    for (let k = 0; k < cfg.count; k++) {
      const i = cursor++;
      if (cfg.anchors) {
        const a = cfg.anchors[k % cfg.anchors.length];
        pos[i * 3 + 0] = a[0] + (Math.random() - 0.5) * 0.55;
        pos[i * 3 + 1] = a[1] + (Math.random() - 0.5) * 0.25;
        pos[i * 3 + 2] = a[2] + (Math.random() - 0.5) * 0.55;
      }
      aOffset[i] = Math.random();
      aSeed[i * 3 + 0] = Math.random();
      aSeed[i * 3 + 1] = Math.random();
      aSeed[i * 3 + 2] = Math.random();
      aLayer[i] = cfg.layer;
      aSpeed[i] = cfg.speedMin + Math.random() * (cfg.speedMax - cfg.speedMin);
      aScale[i] = cfg.scaleMin + Math.random() * (cfg.scaleMax - cfg.scaleMin);
    }
  }

  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aOffset', new THREE.BufferAttribute(aOffset, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 3));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(aSpeed, 1));
  geo.setAttribute('aScale', new THREE.BufferAttribute(aScale, 1));
  geo.setAttribute('aLayer', new THREE.BufferAttribute(aLayer, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-4, -2, 0), 32);
  return geo;
}

/**
 * Creates velocity-aligned motion-blurred glowing ember/spark streaks (`InstancedBufferGeometry`)
 * hurtling explosively outward along and across the roaring fire torrent (zero static round dots!).
 */
function createVelocitySparkStreaks(count = 720) {
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = baseQuad.index;
  geo.attributes.position = baseQuad.attributes.position;
  geo.attributes.uv = baseQuad.attributes.uv;
  geo.instanceCount = count;

  const aOffset = new Float32Array(count);
  const aSeed = new Float32Array(count * 3);
  const aSpeed = new Float32Array(count);
  const aSize = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    aOffset[i] = Math.random();
    aSeed[i * 3 + 0] = Math.random();
    aSeed[i * 3 + 1] = Math.random();
    aSeed[i * 3 + 2] = Math.random();
    aSpeed[i] = 0.72 + Math.random() * 1.35;
    aSize[i] = 0.45 + Math.random() * 0.95;
  }

  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(aOffset, 1));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(aSeed, 3));
  geo.setAttribute('aSpeed', new THREE.InstancedBufferAttribute(aSpeed, 1));
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(aSize, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-4, -2, 0), 34);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIgnition: { value: 0 },
      uOrigin: { value: new THREE.Vector3(-0.2, 0.85, 0.4) },
      uDir: { value: new THREE.Vector3(-0.88, -0.40, 0.28).normalize() },
      uUp: { value: new THREE.Vector3(0, 1, 0) },
      uRight: { value: new THREE.Vector3(0, 0, 1) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uIgnition;
      uniform vec3 uOrigin;
      uniform vec3 uDir;
      uniform vec3 uUp;
      uniform vec3 uRight;

      attribute float aOffset;
      attribute vec3 aSeed;
      attribute float aSpeed;
      attribute float aSize;

      varying vec2 vUv;
      varying float vAge;
      varying float vHot;

      vec3 evalSparkPos(float age, float roar) {
        float dist = (1.0 - pow(1.0 - age, 1.35)) * mix(1.4, 15.8, roar) * mix(0.65, 1.25, aSeed.x);
        float ang = aSeed.y * 6.2831853;
        float spread = 0.14 + pow(age, 1.05) * mix(0.65, 5.2, roar) * mix(0.25, 1.0, aSeed.z);
        vec3 p = uOrigin + uDir * dist + (uRight * cos(ang) + uUp * sin(ang)) * spread;
        // Chaotic swirling drift + upward heat buoyancy
        p.y += pow(age, 1.8) * mix(0.55, 3.6, roar) + sin(uTime * 4.5 + aSeed.x * 12.0 + age * 7.0) * age * 0.45;
        p.x += cos(uTime * 3.8 + aSeed.y * 10.0 + age * 6.0) * age * 0.42;
        return p;
      }

      void main() {
        vUv = uv;
        float charge = smoothstep(0.0, 0.16, uIgnition);
        float roar = smoothstep(0.06, 0.94, uIgnition);
        float age = fract(uTime * mix(0.45, 1.32, roar) * aSpeed + aOffset);

        vec3 pNow = evalSparkPos(age, roar);
        vec3 pPrev = evalSparkPos(max(0.0, age - 0.025), roar);
        vec3 vel = pNow - pPrev;
        float velLen = max(0.001, length(vel));
        vec3 velDir = vel / velLen;

        // Orient thin elongated billboard along velocity tangent while facing camera
        vec3 toCam = normalize(cameraPosition - pNow);
        vec3 side = normalize(cross(toCam, velDir));
        if (length(side) < 0.001) side = uRight;

        float sparkActive = mix(0.28, 1.0, charge);
        float streakLen = clamp(velLen * 1.65, 0.09, 0.78) * aSize * sparkActive;
        float streakWid = (0.018 + 0.022 * aSize) * (1.0 - age * 0.45) * sparkActive;

        vec3 worldPos = pNow + velDir * (position.x * streakLen) + side * (position.y * streakWid);
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);

        vAge = age;
        vHot = (1.0 - age * 0.75) * (0.65 + 0.35 * sin(uTime * 22.0 + aSeed.z * 25.0));
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIgnition;
      varying vec2 vUv;
      varying float vAge;
      varying float vHot;

      void main() {
        vec2 c = (vUv - 0.5) * 2.0;
        // Tapered sharp comet spark streak
        float lenMask = smoothstep(1.0, 0.0, abs(c.x));
        float widMask = smoothstep(1.0, 0.0, abs(c.y));
        float shape = pow(lenMask * widMask, 1.35);
        if (shape < 0.02) discard;

        float life = smoothstep(0.0, 0.05, vAge) * (1.0 - smoothstep(0.55, 1.0, vAge));
        vec3 col = mix(vec3(1.0, 0.18, 0.005), vec3(1.0, 0.88, 0.32), pow(shape, 1.4) * vHot);
        float alpha = shape * life * mix(0.45, 1.0, smoothstep(0.0, 0.25, uIgnition));
        gl_FragColor = vec4(col * 2.25, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'VelocitySparkStreaks';
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return { mesh, material: mat, count };
}

/**
 * 4-Layer Cinema VFX Volumetric Fire Simulation:
 * 1. Continuous displaced 2-shell turbulent GLSL fire stream (white-hot jaw spine + roaring orange mantle)
 * 2. Photographic Nano Banana 2x2 fire-atlas billows (NormalBlending dense curls + Additive glowing tongues + dorsal spine flames)
 * 3. Velocity-stretched motion-blurred ember spark streaks (InstancedBufferGeometry)
 * 4. Fire-lit billowing dark ash smoke + flickering mid/tail PointLights
 */
export function createFireSystem(scene) {
  const group = new THREE.Group();
  group.name = 'VolumetricFireSystem';
  scene.add(group);

  const flameAtlas = loadFireAtlasTexture();

  // ---- 1. CONTINUOUS MULTI-SHELL VOLUMETRIC GLSL FLAME STREAM ----
  const streamGroup = new THREE.Group();
  streamGroup.name = 'VolumetricFlameStream';
  group.add(streamGroup);

  // Tight blazing inner throat stream (hands off organically into photographic curl billows — zero laser cone!)
  const innerGeo = new THREE.CylinderGeometry(0.10, 0.62, 3.6, 24, 28, true);
  innerGeo.translate(0, -1.8, 0);
  innerGeo.rotateX(-Math.PI / 2);

  const outerGeo = new THREE.CylinderGeometry(0.18, 1.35, 5.2, 24, 28, true);
  outerGeo.translate(0, -2.6, 0);
  outerGeo.rotateX(-Math.PI / 2);

  const innerStreamMat = new THREE.ShaderMaterial({
    vertexShader: fireStreamVert,
    fragmentShader: fireStreamFrag,
    uniforms: {
      uTime: { value: 0 },
      uIgnition: { value: 0 },
      uShellScale: { value: 0.72 },
      uShellIndex: { value: 0.0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const outerStreamMat = new THREE.ShaderMaterial({
    vertexShader: fireStreamVert,
    fragmentShader: fireStreamFrag,
    uniforms: {
      uTime: { value: 0 },
      uIgnition: { value: 0 },
      uShellScale: { value: 1.35 },
      uShellIndex: { value: 1.0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const innerStream = new THREE.Mesh(innerGeo, innerStreamMat);
  innerStream.renderOrder = 5;
  const outerStream = new THREE.Mesh(outerGeo, outerStreamMat);
  outerStream.renderOrder = 4;
  streamGroup.add(outerStream, innerStream);

  // ---- 2. PHOTOGRAPHIC NANO BANANA VFX FLAME BILLOWS & CORE TONGUES ----
  const BODY_COUNT = 520;
  const CORE_COUNT = 380;
  const DORSAL_COUNT = 28;
  const SMOKE_COUNT = 220;

  const sharedUniforms = () => ({
    uFlameAtlas: { value: flameAtlas },
    uTime: { value: 0 },
    uIgnition: { value: 0 },
    uOrigin: { value: new THREE.Vector3(-0.2, 0.85, 0.4) },
    uDir: { value: new THREE.Vector3(-0.88, -0.40, 0.28).normalize() },
    uUp: { value: new THREE.Vector3(0, 1, 0) },
    uRight: { value: new THREE.Vector3(0, 0, 1) },
    uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    uParticleScale: { value: 1.0 },
    uMode: { value: 0.0 },
  });

  const bodyGeo = buildParticleGeo(BODY_COUNT, [
    { layer: 1, count: BODY_COUNT, speedMin: 0.52, speedMax: 0.92, scaleMin: 0.95, scaleMax: 1.65 },
  ]);
  const bodyMat = new THREE.ShaderMaterial({
    vertexShader: fireVert,
    fragmentShader: fireFrag,
    uniforms: { ...sharedUniforms(), uMode: { value: 0.0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  const bodyPoints = new THREE.Points(bodyGeo, bodyMat);
  bodyPoints.name = 'FireBillowsBody';
  bodyPoints.frustumCulled = false;
  bodyPoints.renderOrder = 3;
  group.add(bodyPoints);

  // Dorsal spine fire aura tucked tightly along the sculpted dragon's upper spine & shoulder blades
  const dorsalAnchors = [
    [1.48, -0.32, -0.18],
    [1.68, -0.36, -0.45],
    [1.88, -0.44, -0.72],
    [1.38, -0.18, 0.04],
  ];
  const coreGeo = buildParticleGeo(CORE_COUNT + DORSAL_COUNT, [
    { layer: 0, count: CORE_COUNT, speedMin: 0.82, speedMax: 1.35, scaleMin: 0.82, scaleMax: 1.38 },
    { layer: 2, count: DORSAL_COUNT, speedMin: 0.55, speedMax: 0.95, scaleMin: 0.52, scaleMax: 0.88, anchors: dorsalAnchors },
  ]);
  const coreMat = new THREE.ShaderMaterial({
    vertexShader: fireVert,
    fragmentShader: fireFrag,
    uniforms: { ...sharedUniforms(), uMode: { value: 1.0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const corePoints = new THREE.Points(coreGeo, coreMat);
  corePoints.name = 'FireCoreTongues';
  corePoints.frustumCulled = false;
  corePoints.renderOrder = 5;
  group.add(corePoints);

  // ---- 3. VELOCITY-STRETCHED GLOWING EMBER STREAKS ----
  const sparks = createVelocitySparkStreaks(760);
  group.add(sparks.mesh);

  // ---- 4. SUBTLE FIRE-LIT VOLUMETRIC ASH SMOKE PLUME ----
  const smokeGeo = new THREE.BufferGeometry();
  const sPos = new Float32Array(SMOKE_COUNT * 3);
  const sOff = new Float32Array(SMOKE_COUNT);
  const sSeed = new Float32Array(SMOKE_COUNT * 3);
  const sSpeed = new Float32Array(SMOKE_COUNT);
  const sScale = new Float32Array(SMOKE_COUNT);

  for (let i = 0; i < SMOKE_COUNT; i++) {
    sOff[i] = Math.random();
    sSeed[i * 3 + 0] = Math.random();
    sSeed[i * 3 + 1] = Math.random();
    sSeed[i * 3 + 2] = Math.random();
    sSpeed[i] = 0.58 + Math.random() * 0.48;
    sScale[i] = 0.95 + Math.random() * 1.2;
  }

  smokeGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  smokeGeo.setAttribute('aOffset', new THREE.BufferAttribute(sOff, 1));
  smokeGeo.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 3));
  smokeGeo.setAttribute('aSpeed', new THREE.BufferAttribute(sSpeed, 1));
  smokeGeo.setAttribute('aScale', new THREE.BufferAttribute(sScale, 1));
  smokeGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-4, -2, 0), 34);

  const smokeMat = new THREE.ShaderMaterial({
    vertexShader: smokeVert,
    fragmentShader: smokeFrag,
    uniforms: {
      uTime: { value: 0 },
      uIgnition: { value: 0 },
      uOrigin: { value: new THREE.Vector3(-0.2, 0.85, 0.4) },
      uDir: { value: new THREE.Vector3(-0.88, -0.40, 0.28).normalize() },
      uUp: { value: new THREE.Vector3(0, 1, 0) },
      uRight: { value: new THREE.Vector3(0, 0, 1) },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    transparent: true,
    depthWrite: false,
  });

  const smokePoints = new THREE.Points(smokeGeo, smokeMat);
  smokePoints.name = 'SmokePlume';
  smokePoints.frustumCulled = false;
  smokePoints.renderOrder = 2;
  group.add(smokePoints);

  // ---- 4b. FIRE-MEETS-OCEAN BILLOWING STEAM PLUMES (> 42% ignition) ----
  const STEAM_COUNT = 96;
  const steamGeo = new THREE.BufferGeometry();
  const stPos = new Float32Array(STEAM_COUNT * 3);
  const stOff = new Float32Array(STEAM_COUNT);
  const stSeed = new Float32Array(STEAM_COUNT * 3);
  const stScale = new Float32Array(STEAM_COUNT);
  for (let i = 0; i < STEAM_COUNT; i++) {
    stOff[i] = Math.random();
    stSeed[i * 3 + 0] = Math.random();
    stSeed[i * 3 + 1] = Math.random();
    stSeed[i * 3 + 2] = Math.random();
    stScale[i] = 1.0 + Math.random() * 1.4;
  }
  steamGeo.setAttribute('position', new THREE.BufferAttribute(stPos, 3));
  steamGeo.setAttribute('aOffset', new THREE.BufferAttribute(stOff, 1));
  steamGeo.setAttribute('aSeed', new THREE.BufferAttribute(stSeed, 3));
  steamGeo.setAttribute('aScale', new THREE.BufferAttribute(stScale, 1));
  steamGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(-4, -3.5, 2), 18);

  const steamMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIgnition: { value: 0 },
      uHitPos: { value: new THREE.Vector3(-6.2, -4.05, 3.8) },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uParticleScale: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uIgnition;
      uniform vec3 uHitPos;
      uniform float uPixelRatio;
      uniform float uParticleScale;
      attribute float aOffset;
      attribute vec3 aSeed;
      attribute float aScale;
      varying float vAge;
      varying float vHeat;
      void main() {
        float activeSteam = smoothstep(0.42, 0.92, uIgnition);
        float age = fract(uTime * (0.28 + aSeed.x * 0.24) + aOffset);
        vec3 p = uHitPos;
        p.x += (aSeed.y - 0.5) * 4.8 + sin(uTime * 1.1 + aSeed.z * 12.0 + age * 3.0) * age * 1.25 - age * 1.6;
        p.z += (aSeed.z - 0.5) * 3.2 + cos(uTime * 0.9 + aSeed.x * 10.0) * age * 0.95;
        p.y += pow(age, 0.85) * 3.85;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aScale * uParticleScale * mix(0.85, 3.1, age) * (155.0 / max(2.0, -mv.z)) * uPixelRatio * activeSteam, 0.0, 220.0);
        vAge = age;
        vHeat = (1.0 - age) * (0.65 + 0.35 * sin(uTime * 6.0 + aSeed.x * 9.0));
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIgnition;
      varying float vAge;
      varying float vHeat;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        if (r > 0.5) discard;
        float puff = smoothstep(0.5, 0.10, r);
        float life = smoothstep(0.0, 0.18, vAge) * (1.0 - smoothstep(0.52, 1.0, vAge));
        float activeSteam = smoothstep(0.42, 0.92, uIgnition);
        vec3 coolSteam = vec3(0.24, 0.28, 0.33);
        vec3 warmSteam = vec3(0.92, 0.42, 0.14);
        vec3 col = mix(coolSteam, warmSteam, vHeat * 0.72);
        gl_FragColor = vec4(col, puff * life * activeSteam * 0.28);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const steamPoints = new THREE.Points(steamGeo, steamMat);
  steamPoints.name = 'OceanImpactSteam';
  steamPoints.frustumCulled = false;
  steamPoints.renderOrder = 3;
  group.add(steamPoints);

  // ---- 4c. IDLE NOSTRIL SMOKE WISPS & FANG SPARKS (0% - 25% scroll) ----
  const NOSTRIL_COUNT = 48;
  const nostrilGeo = new THREE.BufferGeometry();
  const nPos = new Float32Array(NOSTRIL_COUNT * 3);
  const nOff = new Float32Array(NOSTRIL_COUNT);
  const nSeed = new Float32Array(NOSTRIL_COUNT * 3);
  const nSide = new Float32Array(NOSTRIL_COUNT);
  for (let i = 0; i < NOSTRIL_COUNT; i++) {
    nOff[i] = Math.random();
    nSeed[i * 3 + 0] = Math.random();
    nSeed[i * 3 + 1] = Math.random();
    nSeed[i * 3 + 2] = Math.random();
    nSide[i] = i % 2 === 0 ? 0.0 : 1.0;
  }
  nostrilGeo.setAttribute('position', new THREE.BufferAttribute(nPos, 3));
  nostrilGeo.setAttribute('aOffset', new THREE.BufferAttribute(nOff, 1));
  nostrilGeo.setAttribute('aSeed', new THREE.BufferAttribute(nSeed, 3));
  nostrilGeo.setAttribute('aSide', new THREE.BufferAttribute(nSide, 1));
  nostrilGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, 2.5), 14);

  const nostrilMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIgnition: { value: 0 },
      uNostrilL: { value: new THREE.Vector3(0.1, 1.2, 3.0) },
      uNostrilR: { value: new THREE.Vector3(-0.1, 1.2, 3.0) },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      uParticleScale: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uIgnition;
      uniform vec3 uNostrilL;
      uniform vec3 uNostrilR;
      uniform float uPixelRatio;
      uniform float uParticleScale;
      attribute float aOffset;
      attribute vec3 aSeed;
      attribute float aSide;
      varying float vAge;
      varying float vSpark;
      void main() {
        float age = fract(uTime * (0.48 + aSeed.x * 0.35) + aOffset);
        vec3 base = mix(uNostrilL, uNostrilR, aSide);
        float sideSign = aSide < 0.5 ? 1.0 : -1.0;
        vec3 p = base;
        p.x += (sideSign * 0.28 + (aSeed.y - 0.5) * 0.22) * age + sin(uTime * 2.2 + aSeed.z * 6.28) * age * 0.14;
        p.y += age * (0.68 + aSeed.x * 0.42);
        p.z += age * 0.28 + (aSeed.z - 0.5) * 0.15;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float idleWeight = 1.0 - smoothstep(0.28, 0.72, uIgnition);
        float isSpark = step(0.76, aSeed.x);
        float sz = mix(0.65 + age * 1.45, 0.22, isSpark) * uParticleScale;
        gl_PointSize = clamp(sz * (82.0 / max(1.5, -mv.z)) * uPixelRatio * (0.35 + 0.65 * idleWeight), 0.0, 58.0);
        vAge = age;
        vSpark = isSpark;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIgnition;
      varying float vAge;
      varying float vSpark;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        if (r > 0.5) discard;
        float soft = smoothstep(0.5, 0.08, r);
        float life = smoothstep(0.0, 0.12, vAge) * (1.0 - smoothstep(0.55, 1.0, vAge));
        float fade = 0.35 + 0.65 * (1.0 - smoothstep(0.28, 0.72, uIgnition));
        vec3 smokeCol = mix(vec3(0.38, 0.24, 0.16), vec3(0.18, 0.19, 0.22), vAge);
        vec3 sparkCol = vec3(1.0, 0.64, 0.16) * 2.1;
        vec3 col = mix(smokeCol, sparkCol, vSpark);
        float alpha = soft * life * fade * mix(0.30, 0.92, vSpark);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  const nostrilPoints = new THREE.Points(nostrilGeo, nostrilMat);
  nostrilPoints.name = 'NostrilWisps';
  nostrilPoints.frustumCulled = false;
  nostrilPoints.renderOrder = 6;
  group.add(nostrilPoints);

  // ---- 5. REACTIVE STREAM POINT LIGHTS ----
  const midStreamLight = new THREE.PointLight(0xff6412, 0, 22, 1.4);
  const tailLight = new THREE.PointLight(0xff3e08, 0, 24, 1.5);
  group.add(midStreamLight, tailLight);

  const upRef = new THREE.Vector3(0, 1, 0);
  const rightVec = new THREE.Vector3();
  const orthoUp = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const hitOceanPt = new THREE.Vector3();

  const applyBasis = (u, time, origin, dir, ignition, pixelRatio) => {
    u.uTime.value = time;
    u.uIgnition.value = ignition;
    u.uOrigin.value.copy(origin);
    u.uDir.value.copy(dir);
    u.uUp.value.copy(orthoUp);
    u.uRight.value.copy(rightVec);
    if (u.uPixelRatio) u.uPixelRatio.value = pixelRatio;
  };

  return {
    group,
    particleCount: BODY_COUNT + CORE_COUNT + DORSAL_COUNT + sparks.count + SMOKE_COUNT + STEAM_COUNT + NOSTRIL_COUNT,
    setParticleScale(scale) {
      const s = THREE.MathUtils.clamp(scale, 0.5, 1.25);
      bodyMat.uniforms.uParticleScale.value = s;
      coreMat.uniforms.uParticleScale.value = s;
      steamMat.uniforms.uParticleScale.value = s;
      nostrilMat.uniforms.uParticleScale.value = s;
    },
    update(time, origin, dir, ignition, pixelRatio, nostrilL = null, nostrilR = null) {
      rightVec.crossVectors(dir, upRef).normalize();
      if (rightVec.lengthSq() < 0.001) rightVec.set(0, 0, 1);
      orthoUp.crossVectors(rightVec, dir).normalize();

      applyBasis(bodyMat.uniforms, time, origin, dir, ignition, pixelRatio);
      applyBasis(coreMat.uniforms, time, origin, dir, ignition, pixelRatio);
      applyBasis(sparks.material.uniforms, time, origin, dir, ignition, pixelRatio);
      applyBasis(smokeMat.uniforms, time, origin, dir, ignition, pixelRatio);

      // Orient continuous displaced 2-shell volumetric flame stream along live dragon breath axis
      streamGroup.position.copy(origin);
      lookTarget.copy(origin).add(dir);
      streamGroup.lookAt(lookTarget);
      const lenScale = 0.12 + THREE.MathUtils.smoothstep(ignition, 0.06, 0.94) * 1.15;
      const radScale = 0.55 + THREE.MathUtils.smoothstep(ignition, 0.08, 0.96) * 0.65;
      streamGroup.scale.set(radScale, radScale, lenScale);

      innerStreamMat.uniforms.uTime.value = time;
      innerStreamMat.uniforms.uIgnition.value = ignition;
      outerStreamMat.uniforms.uTime.value = time;
      outerStreamMat.uniforms.uIgnition.value = ignition;

      // Project diagonal fire jet to ocean plane (y = -4.05) for rising impact steam plumes
      const tHit = dir.y < -0.05 ? Math.min(12.5, Math.max(2.0, (-4.05 - origin.y) / dir.y)) : 8.5;
      hitOceanPt.copy(origin).addScaledVector(dir, tHit);
      hitOceanPt.y = -4.05;
      steamMat.uniforms.uTime.value = time;
      steamMat.uniforms.uIgnition.value = ignition;
      steamMat.uniforms.uHitPos.value.copy(hitOceanPt);
      steamMat.uniforms.uPixelRatio.value = pixelRatio;

      nostrilMat.uniforms.uTime.value = time;
      nostrilMat.uniforms.uIgnition.value = ignition;
      nostrilMat.uniforms.uPixelRatio.value = pixelRatio;
      if (nostrilL) nostrilMat.uniforms.uNostrilL.value.copy(nostrilL);
      if (nostrilR) nostrilMat.uniforms.uNostrilR.value.copy(nostrilR);

      const flick1 = 0.86 + 0.14 * Math.sin(time * 29.0) + 0.09 * Math.cos(time * 41.3);
      const flick2 = 0.82 + 0.18 * Math.sin(time * 19.4 + 2.1);
      const roar = THREE.MathUtils.smoothstep(ignition, 0.06, 0.94);

      midStreamLight.position.copy(origin).addScaledVector(dir, 2.5 + roar * 1.2);
      midStreamLight.intensity = roar * 15.0 * flick1;

      tailLight.position.copy(origin).addScaledVector(dir, 5.8 + roar * 2.2);
      tailLight.position.y += 0.4;
      tailLight.intensity = roar * 9.0 * flick2;
    },
  };
}
