uniform float uTime;

varying vec3 vNormal;
varying vec3 vViewDir;
varying vec2 vUv;
varying float vWave;

void main() {
  vec3 normal = normalize(vNormal);
  vec3 viewDir = normalize(vViewDir);

  // Smooth Fresnel rim glow for a sleek, minimalist 3D look.
  float ndotv = max(dot(normal, viewDir), 0.0);
  float fresnel = pow(1.0 - ndotv, 2.4);

  vec3 deepColor = vec3(0.08, 0.11, 0.27);
  vec3 indigoColor = vec3(0.32, 0.34, 0.88);
  vec3 cyanRim = vec3(0.38, 0.88, 1.0);
  vec3 violetTint = vec3(0.66, 0.42, 0.96);

  float shimmer = 0.5 + 0.5 * sin(uTime * 0.55 + vWave * 3.0 + vUv.y * 3.14159);
  vec3 rimColor = mix(cyanRim, violetTint, shimmer);

  vec3 core = mix(deepColor, indigoColor, 0.25 + 0.45 * (vWave * 0.5 + 0.5));
  vec3 color = mix(core, rimColor, fresnel * 0.92);

  // Subtle top-left soft highlight to ground the 3D form.
  float softLight = max(dot(normal, normalize(vec3(-0.4, 0.7, 0.6))), 0.0);
  color += indigoColor * pow(softLight, 3.0) * 0.25;

  gl_FragColor = vec4(color, 1.0);
}
