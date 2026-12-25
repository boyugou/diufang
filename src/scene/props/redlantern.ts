import * as THREE from 'three';
import { BEHIND, type Candle } from './candle';
import { Rand, rgb, type Kit } from './kit';
import { join, lathe, net, part } from './net';
import { tube } from './tube';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const RIBS = 24;
/** The paper: how wide, and from where to where below the tip of the stick. */
const [WIDE, TOP, BOTTOM] = [0.88, -0.46, -1.68];
const NECK = 0.37;
export const RED = { wide: WIDE, middle: (TOP + BOTTOM) / 2, flame: V(0, -1.16, 0), low: -2.1 };

enum Of { Paper, Gold, Fringe, Cord, Inside }

/**
 * A child's round lantern of red paper on split bamboo. It hangs from the origin, so that it can swing. The paper is
 * straight from rib to rib and drawn in a little between them.
 */
export function redLantern(kit: Kit, candle: Candle): THREE.Mesh {
  const r = new Rand(211);
  const lean = Array.from({ length: RIBS }, () => [r.near(0, 0.014), r.near(0, 0.05)]);
  const step = (Math.PI * 2) / RIBS;
  const seg = kit.fine(4);
  const paper = net(kit.fine(22), RIBS * seg, (u, v, p) => {
    const y = 2 * v - 1;
    const round = NECK + (WIDE - NECK) * Math.pow(1 - Math.pow(Math.abs(y), 2.3), 0.62);
    const [i, f] = [Math.floor(u * RIBS + 1e-6) % RIBS, (u * RIBS + 1e-6) % 1];
    const [a, b] = [lean[i], lean[(i + 1) % RIBS]];
    const full = Math.sin(Math.PI * v);
    const [out, on] = [1 + (a[0] + (b[0] - a[0]) * f) * full, (a[1] + (b[1] - a[1]) * f) * full * step];
    const chord = Math.cos(step / 2) / Math.cos((f - 0.5) * step);
    const angle = u * Math.PI * 2 + on;
    const wide = round * out * chord * (1 - 0.02 * full * (1 - (2 * f - 1) ** 2));
    p.set(Math.cos(angle) * wide, BOTTOM + (TOP - BOTTOM) * v, Math.sin(angle) * wide);
  }, true);

  const sides = kit.fine(40, 16);
  const cap = (y: number, up: number): THREE.BufferGeometry => {
    const at = (rad: number, h: number): [number, number] => [rad, y + up * h];
    const line = [at(NECK - 0.02, -0.03), at(NECK + 0.05, -0.02), at(NECK + 0.062, 0.01), at(NECK + 0.05, 0.035), at(NECK + 0.05, 0.035), at(NECK + 0.005, 0.045), at(NECK - 0.005, 0.11), at(NECK - 0.03, 0.12), at(NECK - 0.05, 0.11), at(NECK - 0.055, 0.0)];
    return lathe(up > 0 ? line : line.reverse(), sides);
  };
  // what is seen of the inside through the hole at the top
  const inside = new THREE.CircleGeometry(NECK - 0.05, sides).rotateX(-Math.PI / 2).translate(0, TOP + 0.04, 0);

  const threads: THREE.BufferGeometry[] = [];
  const many = kit.fine(150, 56);
  for (let i = 0; i < many; i++) {
    const a = ((i + 0.6 * r.next()) / many) * Math.PI * 2;
    const [long, flare, side, wide] = [r.range(0.34, 0.41), r.range(0.02, 0.08), r.near(0, 0.03), 0.0105 * (150 / many)];
    const out = NECK - 0.045 - 0.05 * r.next();
    threads.push(part(net(kit.fine(4, 2), 1, (u, v, p) => {
      const [d, across] = [out + flare * v * v, side * v * v * 2 + (u - 0.5) * wide * (1 - 0.3 * v) * 2];
      p.set(Math.cos(a) * d - Math.sin(a) * across, BOTTOM - 0.09 - long * v, Math.sin(a) * d + Math.cos(a) * across);
    }), Of.Fringe, r.next()));
  }

  const [thin, few] = [kit.fine(6, 3), kit.fine(14, 6)];
  const cord = tube([V(0, 0.06, 0), V(0.012, -0.05, 0), V(0, -0.16, 0)], { steps: kit.fine(6, 3), sides: thin, radius: () => 0.016 });
  const bail = tube([V(-0.33, TOP + 0.06, 0), V(-0.25, TOP + 0.2, 0), V(0, -0.155, 0), V(0.25, TOP + 0.2, 0), V(0.33, TOP + 0.06, 0)], { steps: few, sides: thin, radius: () => 0.012 });

  const g = join([
    part(paper, Of.Paper), part(cap(TOP, 1), Of.Gold), part(cap(BOTTOM, -1), Of.Gold, 1), part(inside, Of.Inside),
    ...threads, part(cord, Of.Cord), part(bail, Of.Cord, 1),
  ]);
  const mesh = kit.mesh(kit.keep(g), kit.surface({
    name: 'redlantern',
    uniforms: candle.uniforms,
    vertexPars: BEHIND.vertexPars,
    vertex: BEHIND.vertex,
    fragment: /* glsl */ `
      ${BEHIND.fragment}
      void surf(inout Surf s){
        vec3 eye = toEye(vViewPosition), n = normalize(vTo);
        float a = vWhat.y, v = vWhat.z, grain = fbm(vQ*vec3(16.,9.,16.));
        if(vWhat.x < .5){
          float f = fract(a/6.283185*${RIBS}.+.5)-.5, k = abs(f), full = sin(3.14159*v);
          float px = fwidth(a)/6.283185*${RIBS}.;
          float rib = 1.-smoothstep(.030, .055+px, k/mix(1.7, 1., full));
          // each strip of paper overlaps the next one on a rib, and threads tie the ribs together
          float twice = smoothstep(.10+px, .085, f)*step(0., f);
          float tie = 0.;
          for(int i=0;i<3;i++) tie += smoothstep(.007+fwidth(v), .002, abs(v-.26-.24*float(i)-.006*sin(a*3.+float(i))));
          float side = 1.-abs(dot(eye, n));
          // a border of gilded paper, cut into petals
          float petal = .085+.045*pow(abs(cos(a*6.)), .7), end = min(v, 1.-v);
          float gilt = 1.-smoothstep(petal-.004, petal+.004+fwidth(v), end);
          float thick = 1.0+1.1*side*side+.45*twice+.35*(1.-full)+.35*(grain-.5);
          vec3 t = pow(vec3(.93,.105,.026), vec3(thick));
          float light = behind(eye, 9.)*(1.-.62*rib)*(1.-.22*tie)*(1.-.90*gilt)*(.80+.4*grain);
          s.glow = t*pow(light, 1.6)*.34;
          s.colour = mix(vec3(.40,.018,.014)*(.85+.3*grain), vec3(.62,.40,.12), gilt);
          s.rough = mix(.62, .38, gilt);
        } else if(vWhat.x < 1.5){
          s.colour = mix(vec3(.66,.43,.13), vec3(.40,.23,.06), grain*.8);
          s.rough = .36+.2*grain;
          s.glow = vec3(.55,.24,.05)*.25*smoothstep(.45, .30, length(vQ.xz));
        } else if(vWhat.x < 2.5){
          s.colour = mix(vec3(.70,.42,.07), vec3(.90,.63,.16), vWhat.w)*(.8+.4*noise(vec3(vWhat.w*60., vQ.y*9., 1.)));
          s.rough = .55;
          s.glow = s.colour*uBurn*.34*exp(-v*2.2);
        } else if(vWhat.x < 3.5){
          s.colour = vWhat.w < .5 ? ${rgb('#6e5537')} : ${rgb('#3b342e')};
          s.rough = .6;
        } else {
          float d = length(vQ.xz)/${NECK.toFixed(2)};
          s.colour = vec3(.05,.01,.005);
          s.glow = mix(vec3(1.,.50,.16), vec3(.60,.10,.02), smoothstep(0., 1., d))*uBurn*.75;
        }
      }`,
  }, { side: THREE.DoubleSide }));
  // Its shadow is worked out by `shade`, for it would have to be drawn anew with every breath of wind.
  mesh.castShadow = false;
  return mesh;
}
