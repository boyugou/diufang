import * as THREE from 'three';
import { GLSL_NOISE, Rand, type Kit, type Part } from './kit';
import { EAVES } from './wet';

const VERTEX = /* glsl */ `
attribute vec4 aWhat;                    // 0 from the roof, 1 thrown up where one struck, 2 rain; which hollow; which of several
attribute vec4 aSeed;
uniform float uTime;
varying vec2 vP;                         // on the quad, in units: across, and up from the lower end
varying vec4 vForm;                      // what it is, half its width, its length, its strength
varying float vHeight, vSeed;
${GLSL_NOISE}
${EAVES}

void main() {
  float what = aWhat.x, i = aWhat.y, k = aWhat.z, show = 1.;
  vec3 foot, along = vec3(0., 1., 0.);
  vec2 size;
  vSeed = aSeed.x;
  if (what < .5) {
    vec2 b = beat(i); float t = uTime/b.x + b.y, n = floor(t);
    float left = (k + late(i, n + k) - (t - n))*b.x;           // seconds until it strikes
    float r = mix(.036, .056, hash2(vec2(i*1.7, mod(n + k, 977.)))), long_ = mix(.55, 1.9, hash2(vec2(mod(n + k, 977.), i*2.3)));
    vSeed = fract(r*317.);
    foot = vec3(spout(i), 17.*left - 2.*left*left, -aside(i));
    size = vec2(r, long_);
    show = step(foot.y, 9.)*step(-long_, foot.y);
  } else if (what < 1.5) {
    float since = struck(i, uTime), n = floor(uTime/beat(i).x + beat(i).y - since/beat(i).x + .5);
    vec2 h = hash22(vec2(i*3.1 + k*7.7, mod(n, 977.)));
    float a = (k + h.x)*.8976 + n*2.4, up = k < .5 ? 5.4 : mix(2.6, 4.6, h.y), out_ = k < .5 ? .12 : mix(.7, 1.7, aSeed.y);
    float y = up*since - 11.*since*since;
    foot = vec3(spout(i) + cos(a)*out_*since, y, -aside(i) + .8*sin(a)*out_*since);
    along = normalize(vec3(cos(a)*out_, up - 22.*since, .8*sin(a)*out_));
    size.x = mix(.011, .023, aSeed.z);
    size.y = size.x*mix(2.2, 3.4, aSeed.w);
    show = step(0., y);
  } else {
    float pace = mix(19., 26., aSeed.w), y = 10.*fract(aSeed.y - uTime*pace*.1), beyond = .9 + 25.*aSeed.z*aSeed.z;
    along = normalize(vec3(-.115, 1., 0.));
    foot = vec3(mix(-24., 36., aSeed.x) - .115*y, y, -beyond);
    size = vec2(mix(.010, .017, aSeed.w), mix(.8, 1.3, aSeed.w));
    show = mix(1., .45, aSeed.z)*smoothstep(10., 8., y);
  }
  vForm = vec4(what, size, show);
  vec4 world = modelMatrix*vec4(foot, 1.);
  vec3 side = normalize(cross(along, cameraPosition - world.xyz));
  vP = vec2(position.x*(size.x*1.25 + .02), position.y*size.y);
  world.xyz += side*vP.x + along*vP.y;
  vHeight = world.y;
  gl_Position = show > 0. ? projectionMatrix*viewMatrix*world : vec4(2., 2., 2., 1.);
}
`;

const FRAGMENT = /* glsl */ `
varying vec2 vP;
varying vec4 vForm;
varying float vHeight, vSeed;
uniform vec3 uSky, uDark;
void main() {
  if (vHeight < 0.) discard;
  float what = vForm.x, r = vForm.y, long_ = vForm.z, y = vP.y, up = y/long_, px = fwidth(vP.x), wide = r;
  if (what > 1.5) {
    // What is thinner than a point of the screen gets fainter instead.
    wide = max(r, .7*px);
    float u = vP.x/wide;
    gl_FragColor = vec4(uSky, .17*r/wide*exp(-3.*u*u)*smoothstep(0., .35, up)*smoothstep(1., .55, up)*vForm.w);
  } else {
    // A heavy drop, drawn out by its speed, and behind it the thread it hung on, which is breaking into beads.
    float high = what < .5 ? 1.9*r : .5*long_, w = y/high - 1., thread = 0.;
    if (what < .5) {
      float beads = .5 + .5*sin(y*mix(15., 24., vSeed) + vSeed*40.);
      thread = r*.36*(1. - up)*smoothstep(-.1, .35, beads - 1.3*up + .55)*(.45 + .85*beads*beads)*step(high, y);
    }
    float drop = r*sqrt(max(1. - w*w, 0.));
    wide = max(max(drop, thread), .5*px);
    float u = vP.x/wide, in_ = (1. - smoothstep(1. - px/wide, 1. + px/wide, abs(u)))*min(1., max(drop, thread)/wide);
    // Clear water shows the world upside down: the sky below, the ground above, and a dark edge all round.
    float sky = smoothstep(1., .30, abs(u))*(thread > drop ? .75 : smoothstep(.75, -.45, w + .5*u*u));
    float glint = thread > drop ? 0. : exp(-pow((w - .42)/.20, 2.) - pow((u + .30)/.22, 2.));
    gl_FragColor = vec4(mix(uDark, uSky, max(sky, .8*glint)), in_*mix(.34, .80, max(sky, glint))*vForm.w*(thread > drop ? .8 : 1.));
  }
  if (gl_FragColor.a < .004) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Water falling: from every tile of the roof its own string of drops, each at its own beat, what they throw up where they
 * strike, and further out fine rain. All of it is reckoned from the time alone, so that a drop, its splash and the rings
 * in the water below it always belong together. It is slower than in life, or one would see nothing but a flicker.
 */
export function drops(kit: Kit): Part {
  const object = new THREE.Group();
  if (kit.still) return { object };
  const r = new Rand(77);
  const what: number[] = [];
  for (let i = -11; i < 16; i++) {
    for (let k = 0; k < 3; k++) what.push(0, i, k, 0);
    for (let k = 0; k < (kit.quality === 'high' ? 7 : 5); k++) what.push(1, i, k, 0);
  }
  for (let i = 0; i < kit.count(190); i++) what.push(2, 0, i, 0);
  const n = what.length / 4;
  const g = kit.keep(new THREE.InstancedBufferGeometry());
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aWhat', new THREE.InstancedBufferAttribute(new Float32Array(what), 4));
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => r.next()), 4));
  g.instanceCount = n;
  const uTime = { value: 0 };
  const material = kit.keep(
    new THREE.ShaderMaterial({
      uniforms: { uTime, uSky: { value: new THREE.Color('#dfe7eb').multiplyScalar(1.05) }, uDark: { value: new THREE.Color('#2b3338') } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
    }),
  );
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  object.add(mesh);
  return {
    object,
    place(l) {
      object.position.z = l.at(0, -l.clear.z).z - 0.35;
    },
    update(_dt, time) {
      uTime.value = time;
    },
  };
}
