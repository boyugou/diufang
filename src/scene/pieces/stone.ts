import * as THREE from 'three';
import type { Quality } from '../types';
import { axis, drift, pick, spin, tint } from './dress';
import { Form, sphere, type Corner, type Traits, type Vec } from './form';
import { between, random, type Rng } from './random';
import { rough, type Solid } from './solid';
import type { Kind } from './surface';

const TAU = Math.PI * 2;
const { clamp, smoothstep } = THREE.MathUtils;

/** River pebbles: a block with a dozen worn faces, rolled until every edge is gone. */
function pebble(r: Rng, n: number, noise: Solid['at']) {
  const form = new Form();
  const { dirs, faces } = sphere(n);
  const count = 12 + Math.floor(r() * 5);
  const planes = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const a = i * 2.39996 + r() * 0.9;
    const s = Math.sqrt(1 - y * y);
    const v = new THREE.Vector3(Math.cos(a) * s, y + between(r, -0.25, 0.25), Math.sin(a) * s);
    v.setLength(1 / between(r, 0.84, 1.1)).toArray(planes, i * 3);
  }
  const worn = between(r, 4, 6.5);
  const size = [between(r, 0.27, 0.33), between(r, 0.155, 0.2), between(r, 0.225, 0.27)];
  const [ox, oy, oz] = [r(), r(), r()];
  for (const [x, y, z] of dirs) {
    let sum = 0;
    for (let i = 0; i < planes.length; i += 3) {
      const k = planes[i] * x + planes[i + 1] * y + planes[i + 2] * z;
      if (k > 0) sum += k ** worn;
    }
    const l = sum ** (-1 / worn) * (1 + 0.05 * noise(ox + x * 0.3, oy + y * 0.3, oz + z * 0.3) + 0.012 * noise(x + ox, y + oy, z + oz));
    form.vertex(x * l * size[0], y * l * size[1], z * l * size[2]);
  }
  for (let i = 0; i < faces.length; i += 3) form.tri(faces[i], faces[i + 1], faces[i + 2]);
  return form.settle(new THREE.Vector3(1, 0, 0));
}

// What the Wei carries out of the Qinling. The greys are plain, because the sky makes them blue.
const ROCKS = [
  { body: '#84878a', pale: '#9a9c9d', dark: '#6f7376', veins: 2, speckle: 0, bands: 0, rust: 0.1 }, // limestone
  { body: '#6e6f70', pale: '#808182', dark: '#5b5c5d', veins: 1, speckle: 0, bands: 0.15, rust: 0.2 }, // slate
  { body: '#a39f99', pale: '#c2bdb4', dark: '#827e79', veins: 0, speckle: 1, bands: 0, rust: 0.15 }, // granite
  { body: '#b2aca1', pale: '#c6c0b5', dark: '#9c968b', veins: 0, speckle: 0.06, bands: 0.08, rust: 0.6 }, // quartzite
  { body: '#88898a', pale: '#a8a8a5', dark: '#67696b', veins: 1, speckle: 0.1, bands: 1, rust: 0.1 }, // gneiss
  { body: '#7a7d77', pale: '#91948c', dark: '#656863', veins: 1, speckle: 0.05, bands: 0.4, rust: 0.2 }, // green schist
];

