export const HeatHazeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uIgnition: { value: 0 },
    uCenter: { value: [0.32, 0.36] },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uIgnition;
    uniform vec2 uCenter;
    varying vec2 vUv;

    void main() {
      vec2 uv = vUv;

      // Focus shimmering heat-haze distortion dynamically around the projected screen-space fire midpoint
      float d = length((uv - uCenter) * vec2(1.0, 1.35));
      float hazeZone = smoothstep(0.56, 0.06, d) * smoothstep(0.08, 0.9, uIgnition);

      float waveX = sin(uv.y * 46.0 - uTime * 8.5 + sin(uv.x * 16.0)) * 0.0022;
      float waveY = cos(uv.x * 38.0 - uTime * 6.2) * 0.0014;
      vec2 distorted = uv + vec2(waveX, waveY) * hazeZone;

      vec3 col = texture2D(tDiffuse, clamp(distorted, 0.001, 0.999)).rgb;

      // Subtle atmospheric ember warmth lift around the fire region
      col += vec3(0.035, 0.012, 0.003) * hazeZone;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};
