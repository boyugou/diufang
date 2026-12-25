import * as THREE from 'three';
import { MOODS } from '../env/moods';
import { Rand, rgb, type Kit } from './kit';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const AHEAD = V(0, 0, 1);

/** The profile of a stalk: a place beside and above its line for each edge, and which way it faces there. */
type Profile = [side: number, up: number, facing: number, facingUp: number][];
/** It is a ridge of two faces: nobody looks at one that lies from below, nor at one that stands from behind. */
const RIDGE: Profile = [[-1, -0.3, -0.85, 0.53], [0, 0.6, 0, 1], [1, -0.3, 0.85, 0.53]];

/**
 * A great many stalks in one geometry. `aStalk`: place across and along the stalk, its seed, and how deep between the
 * others it lies. What is no stalk but the inside of a heap has a 2 in the first place.
 */
class Stalks {
  private pos: number[] = [];
  private normal: number[] = [];
  private at: number[] = [];
  private index: number[] = [];

  add(path: THREE.Vector3[], wide: number, seed: number, deep: (p: THREE.Vector3) => number) {
    const n = RIDGE.length;
    const [along, side, up] = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)];
    path.forEach((p, i) => {
      along.subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]).normalize();
      side.crossVectors(along, Math.abs(along.y) > 0.6 ? AHEAD : UP).normalize();
      up.crossVectors(side, along);
      for (const [s, u, fs, fu] of RIDGE) {
        this.pos.push(p.x + (side.x * s + up.x * u) * wide, p.y + (side.y * s + up.y * u) * wide, p.z + (side.z * s + up.z * u) * wide);
        this.normal.push(side.x * fs + up.x * fu, side.y * fs + up.y * fu, side.z * fs + up.z * fu);
        this.at.push(s, i / (path.length - 1), seed, deep(p));
      }
      if (!i) return;
      const q = this.pos.length / 3 - n;
      for (let k = 0; k < n - 1; k++) this.index.push(q - n + k, q - n + 1 + k, q + k, q - n + 1 + k, q + 1 + k, q + k);
    });
  }

  /** What fills the inside of a heap. Between the stalks that are really there one sees a picture of others. */
  core(radius: number, height: (x: number, z: number) => number, rings: number, sides: number) {
    const from = this.pos.length / 3;
    for (let i = 0; i <= rings; i++) for (let j = 0; j < sides; j++) {
      const [r, a] = [(i / rings) * radius, (j / sides) * Math.PI * 2 + i * 0.3];
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      const y = (dx: number, dz: number) => height(x + dx, z + dz) * 0.94 - 0.03;
      const facing = V((y(-0.1, 0) - y(0.1, 0)) / 0.2, 1, (y(0, -0.1) - y(0, 0.1)) / 0.2).normalize();
      this.pos.push(x, y(0, 0), z);
      this.normal.push(facing.x, facing.y, facing.z);
      this.at.push(2, 0.5, 0, 0);
      if (!i) continue;
      const [a0, b0, a1, b1] = [from + (i - 1) * sides + j, from + (i - 1) * sides + ((j + 1) % sides), from + i * sides + j, from + i * sides + ((j + 1) % sides)];
      this.index.push(a0, b0, a1, b0, b1, a1);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('aStalk', new THREE.Float32BufferAttribute(this.at, 4));
    g.setIndex(this.index);
    return g;
  }
}

