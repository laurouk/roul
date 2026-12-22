uniform float uTime;
uniform sampler2D uBgTexture;
uniform vec2 uResolution;
uniform vec2 uImageResolution;

varying vec3 vNormal;
varying vec3 vViewDir;
varying vec4 vClipPos;
varying float vWave;

vec2 coverUv(vec2 uv, vec2 screenRes, vec2 imageRes) {
  float screenAspect = screenRes.x / max(screenRes.y, 1.0);
  float imageAspect = imageRes.x / max(imageRes.y, 1.0);
  vec2 scale = vec2(1.0);

  if (screenAspect > imageAspect) {
    scale.y = imageAspect / screenAspect;
  } else {
    scale.x = screenAspect / imageAspect;
  }

  return (uv - 0.5) * scale + 0.5;
}

void main() {
  vec3 normal = normalize(vNormal);
  vec3 viewDir = normalize(vViewDir);

  // Exact screen-space UV matching the fullscreen background regardless of DPR.
  vec2 screenUv = (vClipPos.xy / vClipPos.w) * 0.5 + 0.5;

  // Spherical lens refraction combined with gentle animated ripple distortion.
  vec3 refractDir = refract(-viewDir, normal, 1.0 / 1.38);
  vec2 ripple = vec2(
    sin(normal.y * 8.0 + uTime * 1.4) + cos(vWave * 4.2 + uTime * 0.9),
    cos(normal.x * 8.0 - uTime * 1.1) + sin(vWave * 3.8 - uTime * 0.8)
  ) * 0.008;

  vec2 distortOffset = normal.xy * 0.16 + refractDir.xy * 0.09 + ripple;

  // Subtle chromatic dispersion across R/G/B channels for a crisp glass look.
  vec2 uvR = coverUv(screenUv + distortOffset * 0.94, uResolution, uImageResolution);
  vec2 uvG = coverUv(screenUv + distortOffset * 1.00, uResolution, uImageResolution);
  vec2 uvB = coverUv(screenUv + distortOffset * 1.06, uResolution, uImageResolution);

  vec3 refracted = vec3(
    texture2D(uBgTexture, uvR).r,
    texture2D(uBgTexture, uvG).g,
    texture2D(uBgTexture, uvB).b
  );

  // Gentle moonlight tint and edge brightening so the sphere reads clearly over dark sky.
  float ndotv = max(dot(normal, viewDir), 0.0);
  float fresnel = pow(1.0 - ndotv, 2.7);
  float shimmer = 0.5 + 0.5 * sin(uTime * 0.65 + vWave * 2.5);
  vec3 rimColor = mix(vec3(0.56, 0.86, 1.0), vec3(0.76, 0.58, 1.0), shimmer);

  vec3 glassColor = refracted * 1.14 + vec3(0.03, 0.04, 0.09);
  glassColor = mix(glassColor, rimColor, fresnel * 0.72);

  // Crisp glossy top-left specular highlight.
  vec3 lightDir = normalize(vec3(-0.45, 0.72, 0.62));
  vec3 halfVec = normalize(lightDir + viewDir);
  float spec = pow(max(dot(normal, halfVec), 0.0), 42.0);
  glassColor += vec3(0.88, 0.95, 1.0) * spec * 0.55;

  // Subtle inner caustics near the center wave crests.
  float caustic = pow(max(0.0, vWave), 2.0) * 0.09 * (1.0 - fresnel * 0.5);
  glassColor += vec3(0.55, 0.78, 1.0) * caustic;

  gl_FragColor = vec4(glassColor, 1.0);
}
