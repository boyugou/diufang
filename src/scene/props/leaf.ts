import * as THREE from 'three';
import { Rand, rest, rgb, type Kit } from './kit';

/** The flat leaf: size and outline, before it dries and curls. */
export interface LeafForm {
  length: number;
  width: number;
  /** Half width as a fraction of the greatest, from the stalk (0) to the tip (1). */
  outline(u: number): number;
  /** its length; 0 for a petal, which has none */
  stalk: number;
  /** at full quality */
  rows: number;
  cols: number;
}

/** What drying did to it. Angles in radians. */
export interface Curl {
  /** how far the two halves are raised along the midrib */
  fold: number;
  /** how much further the margins roll in */
  roll: number;
  /** bend of the midrib from base to tip; positive arches the ends up */
  bow: number;
  twist: number;
  /** height of the ripples along the margin */
  wave: number;
}

export const LOCUST: LeafForm = {
  length: 0.62,
  width: 0.3,
  outline: (u) => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.72) * (1 - 0.25 * u * u),
  stalk: 0.05,
  rows: 18,
  cols: 4,
};

/** A smooth curve through points given as [u, value], in order. */
const through = (points: [number, number][]) => {
  const c = new THREE.CatmullRomCurve3(points.map(([u, v]) => new THREE.Vector3(u, v, 0)), false, 'centripetal');
  const table = c.getPoints(160);
  return (u: number) => {
    const i = Math.max(1, table.findIndex((p) => p.x >= u));
    const [a, b] = [table[i - 1], table[i]];
    return THREE.MathUtils.lerp(a.y, b.y, THREE.MathUtils.clamp((u - a.x) / (b.x - a.x || 1), 0, 1));
  };
};

const tooth = (u: number) => {
  const t = u * 11 + 0.35 * Math.sin(u * 9);
  const f = t - Math.floor(t);
  return f < 0.72 ? f / 0.72 : (1 - f) / 0.28;
};
const poplar = through([[0, 0.02], [0.012, 0.34], [0.05, 0.66], [0.13, 0.9], [0.25, 1], [0.38, 0.97], [0.52, 0.82], [0.66, 0.6], [0.78, 0.38], [0.88, 0.19], [0.95, 0.07], [1, 0]]);
export const POPLAR: LeafForm = {
  length: 1.6,
  width: 1.4,
  outline: (u) => poplar(u) * (1 - 0.06 * Math.sin(Math.PI * u) * (1 - tooth(u))),
  stalk: 0.85,
  rows: 66,
  cols: 9,
};

/** A leaf as it lies on the ground: midrib along x, resting on its lowest points. */
export function leafGeometry(kit: Kit, f: LeafForm, c: Curl, rand: Rand): THREE.BufferGeometry {
  return rest(leafSheet(kit, f, c, rand)).translate(0, 0.004, 0);
}