/** Threshed straw as a fork leaves it: `many` stalks on a mound of this size, bent over it, a few of them sticking out. */
export function heap(kit: Kit, o: { many: number; radius: number; height: number }, rand: Rand): THREE.BufferGeometry {
  const all = new Stalks();
  const lump = [rand.next() * 6.28, rand.next() * 6.28];
  const mound = (x: number, z: number) => {
    const [r, a] = [Math.hypot(x, z) / (o.radius * (1 + 0.14 * Math.sin(2 * Math.atan2(z, x) + lump[0]) + 0.08 * Math.sin(5 * Math.atan2(z, x) + lump[1]))), Math.atan2(z, x)];
    return o.height * Math.pow(Math.max(0, 1 - r * r), 1.5) * (1 + 0.16 * Math.sin(3 * a + 5 * r + lump[1]) + 0.08 * Math.sin(7 * r + 4 * a + lump[0]));
  };
  if (o.height > 0.5) all.core(o.radius, mound, kit.fine(8, 3), kit.fine(20, 8));
  const steps = kit.fine(2);
  const many = kit.count(o.many);
  const broad = Math.sqrt(o.many / many);
  for (let i = 0; i < many; i++) {
    const [a, r] = [rand.next() * 6.283, o.radius * Math.pow(rand.next(), 0.62)];
    const [cx, cz] = [Math.cos(a) * r, Math.sin(a) * r];
    const turn = rand.next() * 6.283;
    const length = rand.range(0.5, 1) * rand.range(0.9, 2.5);
    const wild = rand.next() < 0.1 ? rand.range(0.25, 0.75) : 0;
    const [lift, tilt, bend] = [0.02 + (0.05 + 0.2 * Math.min(1, o.height)) * rand.next(), rand.near(0, 0.14) + wild, rand.near(0, 0.4)];
    const sunk = rand.next() < 0.35 ? rand.next() * 0.5 : 0;
    const path: THREE.Vector3[] = [];
    for (let k = 0; k <= steps; k++) {
      const u = k / steps - 0.5;
      const way = turn + bend * u * 2;
      const [x, z] = [cx + Math.cos(way) * u * length, cz + Math.sin(way) * u * length];
      const low = mound(x, z);
      path.push(V(x, Math.max(0.014, low * (1 - sunk) + lift * Math.min(1, 0.4 + low * 4) + tilt * u * length + wild * length * 0.45), z));
    }
    all.add(path, rand.range(0.009, 0.0175) * broad, rand.next(), (p) => THREE.MathUtils.clamp((mound(p.x, p.z) + 0.05 - p.y) / 0.22 + 0.18, 0, 1) * Math.min(1, o.height * 3));
  }
  return all.build();
}

/**
 * Stubble: a length of one row, as it was sown along x. Each plant is a tuft that leans its own way, and has been cut off
 * where the sickle met it.
 */
export function stubble(kit: Kit, plants: number, rand: Rand): THREE.BufferGeometry {
  const all = new Stalks();
  const share = kit.count(100) / 100;
  for (let i = 0; i < plants; i++) {
    const foot = V(((i + rand.range(0.1, 0.9)) / plants - 0.5) * 2.2, 0, rand.near(0, 0.22));
    const [a, lean, high] = [rand.next() * 6.283, rand.range(0.05, 0.38), rand.range(0.85, 1.4)];
    const slant = V(rand.near(0, 0.5), 0, rand.near(0, 0.5));
    const many = Math.max(2, Math.round(rand.range(3.5, 7.5) * share));
    for (let k = 0; k < many; k++) {
      const [b, r] = [rand.next() * 6.283, 0.12 * Math.sqrt(rand.next())];
      const out = V(Math.cos(b) * r, 0, Math.sin(b) * r);
      const top = foot.clone().addScaledVector(out, 1 + 2.6 * high).add(V(Math.cos(a) * lean * high, 0, Math.sin(a) * lean * high));
      // the cut runs at a slant through the tuft; here and there one was trodden down or missed
      const luck = rand.next();
      top.y = luck < 0.12 ? high * rand.range(0.2, 0.55) : luck > 0.96 ? high * 1.35 : high + out.dot(slant) * 4 + rand.near(0, 0.07);
      if (luck < 0.05) top.add(V(Math.cos(b) * 0.8, 0, Math.sin(b) * 0.8));
      all.add([foot.clone().add(out), top], rand.range(0.017, 0.027) / Math.sqrt(share), rand.next(), (p) => 0.75 - 0.75 * Math.min(1, p.y / 0.8));
    }
    // dry leaves still hang on some
    if (rand.next() < 0.7) {
      const from = foot.clone().add(V(Math.cos(a) * lean * 0.5, high * rand.range(0.35, 0.7), Math.sin(a) * lean * 0.5));
      const [way, reach] = [rand.next() * 6.283, rand.range(0.3, 0.75)];
      const out = V(Math.cos(way), 0, Math.sin(way));
      all.add([from, from.clone().addScaledVector(out, reach * 0.6).add(V(0, 0.1, 0)), from.clone().addScaledVector(out, reach).add(V(0, -reach * 0.8, 0))], 0.03, rand.next(), () => 0.15);
    }
  }
  return all.build();
}

