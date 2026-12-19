import * as THREE from 'three';
import skyVert from '../shaders/sky.vert?raw';
import skyFrag from '../shaders/sky.frag?raw';
import oceanVert from '../shaders/ocean.vert?raw';
import oceanFrag from '../shaders/ocean.frag?raw';
import { createVolcanicRockTextures } from './textures.js';

const WATER_LEVEL = -4.1;

function pseudoRand(seed) {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function fbm2(x, y) {
  const n = (px, py) => {
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const fx = px - ix;
    const fy = py - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = pseudoRand(ix + iy * 57.0);
    const b = pseudoRand(ix + 1 + iy * 57.0);
    const c = pseudoRand(ix + (iy + 1) * 57.0);
    const d = pseudoRand(ix + 1 + (iy + 1) * 57.0);
    return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
  };
  let v = 0;
  let amp = 0.52;
  for (let i = 0; i < 5; i++) {
    v += amp * n(x, y);
    x = x * 2.04 + 1.3;
    y = y * 2.04 - 0.7;
    amp *= 0.48;
  }
  return v;
}

/**
 * Generates a high-detail indexed stratified volcanic basalt boulder with optional flat-capped summit shelf
 * so all 4 dragon claws seat solidly with zero floating or overhang.
 */
function createCraggyBasaltRock(radiusX, radiusY, radiusZ, segs = 40, seed = 1, capRatio = 0.52) {
  const geo = new THREE.SphereGeometry(1, segs, Math.round(segs * 0.75));
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const n1 = fbm2(x * 2.1 + seed * 3.1, z * 2.1 + y * 1.4);
    const n2 = fbm2(z * 4.4 - seed, x * 3.8 + y * 2.6);
    const ridge = 1.0 - Math.abs(n1 - 0.5) * 1.85;
    const strata = Math.sin(y * 7.5 + n1 * 4.2) * 0.055;
    const disp = 0.72 + ridge * 0.36 + (n2 - 0.5) * 0.20 + strata;

    x *= radiusX * disp;
    y *= radiusY * disp;
    z *= radiusZ * disp;

    const topCap = radiusY * capRatio;
    if (y > topCap) {
      // Flat-craggy summit shelf with subtle micro-relief (never rises unexpectedly to swallow claws!)
      y = topCap + (n2 - 0.5) * 0.045;
    }
    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * High-resolution jagged volcanic mountain ridge curved into a seamless panoramic amphitheater arc
 * with smooth horizontal edge taper so zero straight plane cutoffs ever appear from close-up orbit angles.
 */
function createVolcanicRidge(width, depth, maxHeight, segX, segZ, seed, mat, curveDepth = 22) {
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nx = x / width; // -0.5..0.5
    const nz = z / depth; // -0.5..0.5
    const envZ = Math.pow(Math.sin((nz + 0.5) * Math.PI), 0.72);
    const envX = Math.pow(Math.max(0, Math.sin((nx + 0.5) * Math.PI)), 0.65);

    const n1 = fbm2((nx + 2.0) * 7.5 + seed, (nz + 2.0) * 4.0 - seed * 0.5);
    const n2 = fbm2((nx - 1.5) * 15.0 + seed * 1.7, (nz + 1.0) * 9.0);
    const sharpCrag = Math.pow(Math.max(0, 1.0 - Math.abs(n1 - 0.5) * 2.1), 1.65);

    // Tall iconic right-side volcanic spire + jagged left caldera ridge (framing center open for dragon & wings)
    const rightVolcano = Math.exp(-Math.pow((nx - 0.24) * 5.0, 2.0)) * 1.32;
    const farRightSpire = Math.exp(-Math.pow((nx - 0.37) * 7.2, 2.0)) * 0.85;
    const leftCaldera = Math.exp(-Math.pow((nx + 0.32) * 5.2, 2.0)) * 0.76;
    const centerLow = 0.25 + 0.75 * Math.min(1.0, Math.abs(nx - 0.02) * 3.8);

    // Sink front/back & left/right outer edges cleanly down below horizon ground (-1.5 -> -2.8)
    const rawH = (sharpCrag * 0.52 + n2 * 0.22 + rightVolcano + farRightSpire + leftCaldera) * centerLow * envZ * envX * maxHeight;
    const edgeDrop = (1.0 - envX) * 2.8;
    const curvedZ = z + nx * nx * curveDepth; // Wrap left & right ridges smoothly around the horizon
    pos.setXYZ(i, x, rawH - edgeDrop - (nz > 0.42 ? 1.8 : 0), curvedZ);
  }

  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Injects crevice-selective glowing lava, flickering fire-stream rock bounce lighting,
 * and stormy silver moonlight edge rim directly into the hero obsidian cliff shader.
 */
function injectCliffShader(material, sharedUniforms) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uIgnition = sharedUniforms.uIgnition;
    shader.uniforms.uFirePos = sharedUniforms.uFirePos;
    shader.uniforms.uWaterLevel = sharedUniforms.uWaterLevel;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRockWorldPos;
        varying vec3 vRockWorldNorm;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 rwp = modelMatrix * vec4(transformed, 1.0);
        vRockWorldPos = rwp.xyz;
        vRockWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uIgnition;
        uniform vec3 uFirePos;
        uniform float uWaterLevel;
        varying vec3 vRockWorldPos;
        varying vec3 vRockWorldNorm;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Mask glowing molten lava strictly into steep lower crevices & deep canyon fissures (never plastered flat across top faces!)
        float lowerCrevice = smoothstep(-1.75, -3.55, vRockWorldPos.y);
        float steepness = 1.0 - smoothstep(0.32, 0.86, vRockWorldNorm.y);
        float lavaMask = clamp(lowerCrevice * 0.78 + steepness * 0.52, 0.08, 1.0);
        float pulse = 0.84 + 0.16 * sin(uTime * 2.1 + vRockWorldPos.x * 1.8 - vRockWorldPos.y * 2.4);
        totalEmissiveRadiance *= lavaMask * pulse;`
      )
      .replace(
        '#include <opaque_fragment>',
        `
        vec3 N = normalize(vRockWorldNorm);
        vec3 V = normalize(cameraPosition - vRockWorldPos);
        float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.4);

        // Cool stormy moonlight grazing obsidian ridges
        outgoingLight += vec3(0.24, 0.34, 0.52) * rim * smoothstep(0.05, 0.85, N.y) * 0.42;

        // Firelight modulated by dark basalt diffuseColor so jagged rock stays dark charcoal with fiery orange rims!
        vec3 toFire = uFirePos - vRockWorldPos;
        float fd = max(1.2, length(toFire));
        vec3 fDir = toFire / fd;
        float fAtten = 1.0 / (1.0 + fd * fd * 0.095);
        float fDiff = clamp(dot(N, fDir), 0.0, 1.0);
        float flick = 0.88 + 0.12 * sin(uTime * 25.0 + vRockWorldPos.x * 2.0);
        float roar = 0.12 + smoothstep(0.06, 0.94, uIgnition) * 1.45;
        outgoingLight += diffuseColor.rgb * vec3(1.0, 0.32, 0.03) * (fDiff * 1.25 + rim * 0.85) * fAtten * roar * flick;

        // Wet ocean splash darkening & glossy sea-bounce sheen hugging the waterline
        float dryMask = smoothstep(uWaterLevel - 0.05, uWaterLevel + 0.68, vRockWorldPos.y);
        outgoingLight *= mix(0.62, 1.0, dryMask);
        float wetRim = (1.0 - dryMask) * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.4);
        outgoingLight += mix(vec3(0.08, 0.16, 0.24), vec3(0.68, 0.22, 0.04), 0.35 + 0.55 * roar) * wetRim * 0.55;

        #include <opaque_fragment>
        `
      );
  };
  material.customProgramCacheKey = () => 'obsidian_cliff_crevice_v3';
}

/**
 * Injects triplanar volcanic rock strata detail, sharp ridge micro-contrast,
 * warm valley ash haze, and subtle moonlight rim onto distant mountains without altering geometry.
 */
function injectMountainShader(material, sharedUniforms) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uIgnition = sharedUniforms.uIgnition;
    shader.uniforms.uLightning = sharedUniforms.uLightning;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMtnWorldPos;
        varying vec3 vMtnWorldNorm;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 mwp = modelMatrix * vec4(transformed, 1.0);
        vMtnWorldPos = mwp.xyz;
        vMtnWorldNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uIgnition;
        uniform float uLightning;
        varying vec3 vMtnWorldPos;
        varying vec3 vMtnWorldNorm;

        float mHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float mNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mHash(i), mHash(i + vec2(1.0, 0.0)), u.x),
            mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float mFbm(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          for (int i = 0; i < 4; i++) {
            v += a * mNoise(p);
            p *= 2.07;
            a *= 0.48;
          }
          return v;
        }`
      )
      .replace(
        '#include <dithering_fragment>',
        `
        vec3 N = normalize(vMtnWorldNorm);
        vec3 V = normalize(cameraPosition - vMtnWorldPos);
        vec3 triW = pow(abs(N), vec3(3.0));
        triW /= max(0.001, triW.x + triW.y + triW.z);
        // Triplanar volcanic strata & crag breakup so distant ridges match foreground basalt texture
        float nXY = mFbm(vMtnWorldPos.xy * vec2(0.32, 0.65));
        float nZY = mFbm(vMtnWorldPos.zy * vec2(0.32, 0.65));
        float nXZ = mFbm(vMtnWorldPos.xz * 0.24);
        float triDetail = nXY * triW.z + nZY * triW.x + nXZ * triW.y;
        float strata = 0.5 + 0.5 * sin(vMtnWorldPos.y * 2.4 + triDetail * 6.5);
        float cragShade = mix(0.62, 1.18, clamp(triDetail * 0.72 + strata * 0.28, 0.0, 1.0));
        float steepRock = 1.0 - smoothstep(0.35, 0.85, N.y);
        gl_FragColor.rgb *= mix(0.92, cragShade, 0.58 + 0.32 * steepRock);

        float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
        // Cool mist moonlight grazing mountain silhouette crests (flashes subtly with lightning)
        gl_FragColor.rgb += vec3(0.28, 0.36, 0.50) * rim * smoothstep(0.15, 0.9, N.y) * (0.55 + uLightning * 0.85) * cragShade;
        // Deep moody smoky volcanic mist rising around valley floor
        float valley = smoothstep(0.2, -5.6, vMtnWorldPos.y);
        gl_FragColor.rgb += vec3(0.24, 0.06, 0.012) * valley * (0.18 + 0.35 * uIgnition);
        #include <dithering_fragment>
        `
      );
  };
  material.customProgramCacheKey = () => 'volcanic_mountain_mist_v3';
}

