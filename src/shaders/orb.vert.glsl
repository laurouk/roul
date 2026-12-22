uniform float uTime;

varying vec3 vNormal;
varying vec3 vViewDir;
varying vec2 vUv;
varying float vWave;

void main() {
  vUv = uv;

  // Gentle organic surface wave to demonstrate live vertex shader displacement.
  float wave =
    sin(position.x * 2.4 + uTime * 0.9) *
    cos(position.y * 2.1 - uTime * 0.7) *
    sin(position.z * 2.3 + uTime * 0.6);

  vWave = wave;
  vec3 displaced = position + normal * (wave * 0.085);

  vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vViewDir = normalize(-mvPosition.xyz);

  gl_Position = projectionMatrix * mvPosition;
}