const PEBBLE = /* glsl */ `
uniform mat3 uFrame;
uniform vec3 uBody, uPale, uDark;
uniform vec4 uVeins[3];   // plane and offset
uniform vec4 uRock;       // speckle, banding, vein width, rust
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 q = uFrame*p + uShift;
  vec4 a = grain(q, vec3(.75), 0.);
  vec4 b = grain(q, vec3(3.1), .37);
  vec4 c = fleck(q, vec3(3.3), .71);
  vec4 d = FROM_MID(fleck(q, vec3(8.7), .13));
  vec4 e = ONLY_HIGH(fleck(q, vec3(21.), .47));
  float tone = a.w + .3*b.w + .3*c.w;
  vec3 col = mix(uBody, uPale, smoothstep(-.05, .35, tone));
  col = mix(col, uDark, smoothstep(.0, .35, -tone));
  // beds of light and dark
  float bed = sin(dot(uFrame[0], p)*52. + a.w*12. + b.w*4.);
  col = mix(col, mix(uDark, uPale, smoothstep(-.5, .6, bed + 1.6*c.w)), .65*uRock.y);
  col = mix(col, col*vec3(1.16, .93, .66), uRock.w*smoothstep(.02, .26, a.w - .4*b.w));
  // pale feldspar in grey quartz, and flakes of mica
  col = mix(col, mix(uDark, uPale*1.12, smoothstep(-.12, .16, c.w + .4*d.w + .3*b.w)), .8*uRock.x);
  col = mix(col, uDark*.22, smoothstep(.02, .2, uRock.x)*smoothstep(.17, .24, .75*d.w - .6*c.w + .35*b.w - .06*(1. - uRock.x)));
  // quartz veins
  float vein = 0.;
  for(int i=0;i<3;i++){
    float off = dot(uVeins[i].xyz, p) - uVeins[i].w + .12*a.w + .03*b.w + .006*c.w;
    float w = uRock.z*max(0., .55 + 3.6*a.w + 2.*b.w);
    vein = max(vein, (1. - smoothstep(w*.4, w + .002, abs(off)))*smoothstep(0., .003, w));
  }
  col = mix(col, vec3(.62, .60, .56)*(.95 + .5*c.w + .4*d.w), vein*.85);
  col *= 1. + .10*b.w + .35*c.w + .7*d.w + .7*e.w;
  // pale bruises where stones knocked together, pores, and hollows that keep dry silt
  float knock = smoothstep(.20, .28, c.w + .5*d.w - .5*b.w)*(1. - vein);
  float pore = smoothstep(.22, .34, -.9*d.w - .3*c.w - .4*e.w)*(1. - .7*vein);
  float pit = smoothstep(.14, .30, -c.w - .6*b.w)*(1. - .8*vein);
  col = mix(col, vec3(.40, .355, .29), pit*.22);
  col *= (1. + .22*knock)*(1. - .22*pore);
  s.colour = col;
  s.hollow = clamp(.2 - .4*b.w - .4*c.w - .4*d.w + .5*pore, 0., 1.);
  s.rough = clamp(mix(.55, .95, s.hollow) - .10*vein + .15*knock, .3, 1.);
  s.slope = (a.xyz*.010 + b.xyz*.0034 + c.xyz*(.0012 + .0016*pit) + d.xyz*(.0007 + .0010*pore) + e.xyz*.00022)*uFrame;
}`;

export function pebbles(q: Quality): Kind {
  const n = { low: 4, mid: 7, high: 12 }[q];
  return {
    name: 'pebble',
    shapes: 13,
    shape: (i) => pebble(random(100 + i), n, rough(q).at),
    glsl: PEBBLE,
    matte: true,
    dress(seed) {
      const r = random(seed * 7 + 1);
      const rock = pick(seed, ROCKS);
      return {
        uFrame: { value: spin(r) },
        uShift: { value: drift(r) },
        uBody: { value: tint(r, rock.body) },
        uPale: { value: tint(r, rock.pale) },
        uDark: { value: tint(r, rock.dark) },
        uVeins: {
          value: Array.from({ length: 3 }, (_, i) => {
            const v = axis(r);
            return new THREE.Vector4(v.x, v.y, v.z, i < rock.veins ? between(r, -0.14, 0.14) : 9);
          }),
        },
        uRock: { value: new THREE.Vector4(rock.speckle, rock.bands, between(r, 0.006, 0.014), rock.rust * r() * 2) },
      };
    },
  };
}

const SQUARE = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
type Place = (out: number, y: number, z: number) => Vec;

/**
 * Wood tears along its fibres, so a snapped end is a sheaf of slivers of different lengths,
 * with one side torn out longest. `place` maps from the end's own frame, and `bark` gives how
 * far the bark is from the middle all the way round, so that the wood stays inside it.
 */
