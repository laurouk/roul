uniform sampler2D uBgTexture;
uniform vec2 uResolution;
uniform vec2 uImageResolution;

varying vec2 vUv;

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
  vec2 bgUv = coverUv(vUv, uResolution, uImageResolution);
  vec3 color = texture2D(uBgTexture, bgUv).rgb;
  gl_FragColor = vec4(color, 1.0);
}
