import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iy, seed) {
  let h = ix * 374761393 + iy * 668265263 + seed * 1442695041;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function valueNoiseTile(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((iy % period) + period) % period;
  const y1 = (y0 + 1) % period;
  return (
    (hash2(x0, y0, seed) * (1 - sx) + hash2(x1, y0, seed) * sx) * (1 - sy) +
    (hash2(x0, y1, seed) * (1 - sx) + hash2(x1, y1, seed) * sx) * sy
  );
}

function fbmTile(u, v, basePeriod, octaves, seed) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoiseTile(u, v, period, seed + i * 19) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

function makeCanvasTexture(canvas, srgb = false, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a crisp tangent-space RGB Normal Map from a grayscale height buffer using a 3x3 Sobel kernel.
 */
function buildSobelNormalMap(heightBuf, size, strength, outImageData) {
  const out = outImageData.data;
  const sample = (x, y) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightBuf[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t  = sample(x,     y - 1);
      const tr = sample(x + 1, y - 1);
      const l  = sample(x - 1, y);
      const r  = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b  = sample(x,     y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
}

/**
 * Loads a Nano Banana PBR JPEG and generates pixel-aligned Albedo, Sobel Normal Map,
 * Roughness Map, and hue-isolated Molten Emissive Map directly onto the live CanvasTextures.
 */
function upgradeFromImage(url, canvases, textures, mode) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => {
    const size = canvases.albedoC.width;
    const aCtx = canvases.albedoC.getContext('2d');
    const nCtx = canvases.normalC.getContext('2d');
    const eCtx = canvases.emC.getContext('2d');
    const rCtx = canvases.roughC ? canvases.roughC.getContext('2d') : null;

    aCtx.drawImage(img, 0, 0, size, size);
    const srcData = aCtx.getImageData(0, 0, size, size);
    const sd = srcData.data;

    const heightBuf = new Float32Array(size * size);
    const emImg = eCtx.createImageData(size, size);
    const roughImg = rCtx ? rCtx.createImageData(size, size) : null;

    for (let p = 0; p < size * size; p++) {
      const i = p * 4;
      const r = sd[i];
      const g = sd[i + 1];
      const b = sd[i + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const warmth = Math.max(0, r - b * 1.18);
      const redDom = Math.max(0, r - g * 0.72);

      let glow = 0;
      let hVal = lum;
      let rough = 185;

      if (mode === 'scales') {
        glow = Math.min(1, Math.pow(Math.max(0, (warmth - 22) / 135), 1.35) * 1.75);
        hVal = Math.max(0, Math.min(1, lum * 1.85 * (1.0 - glow * 0.85)));
        rough = Math.min(255, Math.max(70, 215 - lum * 135 + glow * 80));
        // Enhance volcanic charcoal scale edge crispness so cool moonlight sculpts every ridge
        if (glow < 0.16) {
          sd[i] = Math.min(255, r * 1.48 + 12);
          sd[i + 1] = Math.min(255, g * 1.42 + 11);
          sd[i + 2] = Math.min(255, b * 1.50 + 13);
        }
        emImg.data[i] = Math.min(255, glow * 255 * 1.35);
        emImg.data[i + 1] = Math.min(255, Math.pow(glow, 1.4) * 145);
        emImg.data[i + 2] = Math.min(255, Math.pow(glow, 2.4) * 24);
        emImg.data[i + 3] = 255;
      } else if (mode === 'rock') {
        const lavaScore = Math.max(0, (warmth + redDom * 0.45 - 48) / 175);
        glow = Math.min(1, Math.pow(lavaScore, 1.45) * 1.35);
        hVal = Math.max(0, Math.min(1, lum * 1.65 * (1.0 - glow * 0.96)));
        rough = Math.min(255, Math.max(92, 238 - lum * 105 + glow * 75));
        // Keep dark obsidian stone moody and matte-charcoal; suppress raw orange in albedo so shader masks lava selectively!
        if (glow > 0.12) {
          sd[i] = Math.round(r * 0.35 + 14);
          sd[i + 1] = Math.round(g * 0.28 + 12);
          sd[i + 2] = Math.round(b * 0.35 + 14);
        } else {
          sd[i] = Math.min(255, r * 1.24 + 8);
          sd[i + 1] = Math.min(255, g * 1.22 + 8);
          sd[i + 2] = Math.min(255, b * 1.28 + 9);
        }
        emImg.data[i] = Math.min(255, glow * 255 * 1.32);
        emImg.data[i + 1] = Math.min(255, Math.pow(glow, 1.55) * 155);
        emImg.data[i + 2] = Math.min(255, Math.pow(glow, 3.0) * 35);
        emImg.data[i + 3] = 255;
      } else {
        // Wing membrane: preserve fibrous leather & amplify branching organic veins
        const veinScore = Math.max(0, (warmth - 16) / 145);
        glow = Math.min(1, Math.pow(veinScore, 1.22) * 1.48 + lum * 0.24);
        hVal = Math.max(0, Math.min(1, lum * 1.45 + glow * 0.35));
        emImg.data[i] = Math.min(255, glow * 255 * 1.28);
        emImg.data[i + 1] = Math.min(255, Math.pow(glow, 1.48) * 145);
        emImg.data[i + 2] = Math.min(255, Math.pow(glow, 2.5) * 30);
        emImg.data[i + 3] = 255;
      }

      heightBuf[p] = hVal;
      if (roughImg) {
        roughImg.data[i] = roughImg.data[i + 1] = roughImg.data[i + 2] = rough;
        roughImg.data[i + 3] = 255;
      }
    }

    const normalImg = nCtx.createImageData(size, size);
    const nStrength = mode === 'scales' ? 4.2 : mode === 'rock' ? 3.8 : 2.6;
    buildSobelNormalMap(heightBuf, size, nStrength, normalImg);

    aCtx.putImageData(srcData, 0, 0);
    nCtx.putImageData(normalImg, 0, 0);
    eCtx.putImageData(emImg, 0, 0);
    if (rCtx && roughImg) rCtx.putImageData(roughImg, 0, 0);

    textures.map.needsUpdate = true;
    textures.normalMap.needsUpdate = true;
    textures.emissiveMap.needsUpdate = true;
    if (textures.roughnessMap) textures.roughnessMap.needsUpdate = true;
  };
  img.src = url;
}

/**
 * Overlapping obsidian dragon scale Albedo, Sobel Normal, Roughness, and Molten Seam Emissive maps.
 */
export function createDragonScaleTextures(size = 512) {
  const albedoC = document.createElement('canvas');
  const normalC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  const emC = document.createElement('canvas');
  albedoC.width = normalC.width = roughC.width = emC.width = size;
  albedoC.height = normalC.height = roughC.height = emC.height = size;

  const aCtx = albedoC.getContext('2d');
  const nCtx = normalC.getContext('2d');
  const rCtx = roughC.getContext('2d');
  const eCtx = emC.getContext('2d');

  aCtx.fillStyle = '#181517';
  aCtx.fillRect(0, 0, size, size);
  nCtx.fillStyle = '#8080ff';
  nCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#b4b4b4';
  rCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(4207);
  const cols = 12;
  const rows = 14;
  const cw = size / cols;
  const ch = size / rows;
  for (let r = -1; r <= rows + 1; r++) {
    const stagger = (r & 1) * cw * 0.5;
    for (let c = -1; c <= cols + 1; c++) {
      const cx = c * cw + stagger;
      const cy = r * ch;
      const w = cw * 0.56;
      const h = ch * 0.72;
      const shade = 34 + Math.floor(rand() * 24);
      aCtx.fillStyle = `rgb(${shade + 4}, ${shade + 2}, ${shade + 5})`;
      aCtx.beginPath();
      aCtx.moveTo(cx, cy - h * 0.5);
      aCtx.lineTo(cx + w * 0.85, cy);
      aCtx.lineTo(cx, cy + h * 0.65);
      aCtx.lineTo(cx - w * 0.85, cy);
      aCtx.closePath();
      aCtx.fill();
    }
  }

  const textures = {
    map: makeCanvasTexture(albedoC, true, 4, 4),
    normalMap: makeCanvasTexture(normalC, false, 4, 4),
    roughnessMap: makeCanvasTexture(roughC, false, 4, 4),
    emissiveMap: makeCanvasTexture(emC, true, 4, 4),
  };

  upgradeFromImage(
    './textures/dragon-scales.jpg',
    { albedoC, normalC, roughC, emC },
    textures,
    'scales'
  );

  return textures;
}

/**
 * Stretched leathery bat-wing membrane Albedo, Sobel Normal, and Backlit Vein Emissive maps.
 */
export function createWingMembraneTextures(size = 512) {
  const albedoC = document.createElement('canvas');
  const normalC = document.createElement('canvas');
  const emC = document.createElement('canvas');
  albedoC.width = normalC.width = emC.width = size;
  albedoC.height = normalC.height = emC.height = size;

  const aCtx = albedoC.getContext('2d');
  const nCtx = normalC.getContext('2d');
  const eCtx = emC.getContext('2d');

  aCtx.fillStyle = '#321e18';
  aCtx.fillRect(0, 0, size, size);
  nCtx.fillStyle = '#8080ff';
  nCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#401205';
  eCtx.fillRect(0, 0, size, size);

  const textures = {
    map: makeCanvasTexture(albedoC, true, 1, 1),
    normalMap: makeCanvasTexture(normalC, false, 1, 1),
    emissiveMap: makeCanvasTexture(emC, true, 1, 1),
  };

  upgradeFromImage(
    './textures/wing-membrane.jpg',
    { albedoC, normalC, emC, roughC: null },
    textures,
    'wing'
  );

  return textures;
}

/**
 * Craggy basalt/obsidian cliff Albedo, Sobel Normal, Roughness, and Molten Crevice Emissive maps.
 */
export function createVolcanicRockTextures(size = 512) {
  const albedoC = document.createElement('canvas');
  const normalC = document.createElement('canvas');
  const roughC = document.createElement('canvas');
  const emC = document.createElement('canvas');
  albedoC.width = normalC.width = roughC.width = emC.width = size;
  albedoC.height = normalC.height = roughC.height = emC.height = size;

  const aCtx = albedoC.getContext('2d');
  const nCtx = normalC.getContext('2d');
  const rCtx = roughC.getContext('2d');
  const eCtx = emC.getContext('2d');

  const aImg = aCtx.createImageData(size, size);
  const hBuf = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbmTile(x / size, y / size, 6, 4, 701);
      const idx = (y * size + x) * 4;
      const v = Math.round(28 + n * 42);
      aImg.data[idx] = v;
      aImg.data[idx + 1] = v;
      aImg.data[idx + 2] = v + 3;
      aImg.data[idx + 3] = 255;
      hBuf[y * size + x] = n;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  const nImg = nCtx.createImageData(size, size);
  buildSobelNormalMap(hBuf, size, 3.0, nImg);
  nCtx.putImageData(nImg, 0, 0);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  const textures = {
    map: makeCanvasTexture(albedoC, true, 2, 2),
    normalMap: makeCanvasTexture(normalC, false, 2, 2),
    roughnessMap: makeCanvasTexture(roughC, false, 2, 2),
    emissiveMap: makeCanvasTexture(emC, true, 2, 2),
  };

  upgradeFromImage(
    './textures/obsidian-rock.jpg',
    { albedoC, normalC, roughC, emC },
    textures,
    'rock'
  );

  return textures;
}
