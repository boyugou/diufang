/**
 * For still liquid, a mirror so flat that it would show the panorama's pixels: the leaves
 * overhead one by one, dark against the sky.
 */
export const GLSL_FOLIAGE = /* glsl */ `
#ifdef LIGHT
  #define LAYERS 3
#else
  #define LAYERS 5
#endif
vec3 overhead(vec3 dir, vec2 from, vec3 sky){
  vec2 p = from + dir.xz/max(dir.y, .12)*19.;
  float thick = smoothstep(.3, .56, fbm(vec3(p*.13, 2.))), cover = 0., lit = 0.;
  for(int l=0; l<LAYERS; l++){
    float k = float(l), c = cos(k*1.3), z = sin(k*1.3);
    vec2 q = mat2(c, z, -z, c)*p*(.78+.13*k) + k*17., i = floor(q), f = fract(q)-.5;
    float t = hash2(i+3.7)*6.28;
    vec2 e = mat2(cos(t), -sin(t), sin(t), cos(t))*(f-.22*(hash22(i)-.5));
    float blade = abs(e.y) - .27*(1.-pow(abs(e.x)/.52, 1.7));
    float leaf = (1.-smoothstep(-.05, .08, blade))*step(hash2(i+k*7.), .2+.8*thick);
    lit = mix(lit, hash2(i+9.1), leaf); cover = max(cover, leaf);
  }
  return mix(sky, mix(vec3(.018,.03,.008), vec3(.12,.17,.035), lit*lit), cover);
}
`;