/** The leaf before it has settled: midrib along x, upper side up. */
export function leafSheet(kit: Kit, f: LeafForm, c: Curl, rand: Rand): THREE.BufferGeometry {
  const [rows, cols] = [kit.fine(f.rows), kit.fine(f.cols)];
  const pos: number[] = [];
  const uv: number[] = [];
  const at: number[] = [];
  const index: number[] = [];
  const uneven = [rand.range(0.6, 1.35), rand.range(0.6, 1.35)];
  const phase = [rand.next() * 6.28, rand.next() * 6.28];
  const ripple = rand.range(1.6, 3.2);

  const mid = new THREE.Vector3(-f.length / 2, 0, 0);
  const angle = (u: number) => c.bow * (u - 0.45) + c.bow * 0.7 * Math.pow(u, 5);
  const base = { at: mid.clone(), angle: angle(0) };
  // the outline turns fastest at the ends, so the rows lie closer together there
  const row = (i: number) => THREE.MathUtils.lerp(i / rows, 0.5 - 0.5 * Math.cos((i / rows) * Math.PI), 0.7);
  for (let i = 0; i <= rows; i++) {
    const u = row(i);
    const a = angle(u);
    const ds = i ? (u - row(i - 1)) * f.length : 0;
    mid.add(new THREE.Vector3(Math.cos(a) * ds, Math.sin(a) * ds, 0));
    const w = Math.max(0.0012, (f.width / 2) * f.outline(Math.min(1, Math.max(0, u))));
    const t = c.twist * (u - 0.4);
    const across: [number, number][] = [];
    for (const side of [0, 1]) {
      let y = 0;
      let h = 0;
      const sign = side ? 1 : -1;
      const half: [number, number][] = [];
      for (let j = 0; j <= cols; j++) {
        const v = j / cols;
        if (j) {
          const mv = v - 0.5 / cols;
          const bend = (c.fold + c.roll * Math.pow(mv, 1.5) * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, u + 0.12)))) * uneven[side];
          y += (Math.cos(bend) * w) / cols;
          h += (Math.sin(bend) * w) / cols;
        }
        half.push([sign * y, h + c.wave * v * v * Math.sin(u * 6.28 * ripple + phase[side]) * Math.min(1, u * 5, (1 - u) * 5)]);
      }
      if (side) across.push(...half.slice(1));
      else across.push(...half.reverse());
    }
    across.forEach(([y, h], j) => {
      const v = j / cols - 1;
      const lateral = y * Math.cos(t) - h * Math.sin(t);
      const up = y * Math.sin(t) + h * Math.cos(t);
      pos.push(mid.x - Math.sin(a) * up, mid.y + Math.cos(a) * up, mid.z + lateral);
      uv.push(0.5 + 0.5 * v * f.outline(u), u);
      at.push(u, v);
    });
    if (i) {
      const n = cols * 2 + 1;
      const q = i * n;
      for (let j = 0; j < n - 1; j++) index.push(q + j - n, q + j - n + 1, q + j, q + j - n + 1, q + j + 1, q + j);
    }
  }
  if (f.stalk) stalk(kit, f, base, rand, pos, uv, at, index);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(at, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A thin tapering stalk that carries on from the midrib and droops to the ground. */
function stalk(kit: Kit, f: LeafForm, base: { at: THREE.Vector3; angle: number }, rand: Rand, pos: number[], uv: number[], at: number[], index: number[]) {
  const steps = kit.fine(f.stalk > 0.3 ? 9 : 3);
  const sides = kit.fine(5, 3);
  const p = base.at.clone();
  let a = base.angle;
  let yaw = 0;
  const turn = rand.near(0, 0.5) / steps;
  const thick = 0.008 + f.stalk * 0.015;
  for (let i = 0; i <= steps; i++) {
    const k = i / steps;
    const r = thick * (1 - 0.25 * Math.sin(k * 3)) * (i === steps ? 1.35 : 1);
    const first = pos.length / 3;
    for (let j = 0; j < sides; j++) {
      const t = (j / sides) * Math.PI * 2;
      pos.push(p.x, p.y + Math.sin(t) * r, p.z + Math.cos(t) * r);
      uv.push(0.5, 0);
      at.push(-0.02 - k, 0);
      if (i) {
        const n = (j + 1) % sides;
        index.push(first + j - sides, first + n - sides, first + j, first + n - sides, first + n, first + j);
      }
    }
    a += (Math.min(0.5, p.y * 2.2) - a) * 0.35;
    yaw += turn;
    p.x -= (Math.cos(a) * Math.cos(yaw) * f.stalk) / steps;
    p.y -= (Math.sin(a) * f.stalk) / steps;
    p.z += (Math.sin(yaw) * f.stalk) / steps;
  }
}

/** Cross section of the ridge along a vein: width as a multiple of the vein's, and height. */
const ridge = (steps: number) => Array.from({ length: steps }, (_, i) => [5 - (i * 4.4) / steps, 150 * Math.pow((i + 1) / steps, 1.6)]);

/**
 * The veins of a flat leaf, drawn the way they grow. Red: fine lines, for colour.
 * Green: soft ridges, for relief.
 */
export function veinTexture(kit: Kit, f: LeafForm, o: { pairs: number; angle: number; palmate: boolean; size: number }) {
  const rand = new Rand(3);
  const h = kit.light ? o.size / 2 : o.size;
  const w = h / 2 < h * (f.width / f.length) ? h : h / 2;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  x.fillStyle = '#000';
  x.fillRect(0, 0, w, h);
  x.lineCap = x.lineJoin = 'round';
  x.globalCompositeOperation = 'lighten';

  type P = [number, number];
  const half = (y: number) => (f.width / 2) * f.outline(Math.min(1, Math.max(0, y / f.length)));
  const px = ([lateral, along]: P): P => [(0.5 + lateral / f.width) * w, (1 - along / f.length) * h];
  const k = h / f.length;
  const slope = ridge(kit.light ? 3 : 8);
  const stroke = (line: P[], from: number, to: number, light: number) => {
    for (let i = 1; i < line.length; i++) {
      const r = THREE.MathUtils.lerp(from, to, i / line.length) * k;
      const [ax, ay] = px(line[i - 1]);
      const [bx, by] = px(line[i]);
      const draw = (width: number, style: string) => {
        x.lineWidth = width;
        x.strokeStyle = style;
        x.beginPath();
        x.moveTo(ax, ay);
        x.lineTo(bx, by);
        x.stroke();
      };
      draw(Math.max(0.7, r), `rgb(${Math.round(255 * light)},0,0)`);
      if (from > big * 0.2) for (const [m, g] of slope) draw(r * m, `rgb(0,${Math.round(g * light)},0)`);
    }
  };
  /** Follows a vein from the midrib until it reaches the margin, bending towards the tip. */
  const grow = (start: P, side: number, angle: number, bend: number): P[] => {
    const line: P[] = [start];
    let [a, b] = start;
    const ds = f.length / 60;
    let t = angle;
    for (let i = 0; i < 90; i++) {
      a += side * Math.sin(t) * ds;
      b += Math.cos(t) * ds;
      t = Math.max(0.12, t - bend * (0.5 + i / 30)) + rand.near(0, 0.03);
      if (Math.abs(a) > half(b) * 0.95 || b > f.length * 0.97) break;
      line.push([a, b]);
    }
    return line;
  };
  const pick = (line: P[], t: number): P => {
    const i = Math.min(line.length - 1.001, Math.max(0, t * (line.length - 1)));
    const j = Math.floor(i);
    return [THREE.MathUtils.lerp(line[j][0], line[j + 1][0], i - j), THREE.MathUtils.lerp(line[j][1], line[j + 1][1], i - j)];
  };

  const big = f.length / 60;
  const rib: P[] = Array.from({ length: 30 }, (_, i) => [0, (i / 29) * f.length * 0.985]);
  stroke(rib, big * 0.85, big * 0.2, 1);
  for (const side of [-1, 1]) {
    const lines: P[][] = [];
    for (let i = 0; i < o.pairs; i++) {
      const u = (o.palmate ? 0.015 : 0.05) + Math.pow(i / o.pairs, 0.92) * 0.86 + rand.near(0, 0.012);
      const strong = o.palmate && i === 0;
      const line = grow([0, u * f.length], side, o.angle * (strong ? 0.82 : 1) + rand.near(0, 0.06), strong ? 0.006 : 0.012);
      if (line.length < 3) continue;
      stroke(line, big * (strong ? 0.5 : 0.32) * (1 - 0.4 * u), big * 0.1, strong ? 0.8 : 0.6);
      lines.push(line);
      if (strong)
        for (const t of [0.16, 0.34, 0.52, 0.7]) {
          const out = grow(pick(line, t), side, o.angle * 1.7, 0.02);
          if (out.length > 3) stroke(out, big * 0.24, big * 0.1, 0.5);
        }
    }
    if (kit.light) continue;
    // Rungs between neighbouring veins, then a fine mesh between the rungs.
    for (let i = 0; i + 1 < lines.length; i++) {
      const rungs = Math.round(5 + (lines[i].length / 60) * 26);
      let last: [P, P] | null = null;
      for (let r = 1; r <= rungs; r++) {
        const t = (r - 0.4 + rand.near(0, 0.3)) / rungs;
        const a = pick(lines[i], t);
        const b = pick(lines[i + 1], Math.max(0, t * 1.02 - 0.03 + rand.near(0, 0.03)));
        const bow = rand.near(0, 0.25);
        const m: P = [(a[0] + b[0]) / 2 + (b[1] - a[1]) * bow, (a[1] + b[1]) / 2 - (b[0] - a[0]) * bow];
        stroke([a, m, b], big * 0.13, big * 0.1, 0.5);
        if (last)
          for (let q = 1; q < 7; q++) {
            const v = q / 7 + rand.near(0, 0.05);
            const p: P = [THREE.MathUtils.lerp(last[0][0], last[1][0], v), THREE.MathUtils.lerp(last[0][1], last[1][1], v)];
            const n: P = [THREE.MathUtils.lerp(a[0], b[0], v + rand.near(0, 0.06)), THREE.MathUtils.lerp(a[1], b[1], v)];
            stroke([p, n], big * 0.08, big * 0.08, 0.34);
          }
        last = [a, b];
      }
    }
  }
  const t = kit.keep(new THREE.CanvasTexture(c));
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

/** `aKind` is seed, age (0 fresh … 1 brown and brittle), dust, and how much it is stained. */
export function leafMaterial(kit: Kit, veins: THREE.Texture, o: { dust: string; under: string; relief: number; fresh?: string }) {
  const colour = (hex: string) => ({ value: new THREE.Color(hex) });
  return kit.surface(
    {
      name: 'leaf',
      thin: 0.022,
      relief: true,
      crisp: true,
      uniforms: { uVeins: { value: veins }, uDust: colour(o.dust), uUnder: colour(o.under), uFresh: colour(o.fresh ?? '#6f7f2e'), uRelief: { value: o.relief } },
      vertexPars: /* glsl */ `attribute vec2 aLeaf; attribute vec4 aKind; varying vec2 vLeaf; varying vec4 vKind;`,
      vertex: /* glsl */ `vLeaf = aLeaf; vKind = aKind; vQ = vec3(uv, 0.);`,
      fragment: /* glsl */ `
        uniform sampler2D uVeins; uniform vec3 uDust, uUnder, uFresh; uniform float uRelief; varying vec2 vLeaf; varying vec4 vKind;
        float relief(vec3 q){
          vec2 t = texture2D(uVeins, q.xy).rg;
          float crinkle = noise(vec3(q.xy*vec2(13., 19.), vKind.x*61.)) + .5*noise(vec3(q.xy*vec2(31., 44.), vKind.x*61.));
          return uRelief*((t.g + .25*t.r)*(gl_FrontFacing ? -1. : 1.) + .22*crinkle);
        }
        void surf(inout Surf s){
          vec4 t = texture2D(uVeins, vQ.xy);
          float seed = vKind.x*61.;
          float edge = abs(vLeaf.y), end = smoothstep(.72, 1., vLeaf.x);
          float blotch = fbm(vec3(vQ.xy*vec2(3.2, 4.6), seed)), fine = noise(vec3(vQ.xy*vec2(26., 38.), seed+3.));
          // A leaf dies from its margin and tip inwards, and stays green longest along the veins.
          float age = vKind.y + (.95*(blotch-.5) + .26*smoothstep(.45,1.,edge) + .2*end - .16*t.r + .1*(fine-.5))*smoothstep(-.12,.25,vKind.y);
          vec3 c = mix(uFresh, ${rgb('#b3a33a')}, smoothstep(.12,.42,age));
          c = mix(c, ${rgb('#d3ab45')}, smoothstep(.36,.58,age));
          c = mix(c, ${rgb('#b98a4c')}, smoothstep(.6,.8,age));
          c = mix(c, ${rgb('#86603a')}, smoothstep(.84,1.12,age));
          float rot = fbm(vec3(vQ.xy*vec2(7., 10.), seed+17.)) + .1*edge*edge + .1*(vKind.w-.5) - .2*smoothstep(.3, .0, vKind.y);
          c = mix(c, ${rgb('#7a4f2b')}, .55*smoothstep(.6,.67,rot));
          c = mix(c, ${rgb('#40291a')}, .7*smoothstep(.67,.72,rot));
          c = mix(c, ${rgb('#5b3b22')}, .5*smoothstep(.0,.3,vKind.y)*smoothstep(.8,.9, noise(vec3(vQ.xy*vec2(34., 46.), seed+9.))));
          c = mix(c, c*vec3(1.32,1.26,1.08)+.012, t.r*.7);
          c *= .84 + .32*fine;
          if(!gl_FrontFacing){ float g = dot(c, vec3(.3,.6,.1)); c = mix(mix(vec3(g), c, .62), uUnder, .34); }
          if(vLeaf.x < 0.) c = mix(${rgb('#9b7a45')}, ${rgb('#6b4a2a')}, smoothstep(.3,1.,-vLeaf.x)) * (.85+.3*fine);
          float dirt = vKind.z*smoothstep(.42,.7, fbm(vec3(vQ.xy*5., seed+31.)));
          s.colour = mix(c, uDust, dirt*.75);
          float alive = 1.-smoothstep(.55,1.,age);
          s.rough = mix(.74, .47, alive) + .25*dirt;
          s.through = c*mix(vec3(.5,.42,.3), vec3(.95,.9,.35), alive)*(1.-.55*t.r)*(1.-.7*dirt)*step(0., vLeaf.x);
        }`,
    },
    { side: THREE.DoubleSide },
  );
}
