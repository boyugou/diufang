import * as THREE from 'three';
import { BEHIND, type Candle } from './candle';
import { Rand, type Kit } from './kit';
import { join, lathe, net, part } from './net';
import { tube } from './tube';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

enum Of { Body, Head, Ear, Fur, Red, Wood, Cord }

/** Where the candle stands in it, and how far it reaches. It looks along +x. */
export const RABBIT = { flame: V(-0.05, 0.9, 0), long: 1.35 };

/** A hoop of split bamboo: how far along, how high its middle, half its width and half its height. */
type Hoop = [number, number, number, number];
const BODY: Hoop[] = [[-1.2, 0.78, 0.05, 0.05], [-1.06, 0.8, 0.34, 0.32], [-0.66, 0.87, 0.53, 0.48], [-0.1, 0.93, 0.59, 0.54], [0.44, 0.93, 0.52, 0.5], [0.8, 1, 0.36, 0.36], [0.98, 1.12, 0.24, 0.25], [1.1, 1.24, 0.16, 0.16], [1.16, 1.3, 0.02, 0.02]];
const HEAD: Hoop[] = [[-0.36, 0, 0.12, 0.12], [-0.23, 0.03, 0.28, 0.28], [-0.01, 0.04, 0.345, 0.335], [0.19, 0, 0.3, 0.285], [0.33, -0.05, 0.205, 0.19], [0.4, -0.07, 0.09, 0.08], [0.415, -0.07, 0.01, 0.01]];
/** The paper is not let down lower than the board it stands on. */
const FLOOR = 0.4;

