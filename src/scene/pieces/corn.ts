import * as THREE from 'three';
import type { Quality } from '../types';
import { drift, tint } from './dress';
import { Form, lathe, type Vec } from './form';
import { THROUGH, UNDYED } from './light';
import { between, random, type Rng } from './random';
import { rough, type Solid } from './solid';
import type { Kind } from './surface';

const TAU = Math.PI * 2;
const { lerp, smoothstep } = THREE.MathUtils;
const bell = (x: number, w: number) => Math.exp(-((x / w) ** 2));
const even = (n: number) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TAU), Math.sin((i / n) * TAU)] as const);

/**
 * A dried kernel of corn, lying flat along x with its crown at the far end: a wedge that was pressed between its
 * neighbours on the cob. Traits: 0 tip … 1 crown, germ, dent of the crown, 0 middle … 1 sides.
 */
function kernel(r: Rng, i: number, rings: number, around: number, noise: Solid['at']) {
  const form = new Form();
  const [long, wide, deep] = [between(r, 0.275, 0.31), between(r, 0.205, 0.235), between(r, 0.112, 0.132)];
  const [dent, slant] = [between(r, 0.045, 0.085), between(r, 0.03, 0.075)];
  const [skew, curve] = [between(r, -0.13, 0.13), between(r, -0.02, 0.02)];
  const o = r() * 9;
  // It lies on either face, and the germ is in one of them.
  const germ = i % 2 ? 1 : -1;
  const [gx, gl, gw] = [-long * between(r, 0.3, 0.38), long * between(r, 0.56, 0.64), wide * between(r, 0.44, 0.52)];
  const [scar, crown] = [0.1, 0.62];
  lathe(form, rings, even(around), (t) => {
    let u = 1;
    let k = 1;
    let x = -long;
    let cap = 0;
    if (t < scar) {
      k = t / scar;
      u = 0;
      x += 0.014 * (1 - k * k);
    } else if (t < crown) {
      u = 0.82 * ((t - scar) / (crown - scar)) ** 1.15;
      x = lerp(-long, long, u);
    } else {
      const a = (((t - crown) / (1 - crown)) * Math.PI) / 2;
      u = 0.82;
      k = Math.cos(a) ** 0.72;
      x = lerp(-long, long, u + (1 - u) * Math.sin(a) ** 0.9);
      cap = Math.min(1, a * 1.4);
    }
    const neck = 1 - 0.1 * bell(u - 0.055, 0.03);
    const w = wide * neck * (0.25 + 0.75 * (1 - (1 - u) ** 2.2) ** 0.9);
    const h = deep * neck * (0.42 + 0.58 * (1 - (1 - u) ** 2) ** 0.9);
    const n = 2 / lerp(2.1, 2.9, u);
    const far = (x + long) / (2 * long);
    return ([c, s]): { at: Vec; traits: readonly [number, number, number, number] } => {
      const [yn, zn] = [Math.sign(s) * Math.abs(s) ** n * k, Math.sign(c) * Math.abs(c) ** n * k];
      const lump = 1 + 0.035 * noise(o + x * 0.4, yn * 0.2, zn * 0.2);
      let [y, z] = [yn * h * lump, zn * w * lump];
      const sunk = cap * (0.7 * bell(yn, 0.5) * (1 - 0.45 * zn * zn) + 0.3 * bell(zn, 0.42));
      const px = x - dent * sunk - slant * smoothstep(u, 0.4, 0.82) * (yn + 1) * 0.5 + cap * 0.012 * noise(o + yn * 0.6, zn * 0.6, 0.2);
      const e = Math.hypot((px - gx) / gl, z / (gw * (1 + 0.32 * ((px - gx) / gl))));
      const face = smoothstep(yn * germ, 0.2, 0.6);
      const hollow = 0.02 * (1 - smoothstep(e, 0.72, 1.08)) - 0.015 * bell(z / gw, 0.3) * (1 - smoothstep(e, 0.55, 0.95));
      y -= germ * face * hollow;
      return { at: [px, y + curve * (1 - far) ** 2, z + skew * px], traits: [far, face * Math.max(0, 1.5 - e), sunk, Math.max(Math.abs(zn), cap)] };
    };
  });
  return form.settle(new THREE.Vector3(1, 0, 0));
}

