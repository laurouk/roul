uniform float uTime;

varying vec3 vNormal;
varying vec3 vViewDir;
varying vec4 vClipPos;
varying float vWave;

float surfaceWave(vec3 p, float t) {
  float primary =
    sin(p.x * 2.5 + t * 0.95) *
    cos(p.y * 2.2 - t * 0.72) *
    sin(p.z * 2.4 + t * 0.63);
  float secondary = sin(p.x * 4.3 - p.y * 3.7 + t * 1.15) * 0.28;
  return (primary + secondary) * 0.085;
}

void main() {
  vec3 n0 = normalize(normal);

  // Build an orthonormal right-handed tangent basis (cross(t, b) == n0).
  vec3 refUp = abs(n0.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 t = normalize(cross(refUp, n0));
  vec3 b = normalize(cross(n0, t));

  float eps = 0.02;
  float h0 = surfaceWave(position, uTime);
  vec3 p0 = position + n0 * h0;

  vec3 pos1 = normalize(position + t * eps) * length(position);
  vec3 pos2 = normalize(position + b * eps) * length(position);
  vec3 n1 = normalize(pos1);
  vec3 n2 = normalize(pos2);
  vec3 p1 = pos1 + n1 * surfaceWave(pos1, uTime);
  vec3 p2 = pos2 + n2 * surfaceWave(pos2, uTime);

  vec3 perturbedNormal = normalize(cross(p1 - p0, p2 - p0));
  if (dot(perturbedNormal, n0) < 0.0) {
    perturbedNormal = -perturbedNormal;
  }

  vWave = h0 / 0.085;

  vec4 mvPosition = modelViewMatrix * vec4(p0, 1.0);
  vNormal = normalize(normalMatrix * perturbedNormal);
  vViewDir = normalize(-mvPosition.xyz);

  gl_Position = projectionMatrix * mvPosition;
  vClipPos = gl_Position;
}