function snap(form: Form, r: Rng, place: Place, bark: number[], count: number, reach: number, lean: number) {
  const o = r() * 9;
  const sides = bark.length;
  const radius = (bark.reduce((a, b) => a + b) / sides) * 0.9;
  const corner = (out: number, y: number, z: number, hollow: number): Corner => ({
    at: place(out, y, z),
    traits: [1, hollow, 0, Math.hypot(y, z) / radius],
    solid: [out + o, y + o, z],
  });
  // the bare wood below the break, where the bark has torn back
  const hoop = (out: number, k: number, hollow: number) => bark.map((d, i) => corner(out, Math.cos((i / sides) * TAU) * d * k, Math.sin((i / sides) * TAU) * d * k, hollow));
  const inside = place(-radius, 0, 0);
  const [low, high, pith] = [hoop(-0.05, 0.84, 0.9), hoop(0, 0.9, 0.35), corner(-0.004, 0, 0, 0.9)];
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    form.facet(inside, low[i], low[j], high[j], high[i]);
    form.facet(inside, pith, high[i], high[j]);
  }
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + between(r, -0.3, 0.3);
    const d = Math.sqrt((i + 0.4) / count) * radius * 0.8;
    const [y, z] = [Math.cos(a) * d, Math.sin(a) * d];
    const far = Math.max(0, Math.cos(a - lean)) * (d / radius);
    // most slabs break off blunt and slanting, a few run out to a point
    const sharp = r() < 0.2 + 0.5 * far;
    const tall = radius * between(r, 0.05, 0.45) + reach * far * between(r, 0.5, 1.3) + (sharp ? radius * between(r, 0.15, 0.55) : 0);
    const wide = (radius * between(r, 1.15, 1.5)) / Math.sqrt(count);
    const deep = (radius * between(r, 0.8, 1.1)) / Math.sqrt(count);
    const keep = sharp ? between(r, 0.02, 0.2) : between(r, 0.6, 0.95);
    // they come away along the growth rings
    const roll = a + Math.PI / 2 + between(r, -0.5, 0.5);
    const [cy, cz] = [Math.cos(roll), Math.sin(roll)];
    const skew = sharp ? between(r, -0.6, 0.6) : between(r, -0.1, 0.1);
    const slant = [between(r, -0.35, 0.35), between(r, -0.3, 0.3)];
    const ring = (top: boolean) =>
      SQUARE.map(([u, v]) => {
        const k = top ? keep : 1;
        const [du, dv] = [(u * k + (top ? skew : 0)) * wide, v * k * deep];
        const out = top ? Math.max(0.002, tall + (sharp ? 0.4 : 1) * (u * slant[0] + v * slant[1]) * radius) : -0.012;
        return corner(out, y + cy * du - cz * dv, z + cz * du + cy * dv, top ? 0 : 0.85);
      });
    const [foot, top] = [ring(false), ring(true)];
    const core = place(tall * 0.3, y, z);
    for (let k = 0; k < 4; k++) {
      const l = (k + 1) % 4;
      form.facet(core, foot[k], foot[l], top[l], top[k]);
    }
    form.facet(core, top[0], top[1], top[2], top[3]);
  }
}