/** Straw seen from close by, four units wide, with the shade between the stalks painted in. It repeats. */
function matting(kit: Kit): THREE.CanvasTexture {
  const n = kit.light ? 256 : 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const x = canvas.getContext('2d')!;
  x.fillStyle = '#4d3b1e';
  x.fillRect(0, 0, n, n);
  x.lineCap = 'butt';
  const rand = new Rand(17);
  const many = kit.light ? 1000 : 2300;
  for (let i = 0; i < many; i++) {
    const [px, py, a, half, wide] = [rand.next() * n, rand.next() * n, rand.next() * Math.PI, (rand.range(0.1, 0.62) * n) / 4, rand.range(0.016, 0.030) * (n / 4)];
    const [dx, dy] = [Math.cos(a) * half, Math.sin(a) * half];
    const up = Math.pow(i / many, 0.8); // what comes last lies on top, in the light
    const old = rand.next();
    const tone = (k: number) => {
      const [r, g, b] = old < 0.16 ? [178, 158, 122] : old < 0.28 ? [176, 128, 66] : old > 0.88 ? [238, 219, 172] : [224, 191, 116];
      const v = (0.5 + 0.5 * up) * k * (0.82 + 0.3 * rand.next());
      return `rgb(${Math.min(255, r * v)},${Math.min(255, g * v)},${Math.min(255, b * v)})`;
    };
    const strokes: [number, string, number][] = [[0.9, 'rgba(56,42,20,.55)', 1.2], [0, tone(0.88), 1], [-0.22, tone(1.12), 0.45]];
    for (const [off, colour, w] of strokes) {
      x.strokeStyle = colour;
      x.lineWidth = wide * w;
      for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) {
        const [cx, cy] = [px + ox - Math.sin(a) * off * wide, py + oy + Math.cos(a) * off * wide];
        if (cx < -half - 9 || cx > n + half + 9 || cy < -half - 9 || cy > n + half + 9) continue;
        x.beginPath();
        x.moveTo(cx - dx, cy - dy);
        x.lineTo(cx + dx, cy + dy);
        x.stroke();
      }
    }
  }
  const t = kit.keep(new THREE.CanvasTexture(canvas));
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/**
 * Dry straw, as pale or brown as the one that is painted on the ground. The first number of `aKind` is its seed, the
 * second how grey it has gone. Further off it is lost in the haze together with the ground.
 */
export function threshed(kit: Kit, name: string, shimmer?: THREE.IUniform<number>) {
  const { air, haze } = MOODS.wheat;
  return kit.surface(
    {
      name: `threshed-${name}`,
      thin: shimmer && 0.02,
      uniforms: shimmer ? { uTime: shimmer } : { uMatting: { value: matting(kit) } },
      vertexPars: `attribute vec4 aStalk, aKind; varying vec4 vStalk; varying vec3 vFar; ${shimmer ? 'uniform float uTime;' : ''}`,
      vertex: /* glsl */ `
        vStalk = vec4(aStalk.xyz + vec3(0., 0., aKind.x), aStalk.w);
        vec3 spot = (modelMatrix*instanceMatrix*vec4(transformed, 1.)).xyz;
        vFar = vec3(smoothstep(${air[0].toFixed(1)}, ${air[1].toFixed(1)}, length(spot.xz))*${air[2].toFixed(2)}, aKind.y, 0.);
        ${shimmer ? '// hot air rises between the eye and the field\n transformed.x += .035*smoothstep(.2, 2., position.y)*sin(uTime*2.3 + spot.x*1.7 + position.y*2.6);' : ''}`,
      fragment: /* glsl */ `
        varying vec4 vStalk; varying vec3 vFar; ${shimmer ? '' : 'uniform sampler2D uMatting;'}
        void surf(inout Surf s){
          float id = fract(vStalk.z*7.31), t = vStalk.y;
          vec3 c = mix(vec3(.480,.290,.072), vec3(.760,.545,.205), sqrt(id));
          c = mix(c, vec3(.440,.350,.205), step(.80, fract(id*7.3))*.8 + vFar.y*.6);
          c = mix(c, vec3(.430,.225,.060), step(.86, fract(id*5.1))*.7);
          c = mix(c, vec3(.840,.700,.420), step(.84, fract(id*11.7)));
          float joint = (t-fract(id*31.))*46.;
          c = mix(c, vec3(.300,.165,.050), .7*exp(-joint*joint));
          c *= .92+.16*noise(vec3(t*5., vStalk.x*2., id*50.));
          // little light finds its way down between the stalks
          c *= mix(1., .20, vStalk.w);
          s.rough = .58+.3*vStalk.w;
          s.open = .7*(1.-.75*vStalk.w)*(1.-.5*vFar.x);
          ${shimmer ? '' : 'if(vStalk.x > 1.5){ c = texture2D(uMatting, vQ.xz*.25 + vStalk.z).rgb; s.rough = 1.; }'}
          // in the shade straw is lit by straw, which is not blue like the sky
          vec3 warm = c*vec3(.23,.19,.13)*(1.-.6*vStalk.w);
          s.colour = c*(1.-vFar.x);
          s.through = ${shimmer ? 'c*vec3(.95,.84,.55)*(1.-vFar.x)' : 'vec3(0.)'};
          s.glow = mix(warm, ${rgb(haze)}, vFar.x);
        }`,
    },
    { side: THREE.DoubleSide },
  );
}