/**
 * Generates crisp subtle drifting glowing volcanic embers rising across the dark stormy atmosphere.
 */
function createAmbientEmbers(count = 260) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = (Math.random() - 0.5) * 28;
    positions[i * 3 + 1] = -5.5 + Math.random() * 14;
    positions[i * 3 + 2] = -9 + Math.random() * 16;

    seeds[i * 3 + 0] = Math.random();
    seeds[i * 3 + 1] = 0.35 + Math.random() * 0.85;
    seeds[i * 3 + 2] = Math.random() * Math.PI * 2;
    sizes[i] = 1.0 + Math.random() * 2.2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIgnition: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uIgnition;
      uniform float uPixelRatio;
      attribute vec3 aSeed;
      attribute float aSize;
      varying float vLife;
      varying float vFlicker;

      void main() {
        vec3 p = position;
        float speed = mix(0.24, 0.72, uIgnition) * aSeed.y;
        float t = fract(uTime * speed * 0.13 + aSeed.x);
        p.y = -5.2 + t * 14.5;
        p.x += sin(uTime * 0.85 + aSeed.z + t * 5.0) * (0.55 + uIgnition * 0.85) - t * 1.2 * uIgnition;
        p.z += cos(uTime * 0.65 + aSeed.z * 1.4 + t * 3.8) * 0.45;

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * mix(0.8, 1.25, uIgnition) * (42.0 / max(2.2, -mv.z)) * uPixelRatio, 1.0, 12.0);
        vLife = sin(t * 3.1415926);
        vFlicker = 0.55 + 0.45 * sin(uTime * 11.0 + aSeed.z * 7.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIgnition;
      varying float vLife;
      varying float vFlicker;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        // Slightly elongated tiny ash spark silhouette
        float r = length(uv * vec2(1.45, 0.85));
        if (r > 0.5) discard;
        float glow = exp(-r * r * 20.0);
        vec3 col = mix(vec3(1.0, 0.24, 0.01), vec3(1.0, 0.78, 0.22), glow);
        float alpha = glow * vLife * vFlicker * mix(0.45, 0.92, uIgnition);
        gl_FragColor = vec4(col * 1.8, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'AmbientEmbers';
  return { points, material: mat, count };
}

/**
 * Soft drifting low-lying volcanic smoke/mist planes weaving between mountains and cliff base.
 */
function createVolumetricMistPlanes() {
  const group = new THREE.Group();
  const uniformsList = [];

  const configs = [
    { x: -3.6, y: -2.4, z: -6.8, w: 24, h: 9.5, opacity: 0.24, seed: 1.4, speed: 0.055, warmMix: 1.0 },
    { x: 5.2, y: -1.8, z: -10.5, w: 26, h: 11.0, opacity: 0.26, seed: 4.8, speed: -0.045, warmMix: 1.0 },
    { x: 0.8, y: -3.2, z: -3.5, w: 18, h: 6.5, opacity: 0.20, seed: 8.9, speed: 0.07, warmMix: 1.0 },
    // Cool low-lying sea-mist ribbons feathering the bay coastline right along the mountain foothills
    { x: -5.5, y: -3.35, z: -14.8, w: 32, h: 5.4, opacity: 0.56, seed: 11.4, speed: 0.032, warmMix: 0.14 },
    { x: 4.2, y: -3.35, z: -16.2, w: 32, h: 5.4, opacity: 0.52, seed: 15.7, speed: -0.028, warmMix: 0.12 },
  ];

  for (const cfg of configs) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIgnition: { value: 0 },
        uSeed: { value: cfg.seed },
        uOpacity: { value: cfg.opacity },
        uSpeed: { value: cfg.speed },
        uWarmMix: { value: cfg.warmMix ?? 1.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uIgnition;
        uniform float uSeed;
        uniform float uOpacity;
        uniform float uSpeed;
        uniform float uWarmMix;
        varying vec2 vUv;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.05;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec2 c = vUv - 0.5;
          float env = smoothstep(0.52, 0.14, length(c * vec2(1.0, 1.45)));
          float n = fbm(vUv * vec2(3.8, 2.2) + vec2(uTime * uSpeed + uSeed, -uTime * 0.025));
          float wisp = smoothstep(0.28, 0.85, n) * env;
          vec3 dark = mix(vec3(0.022, 0.028, 0.042), vec3(0.08, 0.085, 0.10), uWarmMix);
          vec3 warm = vec3(0.62, 0.18, 0.035);
          float lit = smoothstep(0.88, 0.10, vUv.y) * (0.25 + 0.72 * uIgnition) * uWarmMix;
          vec3 col = mix(dark, warm, lit * n);
          gl_FragColor = vec4(col, wisp * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(cfg.w, cfg.h), mat);
    mesh.position.set(cfg.x, cfg.y, cfg.z);
    group.add(mesh);
    uniformsList.push(mat.uniforms);
  }

  return { group, uniformsList };
}

/**
 * Builds a radial-biased polar ocean disc concentrating wave triangle density near the volcanic rock island
 * while extending seamlessly beneath the horizon mountains out to the storm sky dome.
 */
function createOceanGeometry(radius = 66, radialSegs = 128, ringSegs = 64) {
  const verts = [];
  const uvs = [];
  const indices = [];

  for (let ir = 0; ir <= ringSegs; ir++) {
    const t = ir / ringSegs;
    const r = Math.pow(t, 1.85) * radius;
    for (let ia = 0; ia <= radialSegs; ia++) {
      const theta = (ia / radialSegs) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      verts.push(x, 0, z);
      uvs.push(x / (radius * 2) + 0.5, z / (radius * 2) + 0.5);
    }
  }

  const stride = radialSegs + 1;
  for (let ir = 0; ir < ringSegs; ir++) {
    for (let ia = 0; ia < radialSegs; ia++) {
      const a = ir * stride + ia;
      const b = a + 1;
      const c = (ir + 1) * stride + ia;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a branching jagged forked lightning ribbon BufferGeometry (core + ionized halo)
 * descending through the storm clouds behind the volcanic mountain silhouettes.
 */
function buildLightningBoltGeometry(seed = 1, startX = 0, topY = 26, endY = -1.5, zPos = -38, widthBase = 0.42) {
  let s = seed * 97.31 + 11.7;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };

  const subdivide = (pts, jitter, passes) => {
    let cur = pts;
    let j = jitter;
    for (let p = 0; p < passes; p++) {
      const next = [cur[0]];
      for (let i = 0; i < cur.length - 1; i++) {
        const a = cur[i];
        const b = cur[i + 1];
        const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
        mid.x += (rand() - 0.5) * j;
        mid.z += (rand() - 0.5) * j * 0.35;
        next.push(mid, b);
      }
      cur = next;
      j *= 0.54;
    }
    return cur;
  };

  const mainEnd = new THREE.Vector3(startX + (rand() - 0.5) * 9.0, endY, zPos);
  const mainSpine = subdivide(
    [new THREE.Vector3(startX, topY, zPos), mainEnd],
    9.5,
    5
  );

  const segments = [{ pts: mainSpine, w: widthBase, isMain: 1.0 }];

  // 3-4 branching secondary forks splitting organically off mid-cloud & ridge heights
  const branchCount = 3 + (rand() > 0.5 ? 1 : 0);
  for (let b = 0; b < branchCount; b++) {
    const idx = Math.floor((0.18 + b * 0.17 + rand() * 0.08) * (mainSpine.length - 1));
    const origin = mainSpine[idx].clone();
    const side = (b % 2 === 0 ? 1 : -1) * (rand() > 0.25 ? 1 : -1);
    const lenY = (topY - endY) * (0.22 + rand() * 0.24);
    const tip = new THREE.Vector3(
      origin.x + side * (4.2 + rand() * 5.8),
      origin.y - lenY,
      origin.z + (rand() - 0.5) * 2.5
    );
    const forkPts = subdivide([origin, tip], 3.8, 4);
    segments.push({ pts: forkPts, w: widthBase * (0.42 + rand() * 0.2), isMain: 0.38 });
  }

  const positions = [];
  const uvs = [];
  const aIsMain = [];
  const indices = [];
  let vBase = 0;

  for (const seg of segments) {
    const n = seg.pts.length;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const p = seg.pts[i];
      const halfW = seg.w * (1.0 - t * 0.52);
      // Camera-oriented XY ribbon facing toward the hero viewer (+Z)
      positions.push(p.x - halfW, p.y, p.z);
      positions.push(p.x + halfW, p.y, p.z);
      uvs.push(0, t);
      uvs.push(1, t);
      aIsMain.push(seg.isMain, seg.isMain);

      if (i < n - 1) {
        const i0 = vBase + i * 2;
        indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
      }
    }
    vBase += n * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aIsMain', new THREE.Float32BufferAttribute(aIsMain, 1));
  geo.setIndex(indices);
  return geo;
}

/**
 * Generates a lightweight procedural stormy sky + amber horizon PMREM environment map
 * so obsidian dragon scales, claws, horns, and wet shoreline rock pick up authentic PBR reflections.
 */
export function createStormEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const domeGeo = new THREE.SphereGeometry(12, 24, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(vec3(0.08, 0.05, 0.04), vec3(0.16, 0.24, 0.36), smoothstep(0.45, 0.95, h));
        // Storm moon soft highlight overhead rear-right
        float moon = pow(max(0.0, dot(d, normalize(vec3(0.32, 0.68, -0.65)))), 14.0);
        col += vec3(0.95, 1.15, 1.45) * moon;
        // Volcanic amber glow band along lower-left horizon
        float fireBand = pow(max(0.0, dot(d, normalize(vec3(-0.72, -0.08, -0.65)))), 3.0) * smoothstep(0.62, 0.15, d.y);
        col += vec3(1.15, 0.38, 0.08) * fireBand * 0.85;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const rt = pmrem.fromScene(envScene, 0.04);
  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();
  return rt.texture;
}

export function createEnvironment(scene) {
  const group = new THREE.Group();
  group.name = 'VolcanicEnvironment';
  scene.add(group);

  // Smoky volcanic atmospheric depth fog seamlessly blending mountains into the matte storm sky
  scene.fog = new THREE.FogExp2(0x161419, 0.024);

  const sharedUniforms = {
    uTime: { value: 0 },
    uIgnition: { value: 0 },
    uLightning: { value: 0 },
    uFirePos: { value: new THREE.Vector3(-2.5, -0.6, 1.2) },
    uWaterLevel: { value: WATER_LEVEL },
  };

  // Storm sheet-lightning & forked bolt scheduler (synced across sky dome, bolts, mountain crests, ocean & thunder)
  const lightningZones = [
    { x: -16, topY: 25, endY: 1.5, z: -38, seed: 3.1 },
    { x: 11, topY: 26, endY: 4.5, z: -40, seed: 7.4 },
    { x: -4, topY: 24, endY: -1.5, z: -42, seed: 12.8 },
    { x: 24, topY: 25, endY: 3.2, z: -36, seed: 19.3 },
  ];
  const boltMat = new THREE.ShaderMaterial({
    uniforms: {
      uIntensity: { value: 0 },
      uProgress: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute float aIsMain;
      varying vec2 vUv;
      varying float vIsMain;
      void main() {
        vUv = uv;
        vIsMain = aIsMain;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      uniform float uProgress;
      varying vec2 vUv;
      varying float vIsMain;
      void main() {
        // Vertical descent reveal + crisp electric plasma core wrapped in violet-cyan bloom halo
        float reveal = smoothstep(uProgress + 0.04, uProgress - 0.14, vUv.y);
        float d = abs(vUv.x - 0.5) * 2.0;
        float core = exp(-d * d * 18.0);
        float halo = exp(-d * d * 3.2);
        vec3 col = mix(vec3(0.38, 0.58, 1.0), vec3(0.96, 0.99, 1.0), core);
        float alpha = (core * 1.45 + halo * 0.65) * reveal * uIntensity * mix(0.62, 1.0, vIsMain);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * (1.25 + core * 3.1), min(1.0, alpha));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const boltMeshes = lightningZones.map((zone) => {
    const mesh = new THREE.Mesh(
      buildLightningBoltGeometry(zone.seed, zone.x, zone.topY, zone.endY, zone.z, 0.78),
      boltMat
    );
    mesh.visible = false;
    mesh.renderOrder = 1;
    group.add(mesh);
    return mesh;
  });
  const lightning = {
    cooldown: 2.2, // First dramatic bolt flashes ~2s after load so visitors see it right away
    timer: -1,
    activeIdx: 0,
    value: 0,
    boltDir: new THREE.Vector3(-0.35, 0.34, -0.87).normalize(),
    triggerThunder: false,
  };
  const activateLightningStrike = (forcedIdx = -1) => {
    const idx = forcedIdx >= 0 ? forcedIdx % lightningZones.length : Math.floor(Math.random() * lightningZones.length);
    lightning.activeIdx = idx;
    lightning.timer = 0;
    lightning.triggerThunder = true;
    const z = lightningZones[idx];
    lightning.boltDir.set(z.x, 12.0, z.z).normalize();
    boltMeshes.forEach((m, i) => {
      m.visible = i === idx;
    });
  };

  // 1. Stormy Volumetric Matte-Painted Sky Dome (`./textures/storm-sky.jpg` + dynamic GLSL glow)
  const skyGeo = new THREE.SphereGeometry(68, 42, 28);
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    uniforms: {
      uSkyTex: { value: null },
      uHasSkyTex: { value: 0.0 },
      uTime: { value: 0 },
      uIgnition: { value: 0 },
      uLightning: { value: 0 },
      uLightningDir: { value: lightning.boltDir.clone() },
    },
    side: THREE.BackSide,
    depthWrite: false,
  });

  // 1b. Storm-Lit Volcanic Ocean Surface (Gerstner waves + capillary ripples + dynamic fire/lava/moon reflections)
  const oceanGeo = createOceanGeometry(66, 128, 64);
  const oceanMat = new THREE.ShaderMaterial({
    vertexShader: oceanVert,
    fragmentShader: oceanFrag,
    uniforms: {
      uSkyTex: { value: null },
      uHasSkyTex: { value: 0.0 },
      uTime: { value: 0 },
      uIgnition: { value: 0 },
      uLightning: { value: 0 },
      uLightningDir: { value: lightning.boltDir.clone() },
      uWaterLevel: { value: WATER_LEVEL },
      uMoonDir: { value: new THREE.Vector3(3.5, 9.0, -7.5).normalize() },
      uMoonColor: { value: new THREE.Color(0xaac8ef) },
      uRimDir: { value: new THREE.Vector3(-6.5, 5.8, 6.2).normalize() },
      uRimColor: { value: new THREE.Color(0x8bb0da) },
      uLavaLightPos: { value: new THREE.Vector3(0.35, -2.65, 1.05) },
      uLavaLightIntensity: { value: 8.0 },
      uMouthPos: { value: new THREE.Vector3(-0.2, 0.85, 0.4) },
      uFireDir: { value: new THREE.Vector3(-0.88, -0.4, 0.28).normalize() },
      uFirePos: { value: new THREE.Vector3(-2.5, -0.6, 1.2) },
      uFireTailPos: { value: new THREE.Vector3(-5.2, -1.8, 2.2) },
      uFogColor: { value: scene.fog.color.clone() },
      uFogDensity: { value: scene.fog.density },
    },
  });

  const texLoader = new THREE.TextureLoader();
  texLoader.load('./textures/storm-sky.jpg', (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    skyMat.uniforms.uSkyTex.value = tex;
    skyMat.uniforms.uHasSkyTex.value = 1.0;
    oceanMat.uniforms.uSkyTex.value = tex;
    oceanMat.uniforms.uHasSkyTex.value = 1.0;
  });

  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'StormSkyDome';
  group.add(skyDome);

  // 2. High-detail Sobel-normal volcanic rock materials (NO low-poly flatShading!)
  const rockTex = createVolcanicRockTextures(512);

  const cliffMat = new THREE.MeshStandardMaterial({
    color: 0x3b3638,
    map: rockTex.map,
    normalMap: rockTex.normalMap,
    normalScale: new THREE.Vector2(2.1, 2.1),
    roughnessMap: rockTex.roughnessMap,
    roughness: 0.78,
    metalness: 0.16,
    emissive: new THREE.Color(0xff4206),
    emissiveMap: rockTex.emissiveMap,
    emissiveIntensity: 1.85,
  });
  injectCliffShader(cliffMat, sharedUniforms);

  const mountainMat = new THREE.MeshStandardMaterial({
    color: 0x22232b,
    normalMap: rockTex.normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.92,
    metalness: 0.08,
  });
  injectMountainShader(mountainMat, sharedUniforms);

  // 3. Curved panoramic volcanic mountain amphitheater encircling the horizon (zero straight plane cutoffs!)
  const farMountains = createVolcanicRidge(148, 32, 11.4, 112, 24, 2.3, mountainMat, 38);
  farMountains.position.set(1.5, -6.2, -32);
  group.add(farMountains);

  const midMountains = createVolcanicRidge(104, 22, 6.9, 84, 18, 7.1, mountainMat, 26);
  midMountains.position.set(0.8, -6.1, -21);
  group.add(midMountains);

  // 4. Sculpted Obsidian Cliff Perch engineered with EXACT flat-craggy top elevations beneath dragon.glb's 4 claws:
  // Dragon front claws rest at y = -2.02 (FL/FR), back claws at y = -1.94 (BL/BR).
  // Exact boulder top = pos.y + scale.y * cap => kept cleanly at -2.04..-1.98 so ALL 4 claws sit ON TOP with zero sinking!
  const perchGroup = new THREE.Group();
  perchGroup.name = 'ObsidianPerch';

  const rockSpecs = [
    // Primary summit mesa: top = -3.65 + 2.55 * 0.64 = -2.018
    { pos: [1.18, -3.65, 0.62], scale: [3.35, 2.55, 3.15], rot: [0.0, -0.48, 0.0], seed: 2.1, cap: 0.64 },
    // Front-left basalt shelf under front-right paw: top = -3.52 + 2.28 * 0.66 = -2.015
    { pos: [0.05, -3.52, 1.55], scale: [1.75, 2.28, 1.55], rot: [0.0, -0.35, 0.0], seed: 4.8, cap: 0.66 },
    // Front-right basalt shelf under front-left paw: top = -3.52 + 2.28 * 0.66 = -2.015
    { pos: [1.65, -3.52, 1.15], scale: [1.95, 2.28, 1.75], rot: [0.0, 0.32, 0.0], seed: 7.4, cap: 0.66 },
    // Rear elevated shelf under crouched hindlegs (BL/BR minY = -1.94): top = -3.62 + 2.40 * 0.66 = -2.036 (zero hindleg sinking!)
    { pos: [2.05, -3.62, -0.58], scale: [2.55, 2.40, 2.15], rot: [0.0, 0.25, 0.0], seed: 10.2, cap: 0.66 },
    // Foreground steep basalt tooth framing lower center molten crevice
    { pos: [0.65, -4.42, 2.65], scale: [1.85, 1.85, 1.45], rot: [0.12, 0.72, -0.06], seed: 13.7, cap: 0.56 },
    // Far right jagged ledge dropping off into volcanic mist
    { pos: [4.55, -4.45, -1.65], scale: [2.35, 2.15, 1.85], rot: [0.04, -0.35, -0.14], seed: 16.3, cap: 0.52 },
  ];

  for (const spec of rockSpecs) {
    const geo = createCraggyBasaltRock(spec.scale[0], spec.scale[1], spec.scale[2], 44, spec.seed, spec.cap);
    const mesh = new THREE.Mesh(geo, cliffMat);
    mesh.position.set(...spec.pos);
    mesh.rotation.set(...spec.rot);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    perchGroup.add(mesh);
  }

  // Deep glowing magma heart nestled down inside the central boulder crevices
  const cliffLavaLight = new THREE.PointLight(0xff4206, 8.0, 12, 1.6);
  cliffLavaLight.position.set(0.35, -2.65, 1.05);
  perchGroup.add(cliffLavaLight);

  group.add(perchGroup);

  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.name = 'StormOcean';
  group.add(oceanMesh);

  // 5. Drifting volumetric volcanic mist planes & crisp ambient ash embers
  const mist = createVolumetricMistPlanes();
  group.add(mist.group);

  const embers = createAmbientEmbers(260);
  group.add(embers.points);

  return {
    group,
    emberCount: embers.count,
    triggerLightning(idx = -1) {
      activateLightningStrike(idx);
    },
    update(time, ignition, pixelRatio, firePos, mouthPos, breathDir, fireTailPos, dt = 0.016) {
      // Advance dramatic triple-strobe forked lightning strike cycle
      lightning.triggerThunder = false;
      if (lightning.timer >= 0) {
        lightning.timer += dt;
        const t = lightning.timer;
        const p1 = Math.exp(-Math.pow((t - 0.07) / 0.048, 2.0));
        const p2 = 0.85 * Math.exp(-Math.pow((t - 0.24) / 0.062, 2.0));
        const p3 = 0.52 * Math.exp(-Math.pow((t - 0.44) / 0.095, 2.0));
        lightning.value = Math.min(1.0, p1 + p2 + p3);
        boltMat.uniforms.uIntensity.value = lightning.value;
        boltMat.uniforms.uProgress.value = Math.min(1.0, t / 0.14);
        if (t > 0.78) {
          lightning.timer = -1;
          lightning.value = 0;
          boltMat.uniforms.uIntensity.value = 0;
          boltMeshes.forEach((m) => (m.visible = false));
          // Slightly livelier storm cadence while roaring
          lightning.cooldown = (5.2 + Math.random() * 5.4) * (1.0 - ignition * 0.24);
        }
      } else {
        lightning.value = 0;
        boltMat.uniforms.uIntensity.value = 0;
        lightning.cooldown -= dt;
        if (lightning.cooldown <= 0) {
          activateLightningStrike();
        }
      }

      sharedUniforms.uTime.value = time;
      sharedUniforms.uIgnition.value = ignition;
      sharedUniforms.uLightning.value = lightning.value;
      if (firePos) sharedUniforms.uFirePos.value.copy(firePos);

      skyMat.uniforms.uTime.value = time;
      skyMat.uniforms.uIgnition.value = ignition;
      skyMat.uniforms.uLightning.value = lightning.value;
      skyMat.uniforms.uLightningDir.value.copy(lightning.boltDir);

      cliffMat.emissiveIntensity =
        1.45 + 0.35 * Math.sin(time * 1.9) + ignition * 1.25;
      cliffLavaLight.intensity =
        6.5 + 1.8 * Math.sin(time * 3.1) + ignition * 9.0;

      oceanMat.uniforms.uTime.value = time;
      oceanMat.uniforms.uIgnition.value = ignition;
      oceanMat.uniforms.uLightning.value = lightning.value;
      oceanMat.uniforms.uLightningDir.value.copy(lightning.boltDir);
      oceanMat.uniforms.uLavaLightIntensity.value = cliffLavaLight.intensity;
      if (firePos) oceanMat.uniforms.uFirePos.value.copy(firePos);
      if (mouthPos) oceanMat.uniforms.uMouthPos.value.copy(mouthPos);
      if (breathDir) oceanMat.uniforms.uFireDir.value.copy(breathDir);
      if (fireTailPos) oceanMat.uniforms.uFireTailPos.value.copy(fireTailPos);

      embers.material.uniforms.uTime.value = time;
      embers.material.uniforms.uIgnition.value = ignition;
      embers.material.uniforms.uPixelRatio.value = pixelRatio;

      for (const u of mist.uniformsList) {
        u.uTime.value = time;
        u.uIgnition.value = ignition;
      }

      return { lightningValue: lightning.value, triggerThunder: lightning.triggerThunder };
    },
  };
}
