import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Combined Single-Pass Post-FX Shader (Saves 1 full-screen RenderTarget blit every frame!):
 * 1. 5-Tap Radial Speed Motion Blur (keeps G63 crisp while streaking passing forest & road)
 * 2. 35mm Cinema Film Color Grading (cool teal shadows, warm amber highlights, S-curve, vignette & micro-grain)
 */
export function createSpeedPass() {
  return new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uStrength: { value: 0 },
      uTime: { value: 0 },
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
      uniform float uStrength;
      uniform float uTime;
      varying vec2 vUv;

      float grainHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        vec3 col;
        if (uStrength <= 0.001) {
          col = texture2D(tDiffuse, vUv).rgb;
        } else {
          vec2 ray = vUv - vec2(0.5, 0.57);
          float edge = smoothstep(0.12, 0.66, length(ray * vec2(1.0, 0.88)));
          float road = 1.0 - smoothstep(0.32, 0.74, vUv.y);
          vec2 carP = (vUv - vec2(0.5, 0.40)) / vec2(0.24, 0.28);
          float car = 1.0 - smoothstep(0.78, 1.15, length(carP));
          vec2 delta = ray * uStrength * edge * (0.58 + 0.52 * road) * (1.0 - car);

          if (dot(delta, delta) < 0.0000004) {
            col = texture2D(tDiffuse, vUv).rgb;
          } else {
            col = (
              texture2D(tDiffuse, clamp(vUv + delta * 0.35, 0.001, 0.999)).rgb * 0.16 +
              texture2D(tDiffuse, clamp(vUv + delta * 0.12, 0.001, 0.999)).rgb * 0.24 +
              texture2D(tDiffuse, vUv).rgb * 0.28 +
              texture2D(tDiffuse, clamp(vUv - delta * 0.22, 0.001, 0.999)).rgb * 0.20 +
              texture2D(tDiffuse, clamp(vUv - delta * 0.48, 0.001, 0.999)).rgb * 0.12
            );
          }
        }

        // Combined 35mm Cinema Film Color Grade
        vec3 c = max(col, vec3(0.0));
        const vec3 luma = vec3(0.2126, 0.7152, 0.0722);
        float y = dot(c, luma);

        float shadows = 1.0 - smoothstep(0.01, 0.36, y);
        float highlights = smoothstep(0.35, 1.45, y);
        c *= mix(vec3(1.0), vec3(0.84, 0.95, 1.12), shadows * 0.82);
        c *= mix(vec3(1.0), vec3(1.10, 1.02, 0.90), highlights * 0.82);

        float cy = dot(c, luma);
        c = c * mix(0.87, 1.13, smoothstep(0.02, 0.68, cy)) + vec3(0.004, 0.005, 0.008) * shadows;

        float maxC = max(c.r, max(c.g, c.b));
        float minC = min(c.r, min(c.g, c.b));
        float vib = 1.0 + (1.0 - (maxC - minC) / max(maxC, 0.001)) * 0.16;
        c = max(vec3(0.0), mix(vec3(dot(c, luma)), c, vib));

        vec2 q = vUv * 2.0 - 1.0;
        q.x *= 0.92;
        c *= 1.0 - 0.22 * smoothstep(0.38, 1.52, dot(q, q));

        float g = grainHash(floor(gl_FragCoord.xy) + fract(uTime * 24.0) * 100.0) - 0.5;
        c += g * 0.012 * (0.65 + 0.35 * shadows);

        gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
      }
    `,
  });
}
