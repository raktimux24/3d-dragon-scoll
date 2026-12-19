uniform sampler2D uSkyTex;
uniform float uHasSkyTex;
uniform float uTime;
uniform float uIgnition;
uniform float uLightning;
uniform vec3 uLightningDir;
uniform float uWaterLevel;
uniform vec3 uMoonDir;
uniform vec3 uMoonColor;
uniform vec3 uRimDir;
uniform vec3 uRimColor;
uniform vec3 uLavaLightPos;
uniform float uLavaLightIntensity;
uniform vec3 uMouthPos;
uniform vec3 uFireDir;
uniform vec3 uFirePos;
uniform vec3 uFireTailPos;
uniform vec3 uFogColor;
uniform float uFogDensity;

varying vec3 vWorldPos;
varying vec3 vMacroNormal;
varying float vWaveHeight;
varying float vCrest;

// Hash & smooth value noise for crisp capillary water ripples & foam lace
float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.08 + vec2(2.7, -1.9);
    a *= 0.48;
  }
  return v;
}

// Smooth min for organic volcanic rock island coastline SDF
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// Normalized ellipse distance approximation matching the 6 rockSpec boulders piercing WATER_LEVEL
float rockEllipse(vec2 p, vec2 c, vec2 r) {
  vec2 d = (p - c) / r;
  return (length(d) - 1.0) * min(r.x, r.y);
}

float evalIslandSDF(vec2 xz) {
  // Exact waterline rock footprints at y = -4.10; tight concave union prevents milky pooling in the lower-right cove
  float d = rockEllipse(xz, vec2(1.18, 0.62), vec2(3.26, 3.06));
  d = smin(d, rockEllipse(xz, vec2(0.05, 1.55), vec2(1.72, 1.52)), 0.42);
  d = smin(d, rockEllipse(xz, vec2(1.65, 1.15), vec2(1.90, 1.70)), 0.42);
  d = smin(d, rockEllipse(xz, vec2(2.05, -0.58), vec2(2.44, 2.04)), 0.44);
  d = smin(d, rockEllipse(xz, vec2(0.65, 2.65), vec2(1.68, 1.35)), 0.38);
  d = smin(d, rockEllipse(xz, vec2(4.55, -1.65), vec2(2.02, 1.62)), 0.36);
  // Subtle jagged rock-edge perturbation so shoreline foam clings irregularly
  float edgeNoise = (vnoise(xz * 1.45) - 0.5) * 0.46;
  return d + edgeNoise;
}

// Layered animated micro-wave height for natural oily storm-swell specular breakup
float rippleHeight(vec2 p, float t, float islandDist) {
  float h = 0.0;
  h += vnoise(p * 0.92 + vec2(t * 0.52, -t * 0.30)) * 0.54;
  h += vnoise(p * 2.05 + vec2(-t * 0.78, t * 0.56)) * 0.28;
  h += vnoise(p * 4.30 + vec2(t * 1.12, t * 0.76)) * 0.12;
  h += vnoise(p * 8.60 + vec2(-t * 1.45, -t * 0.92)) * 0.04;

  // Expanding concentric surge ripples washing outward from the volcanic lava rock
  float shoreRippleMask = exp(-max(0.0, islandDist) * 0.28) * smoothstep(-0.35, 0.08, islandDist);
  h += sin(islandDist * 7.2 - t * 2.9) * 0.18 * shoreRippleMask;
  return h;
}