/** A child's rabbit of white paper over a bamboo frame, on four wheels, with a candle in it. */
export function rabbit(kit: Kit, candle: Candle): THREE.Mesh {
  const r = new Rand(307);
  const parts: THREE.BufferGeometry[] = [];

  // From hoop to hoop the paper is straight, and sags a little.
  const skin = (hoops: Hoop[], sides: number, floor: number) => {
    const spans: THREE.BufferGeometry[] = [];
    for (let i = 1; i < hoops.length; i++) {
      const [a, b] = [hoops[i - 1], hoops[i]];
      spans.push(net(kit.fine(3), sides, (u, v, p) => {
        const [x, y, w, h] = a.map((k, n) => k + (b[n] - k) * v);
        const t = u * Math.PI * 2;
        const sag = 1 - 0.028 * Math.sin(Math.PI * v) * (1 + 0.6 * Math.sin(t * 5 + i));
        p.set(x, Math.max(floor, y + Math.sin(t) * h * sag), Math.cos(t) * w * sag);
      }, true));
    }
    return spans;
  };
  for (const g of skin(BODY, kit.fine(32), FLOOR)) parts.push(part(g, Of.Body));
  const nod = new THREE.Matrix4().makeRotationZ(-0.16).setPosition(1.2, 1.36, 0);
  for (const g of skin(HEAD, kit.fine(26), -9)) parts.push(part(g.applyMatrix4(nod), Of.Head));
  const face = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(nod).toArray().map((k) => k.toFixed(3)).join(',');

  for (const side of [-1, 1]) {
    const [from, to] = [V(1.06, 1.6, 0.13 * side), V(0.12, 1.98, 0.36 * side)];
    const [across, up] = [V(0.2, 0.42, 0.88 * side).normalize(), V(0.36, 0.86, -0.32 * side).normalize()];
    parts.push(part(net(kit.fine(14), kit.fine(8), (u, v, p) => {
      const [w, k] = [0.175 * Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * v)), 0.62), 2 * u - 1];
      p.lerpVectors(from, to, v).addScaledVector(across, w * k).addScaledVector(up, 0.13 * Math.sin(Math.PI * v * 0.8) - 0.07 * (1 - k * k) * Math.sin(Math.PI * v));
    }), Of.Ear));
  }

  /** A strip of a paper fringe: rooted at `at`, running along `way`, and curled towards `out`. */
  const strip = (at: THREE.Vector3, way: THREE.Vector3, out: THREE.Vector3, long: number, wide: number, curl: number, what: Of) => {
    const across = way.clone().cross(out).normalize();
    parts.push(part(net(kit.fine(4, 2), 1, (u, v, p) => {
      p.copy(at).addScaledVector(way, long * v * (1 - 0.25 * v * v)).addScaledVector(out, 0.012 + curl * long * v * v).addScaledVector(across, (u - 0.5) * wide * (1 - 0.25 * v));
    }), what, r.next()));
  };
  const ring = ([x, y, w, h]: Hoop, many: number, from: number, to: number, long: number, what: Of, back = 0.9) => {
    for (let i = 0; i < many; i++) {
      const a = from + ((to - from) * (i + 0.5 + r.near(0, 0.25))) / many;
      const out = V(0, Math.sin(a) / h, Math.cos(a) / w).normalize();
      strip(V(x, y + Math.sin(a) * h, Math.cos(a) * w), V(-back, 0, 0).addScaledVector(out, 0.2).add(V(0, r.near(0, 0.16), r.near(0, 0.16))).normalize(), out, long * r.range(0.85, 1.15), ((to - from) * (w + h) * 0.5 * 0.9) / many, r.range(0.02, 0.2), what);
    }
  };
  const [low, high] = [-0.32, Math.PI + 0.32];
  const between = (i: number, k: number) => BODY[i].map((a, n) => a + (BODY[i + 1][n] - a) * k) as Hoop;
  for (const [i, k] of [[0, 0.9], [1, 0.4], [1, 0.95], [2, 0.45], [2, 0.97], [3, 0.45], [3, 0.98], [4, 0.6]]) ring(between(i, k), kit.fine(38, 14), low, high, 0.34, Of.Fur);
  ring(between(5, 0.35), kit.fine(30, 12), low - 0.6, high + 0.6, 0.17, Of.Red);
  ring(between(5, 0.7), kit.fine(26, 10), low - 0.6, high + 0.6, 0.13, Of.Red);
  // a skirt along the board, a tail, and a tuft between the ears
  for (const side of [-1, 1])
    for (let i = 0, n = kit.fine(34, 14); i < n; i++)
      strip(V(-1.04 + (1.92 * (i + 0.5)) / n, 0.385, side * 0.265), V(r.near(0, 0.06), -1, 0.06 * side).normalize(), V(0, 0, side), r.range(0.12, 0.15), 0.05 * (34 / n), r.range(0.05, 0.25), Of.Red);
  for (const [at, n, long, what, dx, dy] of [[V(-1.17, 0.8, 0), kit.fine(34, 16), 0.2, Of.Fur, -1, 0.15], [V(1.22, 1.66, 0), kit.fine(20, 10), 0.13, Of.Red, 0.1, 1]] as [THREE.Vector3, number, number, Of, number, number][])
    for (let i = 0; i < n; i++) {
      const way = V(dx + r.near(0, 1.1), dy + r.near(0, 1.1), r.near(0, 1.2)).normalize();
      strip(at, way, V(r.near(0, 1), r.near(0, 1), r.near(0, 1)).cross(way).normalize(), long, 0.05, 0.7, what);
    }

  parts.push(part(new THREE.BoxGeometry(1.96, 0.06, 0.52).translate(-0.08, 0.35, 0), Of.Wood, 0.3));
  for (const x of [-0.7, 0.58]) {
    parts.push(part(tube([V(x, 0.255, -0.53), V(x, 0.255, 0.53)], { steps: 1, sides: kit.fine(7, 4), radius: () => 0.024, caps: 0 }), Of.Wood, 0.9));
    parts.push(part(new THREE.BoxGeometry(0.1, 0.12, 0.44).translate(x, 0.28, 0), Of.Wood, 0.45));
    for (const side of [-1, 1]) {
      const disc = lathe([[0, -0.045], [0.235, -0.05], [0.235, -0.05], [0.262, -0.03], [0.262, 0.03], [0.235, 0.05], [0.235, 0.05], [0, 0.045]], kit.fine(26, 12));
      parts.push(part(disc.rotateX(Math.PI / 2).rotateZ(r.next() * 6).translate(x + r.near(0, 0.01), 0.245, side * (0.43 + r.near(0, 0.015))), Of.Wood, 0.1 + 0.2 * r.next()));
    }
  }
  const cord = [V(0.86, 0.36, 0), V(1.0, 0.34, 0.02), V(1.16, 0.12, 0.09), V(1.42, 0.0, 0.24), V(1.72, 0.005, 0.62), V(1.62, 0.0, 1.08), V(1.2, 0.01, 1.25), V(0.72, 0.0, 1.1), V(0.3, 0.0, 1.22), V(-0.12, 0.01, 1.5)];
  parts.push(part(tube(cord, { steps: kit.fine(110, 48), sides: kit.fine(6, 4), radius: (t, a) => 0.02 + 0.004 * Math.sin(2 * a - t * 330) }), Of.Cord));

  return kit.mesh(kit.keep(join(parts)), kit.surface({
    name: 'rabbit',
    uniforms: candle.uniforms,
    vertexPars: BEHIND.vertexPars,
    vertex: BEHIND.vertex,
    fragment: /* glsl */ `
      ${BEHIND.fragment}
      // colour that somebody has put on with a brush
      float dab(vec3 at, float r){ return 1.-smoothstep(r*.86, r, length(vQ-at)+.014*noise(vQ*38.)); }
      void surf(inout Surf s){
        vec3 eye = toEye(vViewPosition), n = normalize(vTo);
        float a = vWhat.y, v = vWhat.z, fibre = fbm(vQ*vec3(9.,22.,9.)), side = 1.-abs(dot(eye, n));
        vec3 paper = vec3(.80,.765,.69)*(.93+.12*fibre), warm = vec3(1.,.64,.29);
        vec3 t = pow(vec3(.94,.72,.42), vec3(.9+.8*side+.5*(fibre-.5)));
        s.rough = .75;
        if(vWhat.x < 2.5){
          bool head = vWhat.x > .5, ear = vWhat.x > 1.5;
          // the bamboo behind the paper: a hoop at both ends of each piece, and laths along it
          float px = fwidth(v), lath = abs(fract(a/6.283185*8.)-.5), end = min(v, 1.-v);
          float frame = ear ? 0. : max(1.-smoothstep(.035, .06+px, end), .7*smoothstep(.46-fwidth(a), .49, lath));
          float light = behind(eye, 6.)*(head ? 1.5 : 1.);
          if(ear){
            float u = a/6.283185, rim = min(min(u, 1.-u)*1.1, (1.-v)*.7);
            float pink = smoothstep(.13, .19, rim)*smoothstep(.04, .14, v);
            paper = mix(paper, vec3(.66,.13,.15), pink);
            t = mix(t, vec3(.75,.16,.12), pink);
            frame = 1.-smoothstep(.02, .05, rim);
            light = .55*uBurn*exp(-1.6*v)+.10;
          }
          s.colour = paper;
          s.glow = t*warm*light*(1.-.55*frame)*.60;
          if(head && !ear){
            float red = 0., black = 0.;
            vec3 eyes[2]; eyes[0] = vec3(${face(0.1, 0.1, 0.315)}); eyes[1] = vec3(${face(0.1, 0.1, -0.315)});
            for(int i=0;i<2;i++){ red = max(red, dab(eyes[i], .086)); black = max(black, dab(eyes[i], .062)*(1.-dab(eyes[i]+vec3(.022, .026, 0.), .020))); }
            red = max(red, dab(vec3(${face(0.41, -0.02, 0)}), .058));
            vec3 m = vQ-vec3(${face(0.38, -0.15, 0)});
            red = max(red, smoothstep(.014, .006, abs(m.y-.6*abs(m.z)+.02))*step(abs(m.z), .10)*step(-.12, m.x));
            // rouge on both cheeks
            float rouge = 1.-smoothstep(.02, .10, min(length(vQ-vec3(${face(0.23, -0.1, 0.25)})), length(vQ-vec3(${face(0.23, -0.1, -0.25)}))));
            s.colour = mix(s.colour, vec3(.62,.20,.17), .6*rouge); s.glow *= mix(vec3(1.), vec3(.9,.42,.36), rouge);
            s.colour = mix(mix(s.colour, vec3(.50,.02,.016), red), vec3(.012), black);
            s.glow *= mix(vec3(1.), vec3(.75,.05,.03), red)*(1.-.97*black);
            s.rough = mix(.75, .35, black);
          }
        } else if(vWhat.x < 4.5){
          bool red = vWhat.x > 3.5;
          s.colour = red ? vec3(.50,.022,.018)*(.8+.4*vWhat.w) : paper*(.86+.2*vWhat.w);
          vec3 l = vAt-uFire; float d2 = dot(l, l);
          s.glow = (red ? vec3(.42,.02,.01) : vec3(.72,.42,.17))*uBurn*exp(-.7*v)*(.14+.30/(d2+.25))*(.65+.7*vWhat.w);
        } else if(vWhat.x < 5.5){
          float ring = length(vQ.xy-vec2(vQ.x < 0. ? -.7 : .58, .245));
          bool wheel = vWhat.w < .3, iron = vWhat.w > .8;
          float grain_ = noise(vec3(vQ.x*5., vQ.y*46., vQ.z*46.)+vWhat.w*30.);
          s.colour = mix(vec3(.30,.19,.10), vec3(.50,.35,.20), .3+.7*grain_)*(.75+.4*fibre);
          if(wheel){
            // sawn off a round pole: rings, a check or two, and dirt on the tread
            s.colour *= .82+.25*sin(ring*120.+3.*noise(vQ*7.));
            float crack = smoothstep(.02, .0, abs(sin(atan(vQ.y-.245, vQ.x-(vQ.x < 0. ? -.7 : .58))*1.5+vWhat.w*40.))*ring)*step(.05, ring);
            s.colour = mix(s.colour, vec3(.06,.04,.03), .7*crack);
            s.colour = mix(s.colour, vec3(.16,.13,.11), smoothstep(.235, .262, ring));
          }
          if(iron) s.colour = vec3(.16,.13,.12);
          s.rough = iron ? .45 : .82;
          s.open = .55+.45*smoothstep(.05,.35,vQ.y);
        } else {
          s.colour = mix(vec3(.42,.33,.22), vec3(.62,.52,.37), noise(vec3(v*190.+a, a*2., 1.)));
          s.rough = .9;
        }
      }`,
  }, { side: THREE.DoubleSide }));
}