/** A twig lies along x. Traits: 0 bark … 1 wood, hollow, bud scar, distance from the pith. */
function twig(r: Rng, around: number, rings: number, slivers: number, noise: Solid['at']) {
  const form = new Form();
  const length = between(r, 0.49, 0.54);
  const thick = between(r, 0.069, 0.079);
  const taper = between(r, 0.05, 0.17);
  const arc = between(r, -0.035, 0.035);
  const [o1, o2, turn] = [r(), r(), r() * TAU];
  // how it splintered, which is worked out in more detail at better quality
  const chance = random(r() * 1e6);
  // It grew a little sideways at each bud, first to one side, then to the other.
  const first = between(r, 0.2, 0.38);
  const buds = [first, first + between(r, 0.28, 0.42)].map((t, i) => ({ t, a: turn + i * Math.PI, kink: between(r, 0.05, 0.16) * (i ? 1 : -1) }));

  const centre = (t: number) => {
    let side = arc * 4 * t * (1 - t);
    for (const b of buds) side += b.kink * (Math.sqrt((t - b.t) ** 2 + 0.0015) - Math.abs(t - 0.5) * 0.2) * length;
    return [(t - 0.5) * length, side * Math.cos(turn) + 0.012 * Math.sin(t * 5 + o1 * 6), side * Math.sin(turn)] as const;
  };
  // round the twig: its lumps, and at each bud how much it bulges and where the scar is
  const rays = Array.from({ length: around }, (_, i) => {
    const a = (i / around) * TAU;
    const facing = buds.map((b) => Math.cos(a - b.a));
    return { a, c: Math.cos(a), s: Math.sin(a), bulge: facing.map((f) => 0.07 + 0.3 * Math.max(0, f) ** 3), scar: facing.map((f) => smoothstep(f, 0.5, 0.95)) };
  });

  // It comes to rest with its bends flat on the ground and this side up. Both ends have torn on that
  // side, one of them far along the twig, so that pale wood always shows.
  const top = turn + (Math.sin(turn) < 0 ? 0.5 : -0.5) * Math.PI;
  const far = r() < 0.5 ? -1 : 1;
  const ends = [-1, 1].map((sign) => {
    const lean = top + between(r, -0.8, 0.8) * (sign === far ? 0.5 : 1);
    const reach = between(r, 0.035, 0.08);
    // behind the longest sliver the bark has come away in a strip
    const [long, wide] = sign === far ? [between(r, 0.28, 0.4), between(r, 0.85, 1.15)] : [between(r, 0.06, 0.14), between(r, 0.8, 1.3)];
    let step = 0;
    const edge = rays.map(({ a }) => {
      const near = Math.max(0, Math.cos(a - lean));
      if (chance() < 0.6) step = chance() < 0.2 ? between(chance, -0.005, 0.012) : -0.034 * chance() ** 1.6;
      return { jag: step + reach * 0.35 * near * near, bare: 0.5 + wide - Math.acos(Math.cos(a - lean)) };
    });
    return { sign, lean, reach, edge, tear: wide / long };
  });

  const rows: number[][] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const [x, y, z] = centre(t);
    const near = i < rings / 2 ? ends[0] : ends[1];
    const last = 1 - smoothstep(Math.min(t, 1 - t), 0, 0.1);
    const away = buds.map((b) => ((t - b.t) * length) ** 2);
    const [swell, mark] = [away.map((d) => Math.exp(-d / 0.0007)), away.map((d) => Math.exp(-d / 0.0004))];
    const tear = ends.map((e) => e.tear * length * (e.sign < 0 ? t : 1 - t));
    rows.push(
      rays.map(({ c, s, bulge, scar }, k) => {
        const bare = clamp(Math.max(ends[0].edge[k].bare - tear[0], ends[1].edge[k].bare - tear[1]), 0, 1);
        const lumps = 0.2 * noise(o1 + t * 0.3, c * 0.25, s * 0.25 + o2) + 0.09 * noise(o2 + t * 0.55, c * 0.9, s * 0.9);
        const rad = thick * (1 - taper * t) * (1 + swell[0] * bulge[0] + swell[1] * bulge[1] + lumps) * (1 - 0.06 * bare + (last === 1 ? 0.05 * chance() : 0));
        const out = x + near.sign * near.edge[k].jag * last;
        return form.vertex(out, y + c * rad, z + s * rad, [bare, 0, Math.max(mark[0] * scar[0], mark[1] * scar[1]) * (1 - bare), 1], [out, c * rad, s * rad]);
      }),
    );
  }
  const round = (a: number[], b: number[]) => a.forEach((_, k) => form.quad(a[k], a[(k + 1) % around], b[(k + 1) % around], b[k]));
  for (let i = 0; i < rings; i++) round(rows[i], rows[i + 1]);

  for (const e of ends) {
    const t = e.sign < 0 ? 0 : 1;
    const [x, y, z] = centre(t);
    const place: Place = (out, u, v) => [x + out * e.sign, y + u, z + v];
    const edge = rows[t * rings];
    // the torn edge of the bark, seen from inside
    const lip = (inner: number, traits: Traits) =>
      edge.map((i) => {
        const [bx, by, bz] = [form.at[i * 3], form.at[i * 3 + 1], form.at[i * 3 + 2]];
        return form.vertex(inner ? bx - e.sign * 0.012 : bx, y + (by - y) * (1 - inner), z + (bz - z) * (1 - inner), traits);
      });
    const [rim, throat] = [lip(0, [0.5, 0.2, 0, 1]), lip(0.1, [0.5, 1, 0, 0.9])];
    if (t) round(rim, throat);
    else round(throat, rim);
    snap(form, chance, place, edge.map((i) => Math.hypot(form.at[i * 3 + 1] - y, form.at[i * 3 + 2] - z)), slivers, e.reach, e.lean);
  }

  if (r() < 0.7) {
    const b = buds[r() < 0.5 ? 0 : 1];
    const [x, y, z] = centre(b.t);
    const [cy, cz] = [Math.cos(b.a), Math.sin(b.a)];
    const [fore, up] = [between(r, 0.45, 0.8), 0.75];
    const long = thick + between(r, 0.035, 0.085);
    const slim = between(r, 0.4, 0.52) * thick;
    const place: Place = (s, u, v) => [x + s * fore + u * up, y + (s * up - u * fore) * cy + v * cz, z + (s * up - u * fore) * cz - v * cy];
    const steps = around < 12 ? 2 : 4;
    const n = Math.round(around / 2);
    const shoot = Array.from({ length: steps + 1 }, (_, i) => {
      const s = (i / steps) * long;
      return Array.from({ length: n }, (_, k) => {
        const a = (k / n) * TAU;
        const rad = slim * (1 + 0.5 * (1 - i / steps) ** 2 + 0.12 * noise(o2 + i * 0.1, Math.cos(a) * 0.3, Math.sin(a) * 0.3));
        const [u, v] = [Math.cos(a) * rad, Math.sin(a) * rad];
        const end = i === steps ? between(chance, -0.008, 0.008) : 0;
        return form.vertex(...place(s + end, u, v), [0, 1 - smoothstep(s, 0.045, 0.075), 0, 1], [s, u, v]);
      });
    });
    for (let i = 0; i < steps; i++) for (let k = 0; k < n; k++) form.quad(shoot[i][k], shoot[i][(k + 1) % n], shoot[i + 1][(k + 1) % n], shoot[i + 1][k]);
    snap(form, chance, (out, u, v) => place(long + out, u, v), Array.from({ length: n }, () => slim * 0.95), Math.ceil(slivers / 2.5), 0.015, r() * TAU);
  }
  return form.settle(new THREE.Vector3(1, 0, 0));
}

