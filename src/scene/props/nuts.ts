import * as THREE from 'three';
import { Rand, rest, rgb, type Kit } from './kit';

/** How a shell is cut open: which part of the way round is left, and how its broken edge runs. */
interface Cut {
  from: number;
  to: number;
  ragged: number;
  /** the part of the length that is left */
  ends: [number, number];
}

/**
 * A shell with an inside and an outside, long axis x. `aShell` is the angle round it, the
 * place along it, and 0 outside … 1 inside. `rows` run along it, `sides` would go all the way round.
 */
function shell(length: number, radius: (t: number) => number, squash: number, wall: number, cut: Cut, rand: Rand, [rows, sides]: [number, number]): THREE.BufferGeometry {
  const n = rows;
  const m = Math.max(2, Math.round((sides * (cut.to - cut.from)) / (Math.PI * 2)));
  const pos: number[] = [];
  const at: number[] = [];
  const index: number[] = [];
  const whole = cut.to - cut.from > 6.2;
  // evenly spaced in angle, as seen from the middle, so that the ends come out round
  const [first, last] = cut.ends.map((e) => Math.acos(1 - 2 * e));
  const jag = Array.from({ length: n + 1 }, () => [rand.near(0, cut.ragged), rand.near(0, cut.ragged)]);
  const bow = rand.near(0, 0.05);
  const point = (t: number, a: number, inner: number) => {
    const r = Math.max(0.002, radius(t) - inner * wall);
    pos.push((t - 0.5) * length, Math.sin(a) * r * squash + bow * Math.sin(t * Math.PI), Math.cos(a) * r);
    at.push(a, t, inner);
  };
  for (const inner of whole ? [0] : [0, 1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const t = 0.5 - 0.5 * Math.cos(THREE.MathUtils.lerp(first, last, i / n));
      const [a, b] = [cut.from + jag[i][0], cut.to + jag[i][1]];
      for (let j = 0; j <= m; j++) {
        point(t, a + ((b - a) * j) / m, inner);
        if (i && j) {
          const q = base + i * (m + 1) + j;
          const f = [q - m - 2, q - m - 1, q - 1, q - m - 1, q, q - 1];
          index.push(...(inner ? f.reverse() : f));
        }
      }
    }
  }
  if (!whole) {
    // the broken edge itself
    const inner = (n + 1) * (m + 1);
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++)
      for (const j of [0, m]) for (const k of [0, inner]) {
        const q = (i * (m + 1) + j + k) * 3;
        pos.push(pos[q], pos[q + 1], pos[q + 2]);
        at.push(at[q], at[q + 1], 0.5);
      }
    for (let i = 1; i <= n; i++)
      for (const e of [0, 2]) {
        const q = base + i * 4 + e;
        const f = [q - 4, q - 3, q, q - 3, q + 1, q];
        index.push(...(e ? f : f.reverse()));
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aShell', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const nut = (t: number) => 0.158 * Math.pow(Math.sin(Math.PI * t), 0.46) * (1 - 0.24 * Math.exp(-Math.pow((t - 0.49) / 0.13, 2))) * (1 + 0.1 * (t - 0.5));

/** Peanuts cracked and eaten: halves lying either way up, bits, and one still whole. */
export function peanutShells(kit: Kit): THREE.BufferGeometry[] {
  const cuts: (Cut & { turn: number })[] = [
    { from: Math.PI, to: Math.PI * 2, ragged: 0.12, ends: [0, 1], turn: 0.12 },
    { from: 0.05, to: Math.PI - 0.05, ragged: 0.12, ends: [0, 1], turn: 0 },
    { from: Math.PI * 0.95, to: Math.PI * 1.95, ragged: 0.12, ends: [0.06, 0.55], turn: -0.3 },
    { from: 0.3, to: 2.7, ragged: 0.12, ends: [0.45, 1], turn: 0.2 },
    { from: 0, to: Math.PI * 2, ragged: 0, ends: [0, 1], turn: 0 },
  ];
  return kit.shapes(cuts).map((c, i) => rest(shell(0.74, nut, 0.94, 0.02, c, new Rand(61 + i), [kit.fine(24), kit.fine(28)]).rotateX(c.turn), 0.6));
}

/** `aKind`: seed, how brown. */
export function peanutMaterial(kit: Kit) {
  return kit.surface({
    name: 'peanut',
    relief: true,
    crisp: true,
    vertexPars: 'attribute vec3 aShell; attribute vec4 aKind; varying vec4 vKind; varying float vInner;',
    vertex: 'vKind = aKind; vInner = aShell.z; vQ = vec3(aShell.xy, aShell.z);',
    fragment: /* glsl */ `
      varying vec4 vKind; varying float vInner;
      // a net of raised fibres: ribs along the shell, joined crosswise, with pits between them
      float net(vec2 p){
        float row = p.x/6.2832*12.; float k = floor(row); vec2 c = vec2(fract(row)-.5, fract(p.y*7. + .5*mod(k,2.) + .4*hash1(k+vKind.x*50.))-.5);
        c += .22*(vec2(noise(vec3(p*vec2(3.,16.), 1.)), noise(vec3(p*vec2(3.,16.), 5.)))-.5);
        return (1.-smoothstep(.12, .5, length(c*vec2(1.1,.86))))*(.45+.8*noise(vec3(k*3., p.y*6., vKind.x*20.)));
      }
      float relief(vec3 q){
        if(vInner > .5) return .003*noise(vec3(q.xy*vec2(4.,20.), 2.));
        // towards the ends the net runs together and goes smooth
        return (-.0095*net(q.xy) + .0035*noise(vec3(q.xy*vec2(14.,60.), 3.)))*smoothstep(.01,.14,q.y)*smoothstep(.99,.86,q.y);
      }
      void surf(inout Surf s){
        float n = fbm(vec3(vQ.xy*vec2(1.2,5.), vKind.x*30.)), f = noise(vec3(vQ.xy*vec2(22.,90.), 1.));
        if(vInner < .25){
          vec3 c = mix(${rgb('#d2b078')}, ${rgb('#b88d55')}, n*.7+.5*vKind.y);
          c = mix(c, ${rgb('#8a6336')}, .4*net(vQ.xy));
          s.colour = mix(c, ${rgb('#6b4a28')}, .5*smoothstep(.62,.8,n))*(.85+.28*f);
          s.rough = .86;
        } else if(vInner < .75){ s.colour = ${rgb('#e2cc9c')}*(.75+.4*f); s.rough = .95; }
        else {
          s.colour = mix(${rgb('#dfca9c')}, ${rgb('#c4a06a')}, n)*(.9+.15*f);
          s.rough = .6;
          s.open = .8;
        }
      }`,
  });
}

/** Halves of sunflower husks. */
export function sunflowerHusks(kit: Kit): THREE.BufferGeometry[] {
  const seed = (t: number) => 0.066 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 0.75);
  const halves = [[0, Math.PI], [Math.PI, Math.PI * 2], [0.1, Math.PI * 1.5]];
  return kit.shapes(halves).map(([from, to], i) => rest(shell(0.27, seed, 0.62, 0.007, { from, to, ragged: 0.06, ends: [0, 1] }, new Rand(71 + i), [kit.fine(10), kit.fine(16)]), 0.5));
}

export function huskMaterial(kit: Kit) {
  return kit.surface({
    name: 'husk',
    vertexPars: 'attribute vec3 aShell; attribute vec4 aKind; varying vec4 vKind; varying float vInner;',
    vertex: 'vKind = aKind; vInner = aShell.z; vQ = aShell;',
    fragment: /* glsl */ `
      varying vec4 vKind; varying float vInner;
      void surf(inout Surf s){
        float stripe = sin(vQ.x*(5.+2.*vKind.x)+vKind.x*20.+.5*sin(vQ.y*7.)) + .5*(noise(vec3(vQ.xy*vec2(9.,14.), vKind.x*30.))-.5);
        vec3 c = mix(${rgb('#1d1a18')}, ${rgb('#d9d3c4')}, smoothstep(.45,.75,stripe));
        s.colour = vInner > .25 ? ${rgb('#dccfb0')}*(.8+.3*noise(vec3(vQ.xy*20., 2.))) : c;
        s.rough = vInner > .25 ? .85 : .55;
      }`,
  });
}
