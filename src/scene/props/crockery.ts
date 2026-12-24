import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rgb, type Kit } from './kit';
import { GLSL_FOLIAGE } from './foliage';

type P = [number, number];

/** Points along a smooth curve through the corners given; a corner listed twice stays sharp. */
export function profile(points: P[]): THREE.Vector2[] {
  const curve = new THREE.CatmullRomCurve3(points.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
  return curve.getSpacedPoints(96).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
}

/** Those points of a line that it cannot do without if it is to stay within `slack` of its course. */
function bends(line: THREE.Vector2[], slack: number): number[] {
  const kept: number[] = [];
  const split = (a: number, b: number) => {
    const way = line[b].clone().sub(line[a]);
    const span = way.length() || 1;
    let far = slack;
    let at = 0;
    for (let i = a + 1; i < b; i++) {
      const off = Math.abs(way.cross(line[i].clone().sub(line[a]))) / span;
      if (off > far) [far, at] = [off, i];
    }
    if (at) {
      split(a, at);
      split(at, b);
    } else kept.push(b);
  };
  const last = line.length - 1;
  const parts = 8;
  kept.push(0);
  for (let i = 0; i < parts; i++) split(Math.round((i * last) / parts), Math.round(((i + 1) * last) / parts));
  return kept;
}

/**
 * Turns a profile (from the foot up the outside, over the rim, down to the middle) into a
 * pot. `aRound` holds the angle and the place along the profile, 0…1. Hand-thrown things
 * are never quite round: `wobble` is how far off, as a fraction.
 */
export function turned(kit: Kit, line: THREE.Vector2[], wobble: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const round: number[] = [];
  const index: number[] = [];
  const top = Math.max(...line.map((p) => p.y));
  const sides = kit.fine(112);
  const rows = bends(line, { low: 0.005, mid: 0.002, high: 0.001 }[kit.quality]);
  rows.forEach((row, i) => {
    const p = line[row];
    for (let j = 0; j <= sides; j++) {
      const a = ((j % sides) / sides) * Math.PI * 2;
      const k = 1 + wobble * (Math.sin(2 * a + 0.7) + 0.6 * Math.sin(3 * a + 2.1)) * (p.y / top);
      const y = p.y + wobble * 0.9 * top * Math.sin(a + 1.1) * Math.pow(p.y / top, 2);
      pos.push(Math.cos(a) * p.x * k, y, Math.sin(a) * p.x * k);
      round.push((j / sides) * Math.PI * 2, row / (line.length - 1));
      if (i && j) {
        const n = sides + 1;
        const q = i * n + j;
        index.push(q - 1 - n, q - 1, q - n, q - n, q - 1, q);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRound', new THREE.Float32BufferAttribute(round, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // The seam's two edges each saw only one side.
  const normal = g.attributes.normal;
  const v = new THREE.Vector3();
  for (let i = 0; i < rows.length; i++) {
    const [a, b] = [i * (sides + 1), i * (sides + 1) + sides];
    v.fromBufferAttribute(normal, a).add(new THREE.Vector3().fromBufferAttribute(normal, b)).normalize();
    for (const k of [a, b]) normal.setXYZ(k, v.x, v.y, v.z);
  }
  return g;
}

/** Strokes of a loaded brush running round a pot while it turns on the wheel. */
const BRUSH = /* glsl */ `
float band(float at, float middle, float half_, float a, float seed){
  float w = half_*(.82+.36*noise(vec3(cos(a)*1.7, sin(a)*1.7, seed)));
  float m = middle + half_*.5*(noise(vec3(cos(a)*1.1, sin(a)*1.1, seed+5.))-.5);
  float edge = .3*half_ + .009*noise(vec3(a*22., at*60., seed));
  return 1.-smoothstep(w-edge, w+edge*.4, abs(at-m));
}
// cobalt is thin where the brush was dry and runs dark where it was full
float load(float at, float a, float seed){
  float hairs = noise(vec3(cos(a)*3., at*95., sin(a)*3.+seed));
  float along = noise(vec3(cos(a)*1.3+seed, sin(a)*1.3, 2.));
  float lap = smoothstep(.22,.0, abs(a-4.1));
  return .35 + .75*along + .45*(hairs-.5) + .55*lap;
}
`;

const BOWL_R = 1.45;
const BOWL: P[] = [
  [0, 0.12], [0.42, 0.115], [0.5, 0.09], [0.53, 0.012], [0.53, 0], [0.64, 0], [0.645, 0.012], [0.63, 0.13], [0.68, 0.18],
  [0.95, 0.335], [1.17, 0.57], [1.31, 0.82], [1.4, 1.02], [BOWL_R, 1.115], [1.452, 1.135], [1.435, 1.15], [1.41, 1.135],
  [1.35, 1.02], [1.255, 0.82], [1.11, 0.59], [0.9, 0.38], [0.66, 0.265], [0.36, 0.215], [0, 0.2],
];
const TEA = 0.74;

/** Coarse white-glazed tea bowl with a brushed blue ring, on a bare stoneware foot. */
export function bowl(kit: Kit, dust: string) {
  const line = profile(BOWL);
  const g = kit.keep(turned(kit, line, 0.005));
  const glaze = /* glsl */ `
    ${BRUSH}
    // colour of the fired bowl at angle a, height y and distance r from the axis
    vec3 fired(float a, float y, float r, bool inside, vec3 q, out float bare){
      float n = fbm(q*2.3+4.), f = noise(q*34.);
      vec3 body = mix(${rgb('#7d5f45')}, ${rgb('#4e3a2c')}, fbm(q*7.)) * (.8+.4*f);
      // grey-white glaze over a grey body, a little green where it lies thick
      vec3 c = mix(${rgb('#d6d3c6')}, ${rgb('#c3c4b8')}, n);
      float thick = inside ? smoothstep(.95,.35,r) : smoothstep(.42,.17,y);
      c = mix(c, ${rgb('#aeb8a9')}, .55*thick);
      float ring = inside ? band(y, .985, .036, a, 3.)*load(y, a, 3.) + .75*band(y, .905, .011, a, 8.)*load(y, a, 8.)
                          : band(y, .93, .05, a, 1.)*load(y, a, 1.) + .8*band(y, .82, .013, a, 6.)*load(y, a, 6.) + .7*band(y, .3, .013, a, 9.)*load(y, a, 9.);
      c *= exp(-ring*vec3(2.5, 1.75, .72));
      // iron specks and pinholes
      vec3 cell = floor(q*11.); float h = hash3(cell+3.);
      float speck = step(.9, h)*smoothstep(.16*fract(h*37.)+.05, .02, length(fract(q*11.)-.5-.5*(vec3(hash3(cell+1.), hash3(cell+2.), hash3(cell+5.))-.5)));
      c = mix(c, ${rgb('#4a3322')}, .75*speck);
      float rim = smoothstep(1.112, 1.142, y);
      c = mix(c, ${rgb('#8d6f52')}, .8*rim*(.6+.6*f));
      float line_ = .165 + .035*noise(vec3(cos(a)*2., sin(a)*2., 7.)) + .02*noise(vec3(a*9., 1., 1.));
      bare = inside ? 0. : 1.-smoothstep(-.006,.006, y-line_);
      if(inside) c = mix(c, ${rgb('#9c8a74')}, .55*smoothstep(.02,.0, abs(r-.6)-.03-.02*n)*(.7+.3*f));
      // two chips on the rim
      for(int i=0;i<2;i++){
        float at = i==0 ? 2.35 : 5.6; float size = i==0 ? .085 : .05;
        vec2 d = vec2((a-at)*1.43, (y-1.145)*1.25);
        bare = max(bare, smoothstep(.012, -.012, length(d) - size*(.75+.6*noise(vec3(a*30., y*30., 2.)))));
      }
      return mix(c, body, bare);
    }`;
  const clay = kit.surface(
    {
      name: 'bowl',
      relief: !kit.light,
      vertexPars: 'attribute vec2 aRound; varying vec2 vRound;',
      vertex: 'vRound = aRound;',
      fragment: /* glsl */ `
        varying vec2 vRound;
        ${glaze}
        float relief(vec3 q){
          float a = atan(q.z, q.x);
          float turns = sin(6.2832*(q.y*8. + a/6.2832 + .4*noise(q*1.5)));
          return .0016*turns*seen(8.*fwidth(q.y)) + .005*noise(q*3.) + .0012*noise(q*21.);
        }
        void surf(inout Surf s){
          float a = atan(vQ.z, vQ.x); if(a<0.) a += 6.2832;
          bool inside = vRound.y > .575;
          float r = length(vQ.xz), bare;
          vec3 c = fired(a, vQ.y, r, inside, vQ, bare);
          float dusty = inside ? 0. : smoothstep(.5,.0,vQ.y)*.55*smoothstep(.3,.7,fbm(vQ*4.));
          s.colour = mix(c, ${rgb(dust)}, dusty);
          s.rough = mix(.1 + .12*fbm(vQ*5.), .92, max(bare, dusty*.9));
          s.open = inside ? mix(.62, 1., smoothstep(.3, 1.12, vQ.y)) : mix(.45, 1., smoothstep(.0,.5,vQ.y));
        }`,
    },
  );
  const group = new THREE.Group();
  group.add(kit.mesh(g, clay));

  // The inside of the bowl as a table, so that the tea can show what lies under it.
  const inner = line.slice(Math.round(line.length * 0.6)).reverse();
  const depth = (r: number) => {
    const i = Math.max(1, inner.findIndex((p) => p.x >= r));
    return THREE.MathUtils.lerp(inner[i - 1].y, inner[i].y, (r - inner[i - 1].x) / (inner[i].x - inner[i - 1].x || 1));
  };
  const reach = inner.find((p) => p.y >= TEA)!.x + 0.004;
  const tea = kit.keep(new THREE.CircleGeometry(reach, kit.fine(72)).rotateX(-Math.PI / 2));
  const floor = Array.from({ length: 12 }, (_, i) => depth((i / 11) * reach).toFixed(4));
  const liquid = kit.surface(
    {
      name: 'tea',
      relief: !kit.light,
      vertex: 'vQ = position;',
      fragment: /* glsl */ `
        ${glaze}
        const float LEVEL = ${TEA.toFixed(3)}, REACH = ${reach.toFixed(3)};
        float floorAt(float r){
          float f[12]; ${floor.map((v, i) => `f[${i}]=${v};`).join(' ')}
          float x = clamp(r/REACH, 0., .999)*11.; int i = int(x); return mix(f[i], f[i+1], x-float(i));
        }
        ${GLSL_FOLIAGE}
        // the surface climbs the wall a little
        float relief(vec3 q){ float e = REACH-length(q.xz); return .03*exp(-e/.022) + .0006*noise(q*2.2); }
        void surf(inout Surf s){
          // follow the bent sight line down to the glaze
          vec3 view = toEye(vViewPosition);
          vec3 down = refract(-view, vec3(0.,1.,0.), .75);
          vec2 p = vQ.xz; float d = LEVEL-floorAt(length(p));
          for(int i=0;i<3;i++){ vec2 b = vQ.xz + down.xz/-down.y*d; d = LEVEL-floorAt(min(length(b), REACH)); p = b; }
          float r = min(length(p), REACH), bare; p = normalize(p+1e-5)*r;
          float a = atan(p.y, p.x); if(a<0.) a += 6.2832;
          vec3 c = fired(a, LEVEL-d, r, true, vec3(p.x, LEVEL-d, p.y), bare);
          // broken leaves settled on the bottom
          float leaf = 0.;
          for(int i=0;i<9;i++){
            float k = float(i); vec2 at = (hash22(vec2(k, 3.))-.5)*1.15; float t = hash1(k+8.)*6.28;
            vec2 e = mat2(cos(t), -sin(t), sin(t), cos(t))*(p-at); e.y += .5*e.x*e.x*(hash1(k)-.5)*9.;
            leaf = max(leaf, smoothstep(.018, -.01, length(e*vec2(.33+.3*hash1(k+4.), 1.)) - .035));
          }
          c = mix(c, ${rgb('#3b2712')}, .85*leaf);
          float path = d/-down.y*2.;
          s.colour = c*exp(-path*vec3(.72, 1.65, 4.))*.92;
          s.rough = .06;
          s.open = .8;
          float h = relief(vQ);
          vec3 n = normalize(vec3(h-relief(vQ+vec3(.004,0.,0.)), .004, h-relief(vQ+vec3(0.,0.,.004))));
          vec3 up = reflect(-view, n);
          float mirror = .02 + .98*pow(1.-saturate(dot(view, n)), 5.);
          s.glow = mirror*overhead(up, vQ.xz, vec3(.66,.7,.72));
        }`,
    },
  );
  const surface = kit.mesh(tea, liquid);
  surface.position.y = TEA;
  surface.castShadow = false;
  group.add(surface);
  return { object: group, radius: BOWL_R, foot: 0.64 };
}

const MUG_R = 0.78;
const MUG_H = 1.5;
const MUG: P[] = [
  [0, 0.05], [0.6, 0.045], [0.66, 0.012], [0.68, 0], [0.71, 0.008], [0.745, 0.05], [0.752, 0.11], [0.765, 0.6], [0.772, 1.1], [MUG_R, 1.43],
  [0.805, 1.462], [0.812, 1.492], [0.795, 1.515], [0.768, 1.508], [0.755, 1.475], [0.752, 1.43], [0.742, 0.9], [0.728, 0.2], [0.7, 0.09], [0.62, 0.062], [0, 0.06],
];

/** A strap of pressed sheet steel, bent into the ear of a mug. Its ends lie flat on the wall, where they are welded. */
function ear(kit: Kit): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    ([[0.755, 0.96], [0.783, 1.03], [0.788, 1.12], [0.82, 1.21], [0.91, 1.265], [1.03, 1.265], [1.18, 1.19], [1.28, 1.05], [1.3, 0.86], [1.23, 0.66], [1.08, 0.5], [0.93, 0.42], [0.83, 0.36], [0.779, 0.27], [0.768, 0.18], [0.74, 0.11]] as P[]).map(([x, y]) => new THREE.Vector3(x, y, 0)),
    false,
    'centripetal',
  );
  const steps = kit.fine(60);
  const sides = kit.fine(14);
  const pos: number[] = [];
  const round: number[] = [];
  const index: number[] = [];
  const frames = curve.computeFrenetFrames(steps);
  for (let i = 0; i <= steps; i++) {
    const p = curve.getPointAt(i / steps);
    const t = frames.tangents[i];
    const end = Math.min(i, steps - i) / steps;
    const wide = (0.112 + 0.03 * Math.exp(-end * 14)) * Math.sqrt(1 - Math.max(0, 1 - end / 0.035) ** 2);
    const bent = 1 - THREE.MathUtils.smoothstep(p.x, 0.8, 1);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const w = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.75) * wide;
      const h = Math.sin(a) * 0.036;
      const [x, y] = [p.x + t.y * h, p.y - t.x * h];
      pos.push(THREE.MathUtils.lerp(x, x * Math.cos(w / x), bent), y, THREE.MathUtils.lerp(w, x * Math.sin(w / x), bent));
      round.push(-1 - i / steps, j / sides);
      if (i && j) {
        const n = sides + 1;
        const q = i * n + j;
        index.push(q - 1 - n, q - n, q - 1, q - n, q, q - 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRound', new THREE.Float32BufferAttribute(round, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** White enamelled mug with a blue rim, knocked about for thirty years. */
export function mug(kit: Kit, dust: string) {
  const [wall, handle] = [turned(kit, profile(MUG), 0.0015), ear(kit)];
  const body = kit.keep(mergeGeometries([wall, handle])!);
  wall.dispose();
  handle.dispose();
  const enamel = kit.surface(
    {
      name: 'enamel',
      relief: !kit.light,
      vertexPars: 'attribute vec2 aRound; varying vec2 vRound;',
      vertex: 'vRound = aRound;',
      fragment: /* glsl */ `
        varying vec2 vRound;
        const float H = ${MUG_H.toFixed(3)};
        // Where the enamel has been knocked off: 1 on bare steel, falling off through the edge of the chip.
        float chipped(vec3 q){
          float n = fbm(q*9.) - .5, c = 0.;
          vec3 at[7]; float r[7];
          at[0]=vec3(.33,H,.74); r[0]=.10; at[1]=vec3(-.62,H,.5); r[1]=.055; at[2]=vec3(.78,.03,.12); r[2]=.12;
          at[3]=vec3(-.25,.02,.74); r[3]=.10; at[4]=vec3(.5,.62,.58); r[4]=.075; at[5]=vec3(-.5,H,-.62); r[5]=.09; at[6]=vec3(1.3,.86,.12); r[6]=.07;
          for(int i=0;i<7;i++) c = max(c, 1.-length(q-at[i])/(r[i]*(1.+1.5*n)));
          return c;
        }
        float relief(vec3 q){
          float c = chipped(q);
          float dents = .010*noise(q*2.2+3.) + .0016*noise(q*16.);
          return dents - .010*smoothstep(.0,.12,c) + .0022*noise(q*60.)*smoothstep(.1,.2,c);
        }
        void surf(inout Surf s){
          bool strap = vRound.x < 0., inside = !strap && vRound.y > .585;
          float a = atan(vQ.z, vQ.x), n = fbm(vQ*3.), f = noise(vQ*42.);
          vec3 c = mix(${rgb('#eef1ee')}, ${rgb('#dee0d8')}, n);
          // blue dip along the rim, thin where it ran out
          float edge = strap ? 0. : 1.-smoothstep(-.012, .012, H-.075-vQ.y + .012*(noise(vec3(cos(a)*3., sin(a)*3., 1.))-.5));
          c = mix(c, mix(${rgb('#1f3f86')}, ${rgb('#2c57a6')}, n), edge);
          if(inside){
            // years of tea: rings where it stood, darker towards the bottom
            float y = vQ.y + .03*noise(vec3(cos(a)*2., sin(a)*2., 1.));
            float stain = .34*smoothstep(1.02,.94,y) + .3*smoothstep(.05,.0,abs(y-.96))*(.5+n) + .4*smoothstep(.7,.1,y);
            c *= exp(-stain*vec3(.55,1.05,1.9));
          }
          float chip = chipped(vQ);
          float rust = smoothstep(-.55,.05,chip)*(.45+.55*noise(vec3(vQ.xz*14., vQ.y*3.)));
          c = mix(c, c*vec3(.80,.55,.34), .55*rust);
          c = mix(c, ${rgb('#20242c')}, smoothstep(.0,.06,chip));
          vec3 steel = mix(${rgb('#2a211c')}, ${rgb('#7a4526')}, smoothstep(.35,.7,fbm(vQ*14.)));
          c = mix(c, steel, smoothstep(.13,.22,chip));
          float worn = smoothstep(.13,.22,chip);
          // grey scuffs and grime round the foot and under the rim
          float grime = smoothstep(.45,.0,vQ.y)*smoothstep(.35,.75,fbm(vQ*5.+2.));
          c = mix(c, ${rgb(dust)}, inside ? 0. : .6*grime);
          s.colour = c*(.95+.08*f);
          s.rough = mix(.13+.12*n, .85, max(worn, inside ? 0. : .8*grime));
          s.open = inside ? mix(.28, 1., smoothstep(.1, H, vQ.y)) : mix(.5, 1., smoothstep(0.,.4,vQ.y));
        }`,
    },
  );
  return { object: kit.mesh(body, enamel), radius: 0.85, foot: 0.72 };
}