// Mirror storm sky texture using the exact same projection as sky.frag
vec3 sampleStormSky(vec3 dir, float roar) {
  vec3 d = normalize(vec3(dir.x, max(dir.y, 0.015), dir.z));
  float az = atan(d.x, -d.z);
  float uRaw = az / 3.14159265;
  float uMirror = abs(fract((uRaw * 0.68 + 0.5) * 0.5) * 2.0 - 1.0);
  float v = clamp((d.y + 0.24) / 0.86, 0.04, 0.96);

  vec3 col;
  if (uHasSkyTex > 0.5) {
    col = texture2D(uSkyTex, vec2(uMirror, v)).rgb;
    col = pow(max(col, vec3(0.0)), vec3(1.15)) * 0.85;
  } else {
    col = mix(vec3(0.14, 0.08, 0.06), vec3(0.05, 0.08, 0.12), smoothstep(0.0, 0.55, d.y));
  }

  // Keep distant bay reflections cool slate so water never looks like brown mud cutting into gray mountain slopes
  vec3 fireCloudDir = normalize(vec3(-0.62, 0.06, -0.78));
  float cloudFire = pow(max(0.0, dot(d, fireCloudDir)), 2.8) * smoothstep(0.46, 0.0, d.y);
  col += vec3(0.55, 0.16, 0.025) * cloudFire * (0.04 + 0.58 * roar);
  return col;
}

// GGX-style specular highlight helper for crisp liquid glints on dark waves
float specLobe(vec3 N, vec3 V, vec3 L, float shininess) {
  vec3 H = normalize(L + V);
  return pow(max(dot(N, H), 0.0), shininess);
}

