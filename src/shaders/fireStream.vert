uniform float uTime;
uniform float uIgnition;
uniform float uShellScale;

varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewDir;
varying float vLen;
varying float vTurb;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), u.x),
      mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), u.x), u.y),
    mix(
      mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), u.x),
      mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), u.x), u.y), u.z);
}

void main() {
  vUv = uv;
  // Cylinder built apex at z=0 extending to z=+1; normalize length 0 (jaws) -> 1 (billowing far tip)
  float len = clamp(1.0 - uv.y, 0.0, 1.0);
  vLen = len;

  float roar = smoothstep(0.06, 0.92, uIgnition);
  vec3 pos = position;

  // High-speed turbulent organic writhing along the continuous fire stream
  float flowT = len * 5.2 - uTime * 6.8;
  float n1 = noise3(vec3(pos.xy * 1.45, flowT)) - 0.5;
  float n2 = noise3(vec3(pos.yx * 2.4 + 4.1, flowT * 1.45)) - 0.5;
  float swell = pow(len, 1.15) * (0.35 + roar * 1.05) * uShellScale;

  pos.x += (n1 * 1.15 + n2 * 0.55) * swell;
  pos.y += (n2 * 1.10 - n1 * 0.45) * swell + pow(len, 2.0) * 0.95 * roar;
  pos.xy *= 1.0 + (n1 * 0.42 + n2 * 0.25) * pow(len, 0.85);

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  vTurb = n1 + n2;

  gl_Position = projectionMatrix * mv;
}
