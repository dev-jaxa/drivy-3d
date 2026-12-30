/**
 * Physically-Inspired Snow Subsurface Scattering (SSS) & Ice-Crystal Glint Shader:
 * 1. Cool cyan-blue deep wrap-diffuse scattering in snow shadow terminators (sun/moon).
 * 2. Translucent rim back-scattering when backlit over snowy ridges & spruce boughs.
 * 3. Warm golden headlight & crimson taillight subsurface light bleeding into snowdrifts at night!
 * 4. Subtle view-dependent ice-crystal micro-glints.
 */
export function snowScatter(mask) {
  return /* glsl */ `
    {
      float sssMask = clamp(${mask}, 0.0, 1.0);
      if (sssMask > 0.01) {
        vec3 snowV = normalize(vViewPosition);
        float rimScatter = pow(1.0 - max(dot(normal, snowV), 0.0), 2.2);
        vec3 sssAccum = vec3(0.0);

        // 1. Directional Sun / Moon Subsurface Scattering (cool ice-blue shadow bleed + backlit glow)
        #if NUM_DIR_LIGHTS > 0
          {
            vec3 snowL = normalize(directionalLights[0].direction);
            float ndl = dot(normal, snowL);
            // Deep wrap-diffuse simulates light penetrating snow grains past the terminator
            float wrap = clamp((ndl + 0.65) / 1.65, 0.0, 1.0);
            float diffuseTerm = max(ndl, 0.0);
            float deepBleed = max(wrap - diffuseTerm, 0.0);

            // View-aligned translucent back-scatter through thin snow crests & spruce tips
            vec3 backDir = normalize(snowL + normal * 0.45);
            float trans = pow(clamp(dot(snowV, -backDir), 0.0, 1.0), 3.2);

            // Red absorbs faster in snow, leaving cool ice-blue subsurface tint in shadows
            vec3 deepIceTint = vec3(0.46, 0.76, 1.0);
            vec3 crestTint = vec3(0.78, 0.91, 1.0);
            sssAccum += directionalLights[0].color * (
              deepIceTint * deepBleed * 0.58 +
              crestTint * trans * (0.28 + 0.42 * rimScatter)
            );

            // Subtle view-dependent ice-crystal micro-sparkle
            vec3 halfVec = normalize(snowL + snowV);
            float specAlign = pow(max(dot(normal, halfVec), 0.0), 28.0);
            float glintHash = fract(sin(dot(floor(gl_FragCoord.xy * 0.5), vec2(12.9898, 78.233))) * 43758.5453);
            float sparkle = step(0.965, glintHash) * specAlign * 0.75;
            sssAccum += directionalLights[0].color * sparkle;
          }
        #endif

        // 2. Headlight SpotLight Subsurface Scattering in Snowdrifts ahead of the Ferrari
        #if NUM_SPOT_LIGHTS > 0
          {
            vec3 spotVec = spotLights[0].position - (-vViewPosition);
            float spotDist = length(spotVec);
            vec3 spotDir = spotVec / max(spotDist, 0.001);
            float spotAtten = 1.0 / (1.0 + spotDist * spotDist * 0.012);
            float coneDot = dot(spotDir, spotLights[0].direction);
            float coneMask = smoothstep(spotLights[0].coneCos, spotLights[0].penumbraCos, coneDot);
            float spotWrap = clamp((dot(normal, spotDir) + 0.7) / 1.7, 0.0, 1.0);
            sssAccum += vec3(1.0, 0.88, 0.68) * spotWrap * coneMask * spotAtten * 0.85;
          }
        #endif

        // 3. Crimson Taillight PointLight Subsurface Bleed into snow behind the car
        #if NUM_POINT_LIGHTS > 0
          {
            vec3 ptVec = pointLights[0].position - (-vViewPosition);
            float ptDist = length(ptVec);
            vec3 ptDir = ptVec / max(ptDist, 0.001);
            float ptAtten = 1.0 / (1.0 + ptDist * ptDist * 0.08);
            float ptWrap = clamp((dot(normal, ptDir) + 0.75) / 1.75, 0.0, 1.0);
            sssAccum += pointLights[0].color * vec3(1.0, 0.45, 0.55) * ptWrap * ptAtten * 0.45;
          }
        #endif

        outgoingLight += sssAccum * sssMask;
      }
    }
  `;
}