void main() {
  vec2 xz = vWorldPos.xz;
  vec3 toCam = cameraPosition - vWorldPos;
  float viewDist = length(toCam);
  vec3 V = toCam / max(viewDist, 0.0001);

  float roar = smoothstep(0.06, 0.94, uIgnition);
  float islandDist = evalIslandSDF(xz);

  // Finite-difference micro-ripple normal combined with Gerstner macro normal
  // Soften ripple slopes so waves read like dark oily volcanic swells instead of frosty speckles
  float detailAtten = 1.0 - smoothstep(12.0, 52.0, viewDist);
  float eps = 0.11;
  float hC = rippleHeight(xz, uTime, islandDist);
  float hX = rippleHeight(xz + vec2(eps, 0.0), uTime, islandDist);
  float hZ = rippleHeight(xz + vec2(0.0, eps), uTime, islandDist);
  float rippleSlope = (0.21 + 0.06 * roar) * mix(0.24, 1.0, detailAtten);
  vec3 rippleN = normalize(vec3((hC - hX) / eps * rippleSlope, 1.0, (hC - hZ) / eps * rippleSlope));

  vec3 N = normalize(vMacroNormal + vec3(rippleN.x, 0.0, rippleN.z));
  float ndotv = max(dot(N, V), 0.001);

  // True Fresnel reflection ratio (Schlick for dark seawater, softened grazing tint)
  float fresnel = 0.026 + 0.974 * pow(1.0 - ndotv, 4.7);
  vec3 R = reflect(-V, N);
  vec3 skyRefl = sampleStormSky(R, roar);

  // Deep cold basalt ocean body with faint backlit turquoise-slate subsurface crest glow
  vec3 deepWater = vec3(0.005, 0.012, 0.022);
  vec3 shallowSlate = vec3(0.016, 0.038, 0.054);
  float backLit = pow(max(0.0, dot(V, -uMoonDir)), 2.4);
  float crestThin = smoothstep(-0.08, 0.24, vWaveHeight) * (0.45 + 0.55 * vCrest);
  vec3 waterBody = mix(deepWater, shallowSlate, crestThin * (0.48 + 0.52 * backLit));

  // Cool stormy moonlight specular shimmer (boosted sharply when forked lightning flashes overhead)
  float moonBoost = 1.0 + uLightning * 1.65;
  float moonSpecTight = specLobe(N, V, uMoonDir, 76.0);
  float moonSpecWide = specLobe(N, V, uMoonDir, 18.0);
  vec3 moonLight = uMoonColor * (moonSpecTight * 0.95 + moonSpecWide * 0.16) * (0.38 + 0.62 * fresnel) * moonBoost;

  // Electric blue-white lightning reflection streak sweeping across dark waves from the active bolt
  vec3 boltL = normalize(vec3(uLightningDir.x, max(0.28, uLightningDir.y), uLightningDir.z));
  float boltSpec = specLobe(N, V, boltL, 90.0) * 1.9 + specLobe(N, V, boltL, 20.0) * 0.45;
  vec3 boltRefl = vec3(0.62, 0.80, 1.0) * boltSpec * uLightning * (0.45 + 0.55 * fresnel);

  float rimSpec = specLobe(N, V, uRimDir, 42.0) * 0.24 + specLobe(N, V, uRimDir, 12.0) * 0.10;
  vec3 rimLight = uRimColor * rimSpec * (0.32 + 0.68 * fresnel);

  // Ambient base + darkened storm-sky Fresnel reflection
  vec3 col = mix(waterBody, skyRefl * (0.58 + 0.18 * moonSpecWide), clamp(fresnel * 0.82, 0.04, 0.88));
  col += moonLight + boltRefl + rimLight;

  // ---- MOLTEN LAVA ROCK SHORELINE GLOW & CONTACT BOILING FOAM ----
  float shoreBand = smoothstep(4.6, -0.1, islandDist);
  float tightLavaHalo = exp(-max(0.0, islandDist) * 0.82) * smoothstep(-0.45, 0.08, islandDist);
  vec3 toLava = uLavaLightPos - vWorldPos;
  float lavaDist = max(0.8, length(toLava));
  vec3 lavaDir = toLava / lavaDist;
  float lavaAtten = 1.0 / (1.0 + lavaDist * lavaDist * 0.085);
  float lavaSpec = specLobe(N, V, lavaDir, 32.0) * 1.45 + specLobe(N, V, lavaDir, 8.0) * 0.62;
  float lavaDiff = clamp(dot(N, lavaDir), 0.0, 1.0);
  float lavaPulse = 0.86 + 0.14 * sin(uTime * 2.6 + xz.x * 1.4 - xz.y * 1.2);
  float lavaPower = (0.28 + 0.72 * shoreBand) * (0.72 + uLavaLightIntensity * 0.085) * lavaPulse;
  vec3 lavaBounce = mix(vec3(1.0, 0.18, 0.012), vec3(1.0, 0.50, 0.08), clamp(lavaSpec * 0.55, 0.0, 1.0));
  col += lavaBounce * (lavaDiff * 0.42 + lavaSpec * (0.52 + 0.48 * fresnel)) * lavaAtten * lavaPower;

  // Extra localized molten crimson-orange water spill mirroring glowing cracks along the visible front/right rock flanks
  float crackSideMask = smoothstep(6.2, 1.2, length(xz - vec2(1.9, 1.8))) + 0.75 * smoothstep(4.8, 0.8, length(xz - vec2(-0.5, 1.9)));
  float crackRipples = 0.55 + 0.45 * sin(xz.x * 5.2 + uTime * 3.1 + hC * 6.5);
  col += vec3(0.95, 0.22, 0.02) * tightLavaHalo * clamp(crackSideMask, 0.0, 1.3) * crackRipples * (0.58 + 0.42 * roar);

  // Soft volcanic AO right under rock overhang edge
  float contactAO = mix(0.55, 1.0, smoothstep(-0.22, 0.65, islandDist));
  col *= contactAO;

  // Crisp broken frothy surf filaments & swirling lacy whitecaps hugging the basalt coastline
  float foamAtten = 1.0 - smoothstep(14.0, 44.0, viewDist);
  vec2 fWarp = vec2(
    fbm(xz * 1.4 + vec2(uTime * 0.20, -uTime * 0.16)),
    fbm(xz * 1.4 + vec2(-uTime * 0.18, uTime * 0.22) + vec2(5.2, 1.3))
  );
  vec2 wPos = xz + (fWarp - 0.5) * 0.72;
  float laceA = 1.0 - abs(fbm(wPos * 2.85 + vec2(uTime * 0.24, -uTime * 0.19)) * 2.0 - 1.0);
  float laceB = 1.0 - abs(vnoise(wPos * 6.2 - vec2(uTime * 0.48, uTime * 0.34)) * 2.0 - 1.0);
  float filament = pow(clamp(laceA * 0.68 + laceB * 0.52, 0.0, 1.0), 3.4);
  float holeBreak = smoothstep(0.30, 0.64, fbm(xz * 3.1 - vec2(uTime * 0.26, uTime * 0.14)));

  // Animated receding surge rings broken by organic filaments (no soft solid haze!)
  float lapPhase = sin(islandDist * 8.2 - uTime * 2.75 + fWarp.x * 4.6) * 0.5 + 0.5;
  float surgeBand = smoothstep(1.18, 0.06, islandDist) * smoothstep(0.62, 0.88, lapPhase) * smoothstep(0.24, 0.62, filament * 1.25) * holeBreak;

  // Tight lacy ragged collar clinging directly to the wet basalt edge (zero wide milky pool in concave cove)
  float edgeBreak = smoothstep(0.36, 0.76, laceB * 0.76 + fWarp.y * 0.44);
  float tightCollar = smoothstep(0.28, -0.02, islandDist) * smoothstep(0.30, 0.66, laceA * 0.62 + filament * 0.58) * edgeBreak;

  // Delicate broken frothy lace on highest nearby wave crests
  float whiteCap = smoothstep(0.74, 0.98, vCrest) * smoothstep(0.52, 0.82, laceA) * holeBreak * 0.30 * foamAtten;
  float foam = clamp((surgeBand * 0.78 + tightCollar * 0.92) * mix(0.38, 1.0, foamAtten) + whiteCap, 0.0, 0.82);

  // Subtle nocturnal linear colors so outer foam reads as fine moonlit sea-lace (never glaring white-chalk!)
  vec3 coolFoam = vec3(0.14, 0.17, 0.21);
  vec3 hotFoam = vec3(0.95, 0.36, 0.085) * (0.48 + 0.65 * lavaAtten + 0.38 * roar);
  float hotSide = smoothstep(3.8, 0.15, length(xz - vec2(1.1, 1.45))) * smoothstep(1.15, 0.0, islandDist);
  col = mix(col, mix(coolFoam, hotFoam, hotSide * 0.78), foam * 0.66);

  // ---- DYNAMIC ROARING DRAGON FIRE-BREATH REFLECTION TRAIL ----
  // Project water point onto the fire stream segment leaving the dragon's mouth toward lower-left ocean
  vec3 fireNormDir = normalize(uFireDir);
  float beamLen = mix(1.8, 12.2, roar);
  vec3 toWater = vWorldPos - uMouthPos;
  float tProj = clamp(dot(toWater, fireNormDir), 0.0, beamLen);
  vec3 closestBeamPt = uMouthPos + fireNormDir * tProj;
  // Slight organic sway of reflection ribbon matching turbulent flame plume
  float sway = sin(uTime * 11.5 - tProj * 0.95) * 0.25 * (tProj / max(beamLen, 1.0));
  vec3 beamToSurf = closestBeamPt - vWorldPos;
  beamToSurf.x += sway;
  float beamDist = max(1.1, length(beamToSurf));
  vec3 beamDir = beamToSurf / beamDist;

  float flickFire = 0.84 + 0.16 * sin(uTime * 27.0 + xz.x * 1.6) + 0.08 * cos(uTime * 39.0 - xz.y * 2.1);
  float fireStreamAtten = 1.0 / (1.0 + beamDist * beamDist * 0.058);
  float fireSpecTight = specLobe(N, V, beamDir, 110.0);
  float fireSpecMid = specLobe(N, V, beamDir, 22.0);
  float fireDiff = clamp(dot(N, beamDir), 0.0, 1.0);

  // Additional tail & mid-stream PointLight specular glints across lower-left waves
  vec3 toMid = uFirePos - vWorldPos;
  float dMid = max(1.2, length(toMid));
  vec3 midDir = toMid / dMid;
  float midSpec = specLobe(N, V, midDir, 38.0) / (1.0 + dMid * dMid * 0.065);

  vec3 toTail = uFireTailPos - vWorldPos;
  float dTail = max(1.4, length(toTail));
  vec3 tailDir = toTail / dTail;
  float tailSpec = specLobe(N, V, tailDir, 24.0) / (1.0 + dTail * dTail * 0.052);

  // Idle smoldering glow stays subtle (0.08) and ramps violently into blinding golden-orange sea reflections at scroll 100%
  float fireEnergy = (0.05 + roar * 1.55) * flickFire;
  vec3 fireCoreCol = vec3(1.0, 0.72, 0.24);
  vec3 fireEdgeCol = vec3(1.0, 0.24, 0.015);
  vec3 fireTrail =
    fireEdgeCol * (fireDiff * 0.24 + fireSpecMid * 0.92 + tailSpec * 0.85) * fireStreamAtten +
    fireCoreCol * (fireSpecTight * 2.35 + midSpec * 1.05) * fireStreamAtten;

  col += fireTrail * fireEnergy * (0.48 + 0.52 * fresnel);

  // Gentle volcanic heat shimmer warmth directly beneath the roaring stream impact zone
  float warmWash = smoothstep(10.5, 1.8, beamDist) * roar;
  col += vec3(0.18, 0.045, 0.008) * warmWash * (0.6 + 0.4 * hC);

  // Soft cool shadow grounding right along the rear bay where water meets the pale gray mountain foothills
  float bayShade = smoothstep(-5.5, -18.5, xz.y) * smoothstep(18.0, 4.0, abs(xz.x));
  col = mix(col, vec3(0.012, 0.015, 0.024), bayShade * 0.62);

  // Seamless atmospheric horizon dissolution: keep near/mid bay water matching cool mountain fog (uFogColor)
  // and push sky-ray blending well behind the mid-range hills (r = 40..64.5) so brown sky tint never bleeds across hill bases!
  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * viewDist * viewDist);
  vec3 viewRay = normalize(-V);
  float azSky = atan(viewRay.x, -viewRay.z);
  float uMirrorSky = abs(fract((azSky / 3.14159265 * 0.68 + 0.5) * 0.5) * 2.0 - 1.0);
  float vSky = clamp((viewRay.y + 0.24) / 0.86, 0.02, 0.98);
  vec3 skyExact = uHasSkyTex > 0.5
    ? pow(max(texture2D(uSkyTex, vec2(uMirrorSky, vSky)).rgb, vec3(0.0)), vec3(1.12)) * 0.92
    : mix(vec3(0.14, 0.07, 0.04), vec3(0.05, 0.07, 0.10), smoothstep(-0.08, 0.45, viewRay.y));
  vec3 fireSkyDir = normalize(vec3(-0.62, -0.05, -0.78));
  float skyFireSpread = pow(max(0.0, dot(viewRay, fireSkyDir)), 2.2) * smoothstep(0.55, -0.15, viewRay.y);
  skyExact += vec3(0.68, 0.20, 0.03) * skyFireSpread * (0.16 + 0.72 * uIgnition) * 0.92;
  skyExact = mix(vec3(0.035, 0.02, 0.016), skyExact, smoothstep(-0.26, -0.06, viewRay.y));

  float radialEdge = smoothstep(40.0, 64.5, length(xz));
  float midFog = clamp(fogFactor * 0.92, 0.0, 1.0);
  col = mix(col, uFogColor, midFog);
  col = mix(col, skyExact, pow(radialEdge, 1.2));

  gl_FragColor = vec4(col, 1.0);
}