const KERNEL = /* glsl */ `
uniform vec3 uGold, uAmber, uFlour, uGerm;
float glassy;     // how much light goes through here
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 q = p + uShift;
  vec4 a = grain(q, vec3(1.1), 0.);
  vec4 b = grain(q, vec3(1.0, 6., 6.), .37);      // drawn out from crown to tip
  vec4 c = FROM_MID(fleck(q, vec3(5.5), .71));
  vec4 d = ONLY_HIGH(fleck(q, vec3(2.5, 15., 15.), .13));
  float far = vTraits.x + .16*a.w + .10*b.w;
  // The grain is glassy along its sides and round the crown, floury in the middle and towards the tip.
  float dent = smoothstep(.20, .75, vTraits.z + .3*b.w + .2*c.w);
  float germ = smoothstep(.38, .60, vTraits.y + .10*b.w + .08*c.w);
  float flour = 1. - smoothstep(.02, .40, far);
  glassy = smoothstep(.35, 1., vTraits.w + .25*a.w)*(1. - flour)*(1. - .8*dent)*(1. - germ);
  vec3 col = mix(uGold, mix(uGold, uFlour, .35), smoothstep(.0, .4, a.w + .5*b.w)*(1. - glassy));
  col = mix(col, uAmber, .8*glassy);
  col = mix(col, uFlour, .9*flour);
  col = mix(col, uFlour*vec3(1., .93, .78), .55*dent);
  col = mix(col, uGerm, .9*germ);
  float edge = germ*(1. - germ)*4.;
  col = mix(col, uAmber*.8, .22*edge);
  col *= 1. + .22*b.w + .14*c.w + .30*d.w;
  float scar = 1. - smoothstep(.03, .055, vTraits.x + .02*c.w);
  col = mix(col, uGerm*vec3(.62, .47, .33)*(1. + 1.2*c.w), scar);
  s.colour = col;
  s.hollow = clamp(.04 + .40*dent + .30*germ*(1. - smoothstep(.6, 1.1, vTraits.y)) + .25*edge - .3*b.w + .5*scar, 0., 1.);
  s.rough = clamp(.34 + .22*germ + .30*dent + .16*flour + .45*scar + .25*a.w + .25*c.w, .2, 1.);
  s.slope = a.xyz*.003 + b.xyz*(.0009 + .0020*dent + .0014*germ) + c.xyz*(.0004 + .0006*germ + .0012*scar) + d.xyz*.00025;
}
// Light that went in on the other side comes out again.
vec3 seep(vec3 l, vec3 n){ return uAmber*(RECIPROCAL_PI*.18*(1. - uDust)*glassy*smoothstep(-.55, .5, -dot(n, l))); }`;

export function kernels(q: Quality): Kind {
  const [rings, around] = { low: [13, 16], mid: [22, 26], high: [35, 42] }[q];
  return {
    name: 'kernel',
    shapes: 13,
    shape: (i) => kernel(random(1900 + i), i, rings, around, rough(q).at),
    glsl: KERNEL,
    lit: THROUGH,
    dress(seed) {
      const r = random(seed * 7 + 10);
      return {
        uShift: { value: drift(r) },
        uGold: { value: tint(r, '#dd9b24', 0.08) },
        uAmber: { value: tint(r, '#c06a15', 0.12) },
        uFlour: { value: tint(r, '#efdca6', 0.05) },
        uGerm: { value: tint(r, '#ead9b0', 0.06) },
      };
    },
  };
}

