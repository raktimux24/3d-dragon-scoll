uniform float uTime;
uniform float uIgnition;
uniform float uWaterLevel;

varying vec3 vWorldPos;
varying vec3 vMacroNormal;
varying float vWaveHeight;
varying float vCrest;

// Compact directional Gerstner wave helper: returns vec3 displacement and accumulates tangent/binormal
void addGerstner(
  vec2 xz,
  vec2 dir,
  float steepness,
  float wavelength,
  float speed,
  inout vec3 offset,
  inout vec3 tangent,
  inout vec3 binormal,
  inout float crestAcc
) {
  vec2 d = normalize(dir);
  float k = 6.2831853 / wavelength;
  float c = speed;
  float f = k * (dot(d, xz) - c * uTime);
  float a = steepness / k;

  float sf = sin(f);
  float cf = cos(f);

  offset.x += d.x * (a * cf);
  offset.y += a * sf;
  offset.z += d.y * (a * cf);

  tangent += vec3(
    -d.x * d.x * (steepness * sf),
    d.x * (steepness * cf),
    -d.x * d.y * (steepness * sf)
  );
  binormal += vec3(
    -d.x * d.y * (steepness * sf),
    d.y * (steepness * cf),
    -d.y * d.y * (steepness * sf)
  );

  crestAcc += max(0.0, sf) * steepness;
}

void main() {
  vec4 baseWorld = modelMatrix * vec4(position, 1.0);
  vec2 xz = baseWorld.xz;

  // Dampen swells both inside the island core AND approaching the mountain foothills so waves never heave into slopes
  float distCenter = length(xz - vec2(1.4, 0.5));
  float hillFade = 1.0 - smoothstep(14.5, 30.0, length(xz - vec2(0.5, -2.0)));
  float rearValleyFade = smoothstep(-26.0, -7.5, xz.y);
  float swellMask = mix(0.38, 1.0, smoothstep(2.2, 6.8, distCenter)) * hillFade * mix(0.18, 1.0, rearValleyFade);

  // Slightly energize storm agitation as the dragon builds its roar
  float stormBoost = 1.0 + 0.22 * smoothstep(0.05, 0.95, uIgnition);

  vec3 offset = vec3(0.0);
  vec3 tangent = vec3(1.0, 0.0, 0.0);
  vec3 binormal = vec3(0.0, 0.0, 1.0);
  float crestAcc = 0.0;

  // 5 layered dark volcanic storm swells traveling diagonally past the rock island
  addGerstner(xz, vec2(0.84, 0.54),  0.14 * swellMask * stormBoost, 11.5, 1.55, offset, tangent, binormal, crestAcc);
  addGerstner(xz, vec2(-0.58, 0.81), 0.12 * swellMask * stormBoost,  7.4, 1.85, offset, tangent, binormal, crestAcc);
  addGerstner(xz, vec2(0.32, -0.95), 0.09 * swellMask * stormBoost,  4.8, 2.05, offset, tangent, binormal, crestAcc);
  addGerstner(xz, vec2(0.96, -0.28), 0.07 * swellMask * stormBoost,  3.1, 2.35, offset, tangent, binormal, crestAcc);
  addGerstner(xz, vec2(-0.91, -0.42),0.05 * swellMask * stormBoost,  2.05, 2.65, offset, tangent, binormal, crestAcc);

  vec3 worldPos = vec3(baseWorld.x + offset.x, uWaterLevel + offset.y, baseWorld.z + offset.z);
  vec3 macroNormal = normalize(cross(binormal, tangent));

  vWorldPos = worldPos;
  vMacroNormal = macroNormal;
  vWaveHeight = offset.y;
  vCrest = clamp(crestAcc * 1.4, 0.0, 1.0);

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
