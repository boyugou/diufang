/** The finest grain, on a small tile laid over everything for when the camera comes close. */
export const GRAIN_SIDE = 2;
export const GRAIN = /* glsl */ `
layout(location = 0) out vec4 result;
float g(vec2 p) {
  return max(lumps(p, 48., .9, .2, .55, 1).x, lumps(p, 110., .95, .25, .6, 5).x * .9) + .0016 * fbm(p, 60., 3, 9);
}
void main() {
  vec2 p = gl_FragCoord.xy * uRect.z;
  float e = uRect.z; vec3 at;
  for (int i = 0; i < 3; i++) at[i] = g(p + e * vec2(i == 1, i == 2));
  float h = at.x;
  vec2 s = (at.yz - h) / e;
  float tone = .5 + .5 * fbm(p, 24., 4, 20) + .22 * (rnd(ivec2(p / e), cells(1. / e), 30).x - .5);
  result = vec4(clamp(s * .25 + .5, 0., 1.), clamp(tone, 0., 1.), clamp(h * 90., 0., 1.));
}
`;