/** A black soya bean: a plump oval, a little flatter where its scar is. */
function bean(r: Rng, i: number, rings: number, around: number, noise: Solid['at']) {
  const form = new Form();
  const [long, wide, deep] = [between(r, 0.27, 0.3), between(r, 0.2, 0.22), between(r, 0.182, 0.2)];
  const o = r() * 9;
  // Two of them lie on their scar.
  const up = i % 5 === 4 ? -0.5 : lerp(0.25, 1.25, (i * 0.618 + 0.55) % 1);
  const eye = new THREE.Vector2(Math.sin(up), Math.cos(up) * (i % 2 ? -1 : 1));
  const [end, plump] = [between(r, -0.07, 0.07), between(r, 0.84, 0.95)];
  lathe(form, rings, even(around), (t) => {
    const x = -Math.cos(Math.PI * t);
    const k = Math.sin(Math.PI * t) ** plump * (1 + end * x);
    return ([c, s]) => {
      const lump = 1 + 0.03 * noise(o + x * 0.25, s * k * 0.25, c * k * 0.25);
      const near = Math.max(0, s * eye.x + c * eye.y);
      const flat = 0.022 * bell(x, 0.6) * near ** 6;
      return { at: [x * long * lump, s * k * deep * lump - eye.x * flat, c * k * wide * lump - eye.y * flat] };
    };
  });
  const g = form.build();
  g.userData.eye = eye;
  const [a, b] = [r() * TAU, between(r, -0.6, 0.6)];
  g.userData.fold = i % 4 === 1 ? { at: new THREE.Vector4(-0.62 * long, 0.7 * deep, between(r, -0.08, 0.08), 1), way: new THREE.Vector3(Math.cos(b), 0.2, Math.sin(b) + 0.2 * Math.cos(a)).normalize() } : { at: new THREE.Vector4(9, 9, 9, 0), way: new THREE.Vector3(1, 0, 0) };
  return g;
}

const BEAN = /* glsl */ `
uniform vec3 uHide, uBloom, uScar, uWay;
uniform vec4 uFold;     // where the skin has wrinkled, and whether it has
uniform vec2 uEye;      // on which side the scar is
float bump(float x, float w){ x /= w; return exp(-x*x); }
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 q = p + uShift;
  vec4 a = grain(q, vec3(1.1), 0.);
  vec4 b = grain(q, vec3(3.7), .37);
  vec4 c = FROM_MID(fleck(q, vec3(6.5), .71));
  // a dull bloom, as on a plum, rubbed off here and there
  float bloom = smoothstep(-.34, .22, a.w + .45*b.w + .25*c.w);
  vec3 col = mix(uHide, uBloom, bloom)*(1. + .5*c.w);
  // The scar where it hung in the pod: a narrow oval with a raised rim, and a fine line along the middle.
  vec2 across = vec2(-uEye.y, uEye.x), size = vec2(.080, .0165);
  vec2 h = vec2(p.x, dot(p.yz, across))/size;
  float e = length(h) + .14*b.w + .12*c.w, soft = fwidth(e), thin = fwidth(h.y);
  float front = step(0., dot(p.yz, uEye));
  float eye = front*(1. - smoothstep(1. - soft, 1.06 + soft, e));
  float line = (1. - smoothstep(.06, .20 + thin, abs(h.y + .2*b.w)))*(1. - smoothstep(.7, 1., abs(h.x)));
  float rim = front*bump(e - 1.25, .22);
  col = mix(col, uScar*(1. + .9*c.w + .5*b.w), eye);
  col = mix(col, uHide, .75*line*eye + .6*rim);
  s.colour = col;
  s.rough = mix(mix(.40, .62, bloom), .9, eye);
  // a wrinkle
  float off = dot(p - uFold.xyz, uWay) + .014*a.w + .004*b.w, fade = uFold.w*(1. - smoothstep(.05, .15, length(p - uFold.xyz))), v = off/.012;
  s.hollow = max(max(.5*line*eye, .5*rim), .7*fade*exp(-v*v*1.5));
  s.slope = a.xyz*.0026 + b.xyz*.0010 + c.xyz*.0003 + uWay*fade*1.1*v*exp(-v*v);
  s.slope += front*vec3(h.x/size.x, across*h.y/size.y)/max(e, .2)*(.0024*bump(e - .95, .14) - .0030*bump(e - 1.4, .24));
}`;

export function beans(q: Quality): Kind {
  const [rings, around] = { low: [11, 18], mid: [20, 28], high: [35, 42] }[q];
  return {
    name: 'bean',
    shapes: 13,
    shape: (i) => bean(random(2100 + i), i, rings, around, rough(q).at),
    glsl: BEAN,
    lit: UNDYED,
    dress(seed, shape) {
      const r = random(seed * 7 + 11);
      const { eye, fold } = shape.userData;
      return {
        uShift: { value: drift(r) },
        uHide: { value: tint(r, '#130f10', 0.2) },
        uBloom: { value: tint(r, '#262023', 0.15) },
        uScar: { value: tint(r, '#8c7d65', 0.3) },
        uWay: { value: fold.way },
        uFold: { value: fold.at },
        uEye: { value: eye },
      };
    },
  };
}