// The bark is darker than sunlit earth and the bare wood paler than earth in shade, so a twig stands
// out in either light.
const BARKS = [
  { bark: '#8f7161', pale: '#b89d88', wood: '#efd9ae' }, // jujube
  { bark: '#8a7e70', pale: '#b5a998', wood: '#ecdab4' }, // locust
  { bark: '#868067', pale: '#b0a88b', wood: '#eedcb0' }, // pagoda tree
];

const TWIG = /* glsl */ `
uniform vec3 uBark, uPale, uWood;
float hash1(vec2 p){ p = fract(p*vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x*p.y); }
void skin(inout Skin s, vec3 p, vec3 n){
  vec3 q = p + uShift;
  vec4 a = grain(q, vec3(.8, 5.5, 5.5), 0.);
  vec4 b = grain(q, vec3(2.6, 15., 15.), .4);
  vec4 c = FROM_MID(fleck(q, vec3(2.2, 11., 11.), .7));
  vec4 d = ONLY_HIGH(fleck(q, vec3(6.5, 24., 24.), .2));
  // the bark splits lengthwise into long plates
  vec4 split = crease(a + .45*b + .24*c + .08*d, .05 + .10*max(0., b.w + .12));
  vec4 fine = crease(b + .5*c + .2*d, .08);
  vec3 bark = mix(uBark, uPale, .75*smoothstep(-.12, .34, a.w + .6*b.w + .35*c.w));
  bark = mix(bark, uBark*.36, .8*split.w);
  bark = mix(bark, uBark*.55, .4*fine.w);
  bark *= 1. + .6*c.w + 1.5*d.w;
  vec3 slope = split.xyz*.0020 + fine.xyz*.0007 + a.xyz*.004 + c.xyz*.0013 + d.xyz*.0009;
  // corky warts
  float turn = atan(p.z, p.y);
  vec2 cell = vec2(p.x*24. + uShift.x*7., turn*(8./6.2831853) + 4.);
  vec2 id = floor(cell);
  float h = hash1(id + uShift.xy), h2 = hash1(id + 7.7), h3 = hash1(id + 3.1);
  vec2 o = (fract(cell) - .5 - (vec2(h2, h3) - .5)*.6)*vec2(.0417, .04);
  float size = mix(.0025, .0062, h2*h2);
  float e = length(o*vec2(1.3, .85))/size + 1.2*c.w + 1.2*b.w;
  float wart = step(.5, h)*(1. - smoothstep(.5, 1.05, e));
  bark = mix(bark, uPale*(1.05 + 1.*d.w), wart*.6);
  slope += wart*(1. - wart)*vec3(o.x, -sin(turn)*o.y, cos(turn)*o.y)*-160.;
  bark = mix(bark, uBark*.42, .8*vTraits.z*smoothstep(-.12, .12, b.w + .1));

  vec4 f = grain(q, vec3(1.4, 24., 24.), .1);
  vec4 g = FROM_MID(fleck(q, vec3(1.3, 19., 19.), .6));
  vec4 torn = crease(f + .6*g, .07)*(1. - smoothstep(.45, .8, abs(n.x)));
  float frayed = 1. - smoothstep(.8, 1., vTraits.w);   // inside the break, where single fibres show
  vec3 wood = uWood*(1. + (.9 + frayed)*f.w + (1.1 + 1.4*frayed)*g.w);
  wood = mix(wood, uWood*vec3(.60, .48, .36), .55*torn.w);
  wood = mix(wood, uWood*vec3(.42, .30, .20), .8*vTraits.y);
  wood = mix(wood, uWood*vec3(.50, .38, .24), 1. - smoothstep(.06, .2, vTraits.w));
  vec3 rind = mix(uBark, uWood*vec3(.70, .62, .38), .55)*(1. - .5*vTraits.y);

  float bare = vTraits.x + 4.*vTraits.x*(1. - vTraits.x)*(b.w + .7*c.w);
  float inner = smoothstep(.3, .45, bare);
  float core = smoothstep(.55, .75, bare);
  s.colour = mix(mix(bark, rind, inner), wood, core);
  s.hollow = mix(clamp(.15 + .7*split.w + .3*fine.w - .5*c.w, 0., 1.), vTraits.y, inner);
  s.rough = mix(.9, .8, core);
  s.slope = mix(slope, f.xyz*(.0014 + .0016*frayed) + g.xyz*(.0006 + .0012*frayed) + torn.xyz*.0007, inner);
}`;

export function twigs(q: Quality): Kind {
  const [around, rings, slivers] = { low: [8, 12, 5], mid: [14, 22, 9], high: [22, 40, 15] }[q];
  return {
    name: 'twig',
    shapes: 13,
    shape: (i) => twig(random(300 + i), around, rings, slivers, rough(q).at),
    glsl: TWIG,
    matte: true,
    stiff: 'traits.x',
    dress(seed) {
      const r = random(seed * 7 + 2);
      const b = pick(seed, BARKS);
      return {
        uShift: { value: drift(r) },
        uBark: { value: tint(r, b.bark) },
        uPale: { value: tint(r, b.pale) },
        uWood: { value: tint(r, b.wood) },
      };
    },
  };
}
