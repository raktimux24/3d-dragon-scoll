uniform sampler2D uFlameAtlas;
uniform float uIgnition;
uniform float uMode; // 0 = normal-blended dense turbulent body, 1 = additive blazing core/wisps

varying float vAge;
varying float vLayer;
varying float vHeat;
varying float vRot;
varying float vTile;

void main() {
  vec2 uv = gl_PointCoord - 0.5;

  // Rotate sprite UV around tile center & sample crisp photographic VFX flame curl from 2x2 Nano Banana atlas
  float s = sin(vRot);
  float c = cos(vRot);
  vec2 ruv = mat2(c, -s, s, c) * (uv * 0.94) + 0.5;
  if (ruv.x < 0.02 || ruv.x > 0.98 || ruv.y < 0.02 || ruv.y > 0.98) discard;

  float tx = mod(vTile, 2.0);
  float ty = floor(vTile * 0.5);
  vec2 atlasUv = (ruv + vec2(tx, ty)) * 0.5;

  vec3 tex = texture2D(uFlameAtlas, atlasUv).rgb;
  // Soft radial edge safety so rotated tile corners stay 100% invisible
  float radialEdge = smoothstep(0.50, 0.34, length(uv));
  float lum = max(tex.r, max(tex.g, tex.b)) * radialEdge;
  if (lum < 0.025) discard;

  // Preserve full photorealistic turbulent fire-curl texture & boost volcanic saturation by age/temperature
  float alphaKey = smoothstep(0.025, 0.32, lum);
  float fadeIn = smoothstep(0.0, 0.06, vAge);
  float fadeOut = 1.0 - smoothstep(0.52, 1.0, vAge);
  float roar = smoothstep(0.06, 0.85, uIgnition);

  // Keep fire sprite crisp & high-contrast (dark crimson curls -> vivid blazing orange -> white-gold core)
  vec3 coolTint = vec3(1.05, 0.24, 0.03);
  vec3 midTint  = vec3(1.18, 0.62, 0.16);
  vec3 hotTint  = vec3(1.30, 1.05, 0.58);

  vec3 tint = mix(coolTint, midTint, smoothstep(0.15, 0.62, vHeat));
  tint = mix(tint, hotTint, smoothstep(0.65, 1.05, vHeat) * exp(-vAge * 2.6));

  vec3 col = pow(max(tex, vec3(0.0)), vec3(1.18)) * tint;

  // Layer 2: Subtle glowing dorsal flame aura licking up behind dragon's back ridges
  if (vLayer > 1.5) {
    float dAlpha = alphaKey * fadeIn * (1.0 - smoothstep(0.42, 1.0, vAge)) * mix(0.22, 0.46, roar);
    gl_FragColor = vec4(col * 1.05, dAlpha);
    return;
  }

  if (uMode < 0.5) {
    // Rich Normal-blended turbulent fire billows preserving razor-sharp photographic flame tendrils
    float alpha = alphaKey * fadeIn * fadeOut * mix(0.18, 0.66, roar);
    gl_FragColor = vec4(col * 1.28, alpha);
  } else {
    // Blazing Additive incandescent core ribbons & flaring foreground licks
    float jawBoost = 1.0 + exp(-vAge * 4.0) * 1.15;
    float alpha = alphaKey * fadeIn * fadeOut * mix(0.14, 0.44, roar);
    gl_FragColor = vec4(col * jawBoost * 1.18, alpha);
  }
}
