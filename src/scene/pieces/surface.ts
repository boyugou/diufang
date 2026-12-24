import * as THREE from 'three';
import { SHADE_KEY, shade } from '../shade';
import type { Quality } from '../types';
import { grit, rough, soft, STEEP } from './solid';

export type Uniforms = Record<string, THREE.IUniform>;

/** Everything that tells one side of a set from another. */
export interface Kind {
  name: string;
  /** How many shapes there are. A prime, so that seeds with any even spacing go through all of them. */
  shapes: number;
  shape(i: number): THREE.BufferGeometry;
  /** Declares its own uniforms and defines `void skin(inout Skin s, vec3 p, vec3 n)`. */
  glsl: string;
  /** Mirrors nothing one could make out, so at low quality an even shine does for the sky's reflection. */
  matte?: boolean;
  /** Statements after all lights are summed up, for things that light passes through. */
  lit?: string;
  /** An expression in `traits`: 1 where earth must not bend the shape, or it would tear hard edges apart. */
  stiff?: string;
  /** Values for those uniforms, drawn for one piece. */
  dress(seed: number, shape: THREE.BufferGeometry): Uniforms;
}

const SHARED = /* glsl */ `
uniform sampler3D uRough;
uniform vec3 uShift;      // where in the noise this piece was cut
uniform vec3 uBulk;       // radius, height, radius
uniform float uDust;
varying vec3 vRest;
varying vec3 vFacing;
varying vec3 vSolid;
varying vec4 vTraits;
varying float vBank;       // how much of this is earth heaped against the piece
varying float vHeight;     // above the ground
`;

const VERTEX = /* glsl */ `
attribute vec3 solid;
attribute vec4 traits;
${SHARED}
// Earth lies on a buried piece in lumps, and slopes up against it where it goes into the ground.
void bury(inout vec3 p, inout vec3 n){
  float v = textureLod(uRough, p*1.9 + uShift.zxy, 0.).w - .5;
  float high = min(.07, .3*uBulk.y);
  float give = uDust*(1. - STIFF);
  p += n*give*(.5 + .5*n.y)*max(0., .05 + .4*v)*high;
  vec3 up = vec3(LYING[0].y, LYING[1].y, LYING[2].y);
  vec3 away = n - up*dot(n, up);
  away /= max(length(away), .4);
  vHeight = (LYING*vec4(p, 1.)).y;
  vBank = give*(1. - smoothstep(-.3, 1. + 1.2*v, vHeight/high));
  p += away*vBank*(1. + 1.2*v)*high;
  n = normalize(mix(n, away*.5 + up, .85*vBank));
}
`;

const FRAGMENT = /* glsl */ `
${SHARED}
uniform sampler3D uSoft, uGrit;
uniform mat3 normalMatrix;
uniform vec3 uEarth;

struct Skin {
  vec3 colour;
  float rough;
  vec3 slope;     // of the fine relief, in object space
  float hollow;   // 0 on ridges … 1 deep in a crease
};

vec3 last;   // the slopes of the noise looked up last
// Slope in xyz, value around 0 in w. f is how many noise cubes fit into one unit.
vec4 unpack(vec4 t, vec3 f, float steep){ t -= .5; last = t.xyz; return vec4(t.xyz*(2.*steep*f), t.w); }
// The bias makes up for cube textures having no anisotropic filter, which blurs them near the outline.
vec4 grain(vec3 q, vec3 f, float lift){ return unpack(texture(uRough, q*f + lift, -.6), f, ${STEEP.rough}.); }
vec4 swell(vec3 q, vec3 f, float lift){ return unpack(texture(uSoft, q*f + lift), f, ${STEEP.soft}.); }
#if FINE > 0
vec4 fleck(vec3 q, vec3 f, float lift){ return unpack(texture(uGrit, q*f + lift, -.6), f, ${STEEP.grit}.); }
#define FROM_MID(noise) noise
#else
// The other cube has to do, set right by a little since its middle is not quite 0. It would show its
// repeats, if each lookup were not bent by the one before. Its slopes, read as a tone, stand in for
// the finer noise that is not worth another lookup.
vec4 fleck(vec3 q, vec3 f, float lift){ return grain(q + .05*last, 2.5*f, lift) - vec4(0., 0., 0., .06); }
#define FROM_MID(noise) vec4(vec3(0.), 2.2*last.y)
#endif
#if FINE > 1
#define ONLY_HIGH(noise) noise
#else
#define ONLY_HIGH(noise) vec4(0.)
#endif
// Shade is very blue, to keep yellow earth grey in it. In that light grey stones would look dyed.
vec3 pale(vec3 light){ return mix(vec3(dot(light, vec3(.2126, .7152, .0722))), light, mix(.5, 1., uDust)); }
// A crease along the line where a field crosses zero, w wide on either side: slope, and depth 0…1.
// Seen from afar it gets no narrower than a pixel, only fainter, or it would break up into dots.
vec4 crease(vec4 u, float w){
  float wide = max(w, fwidth(u.w)), t = min(1., abs(u.w)/wide);
  return vec4(u.xyz*(6.*t*(1. - t)*sign(u.w)/wide), 1. - t*t*(3. - 2.*t))*(w/wide);
}
// Rounded folds with a sharp valley along the same line: slope, and height 0…
vec4 fold(vec4 u, float w){
  w = max(w, .7*fwidth(u.w));
  float k = sqrt(u.w*u.w + w*w);
  return vec4(u.xyz*(u.w/k), k - w);
}
`;

const CAKE = /* glsl */ `
// Crumbs lie where noise rises over a level: steep at the edge and round on top. Slope, and how much is crumb.
vec4 crumbs(vec4 u, float level, float size){
  float h = u.w - level;
  return vec4(u.xyz*(step(0., h)*size/sqrt(max(h, 0.) + .03)), smoothstep(-.04, .04, h));
}
void cake(inout Skin s, vec3 p, vec3 n){
  vec4 a = grain(p + uShift.zxy/1.9, vec3(1.9), 0.);
  vec4 b = grain(p, vec3(6.), .3);
  vec4 c = fleck(p, vec3(4.4), .6);
  vec4 d = FROM_MID(fleck(p, vec3(9.), .2));
  float lie = .62*n.y + 1.2*a.w + .9*b.w + .5*c.w + .5*d.w + .5*s.hollow;
  float t = clamp((lie - 1.5 + 1.45*uDust)/.16 + .5, 0., 1.);
  float k = max(t*t*(3. - 2.*t), smoothstep(.25, .55, vBank + .6*b.w + .4*c.w));
  vec4 lump = crumbs(c, .15 - .35*b.w, .0080), sand = crumbs(d, .13, .0030);
  vec3 earth = uEarth*(.93 + .4*a.w + .3*b.w + .3*d.w + .12*lump.w + .08*sand.w);
  // a film of dust over everything, and thick earth where it stays on
  s.colour = mix(s.colour, earth, max(k, .35*uDust));
  s.rough = mix(s.rough, 1., max(k, uDust));
  s.slope = mix(s.slope, a.xyz*.008 + b.xyz*.007 + d.xyz*.0014 + lump.xyz + sand.xyz, k) + 6.*t*(1. - t)*.006*(1.2*a.xyz + .9*b.xyz);
  s.hollow = mix(s.hollow, clamp(.4 - .3*lump.w - .8*d.w, 0., 1.), k);
}
`;

/**
 * Pieces that are drawn together find what tells them apart in a table with a row for each: which way it is turned, the earth on it
 * and how much of that there is, and then the values of `dress` one after the other.
 */
export interface Rows {
  table: THREE.IUniform;
  /** the row of the first of those that have this shape */
  first: THREE.IUniform;
}
/** Four numbers each: the cells of a row in which the turn and the earth are. */
const [TURN, EARTH, REST] = [0, 1, 2];

/** The values of `dress` as they stand in a row. */
export const cells = (dress: Uniforms) =>
  Object.values(dress).flatMap(({ value: v }): number[] => {
    if (v instanceof THREE.Matrix3) return [0, 3, 6].flatMap((i) => [...v.elements.slice(i, i + 3), 0]);
    if (Array.isArray(v)) return v.flatMap((w: THREE.Vector4) => w.toArray());
    return [...(v as THREE.Vector3).toArray(), 0, 0, 0].slice(0, 4);
  });

/** Turns what is a uniform for a single piece into a variable that is read from the table. */
function together(glsl: string, dress: Uniforms, before: string, after = '') {
  let i = REST;
  const cell = () => `cell(${i++})`;
  const reads = Object.entries(dress).map(([name, { value: v }]): [string, string] => {
    if (v instanceof THREE.Matrix3) return [name, `${name} = mat3(${cell()}.xyz, ${cell()}.xyz, ${cell()}.xyz);`];
    if (Array.isArray(v)) return [name, v.map((_, k) => `${name}[${k}] = ${cell()};`).join(' ')];
    return [name, `${name} = ${cell()}.${'xyzw'.slice(0, (v as THREE.Vector3).toArray().length)};`];
  });
  reads.push(['uDust', `uDust = cell(${EARTH}).w;`], ['uEarth', `uEarth = cell(${EARTH}).xyz;`], ['normalMatrix', `normalMatrix = mat3(viewMatrix)*turned(cell(${TURN}));`]);
  const found = new Set<string>();
  const own = glsl.replace(/^uniform (\w+) ([\w, [\]]+);/gm, (line, type: string, names: string) => {
    const some = names.split(',').map((n) => n.trim().replace(/\[.*/, ''));
    if (!some.every((n) => reads.some(([name]) => name === n))) return line;
    for (const n of some) found.add(n);
    return `${type} ${names};`;
  });
  return own.replace(
    'void main() {',
    `uniform highp sampler2D uTable;
    flat varying int vRow;
    vec4 cell(int i){ return texelFetch(uTable, ivec2(i, vRow), 0); }
    mat3 turned(vec4 q){
      vec3 d = q.xyz + q.xyz, x = q.x*d, y = q.y*d, z = q.z*d, w = q.w*d;
      return mat3(1. - y.y - z.z, x.y + w.z, x.z - w.y, x.y - w.z, 1. - x.x - z.z, y.z + w.x, x.z + w.y, y.z - w.x, 1. - x.x - y.y);
    }
    ${before}
    void main() {
      ${after}
      ${reads.filter(([name]) => found.has(name)).map(([, read]) => read).join('\n')}`,
  );
}

/** A material for one piece, or for all that have the same shape. All pieces of a kind share one compiled program. */
export function surface(kind: Kind, shape: THREE.BufferGeometry, uniforms: Uniforms, q: Quality, rows?: Rows) {
  const { radius, height } = shape.userData;
  // The noise is asked for, and built, only if it is used in the compiled program.
  const shared: Uniforms = {
    uRough: { get value() { return rough(q).texture; } },
    uSoft: { get value() { return soft(q).texture; } },
    uGrit: { get value() { return grit(q).texture; } },
    uBulk: { value: new THREE.Vector3(radius, height, radius) },
  };
  // The side facing the light casts the shadow, so that it starts right where a piece touches the ground.
  const m = new THREE.MeshStandardMaterial({ shadowSide: THREE.FrontSide });
  m.onBeforeCompile = (s) => {
    if (rows) Object.assign(s.uniforms, shared, { uTable: rows.table, uFirst: rows.first });
    else Object.assign(s.uniforms, uniforms, shared);
    s.vertexShader = s.vertexShader
      .replace('void main() {', `#define STIFF ${kind.stiff ?? '0.'}\n#define LYING ${rows ? 'lying' : 'modelMatrix'}\n${rows ? 'mat4 lying;' : ''}\n${VERTEX}\nvoid main() {`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFacing = normal; vSolid = solid; vTraits = traits; vBank = 0.; vHeight = 1.;
        if (uDust > 0.) bury(transformed, vFacing);
        vRest = transformed;`,
      )
      // Shadows are looked up off the surface, by more the coarser the shadow map is, or a piece
      // would shade itself in stripes.
      .replace(
        '#include <shadowmap_vertex>',
        `#ifdef USE_SHADOWMAP
        float lift = .02;
        #if NUM_DIR_LIGHT_SHADOWS > 0
        mat4 sm = directionalShadowMatrix[0];
        lift = .004 + 2.2/(length(vec3(sm[0].x, sm[1].x, sm[2].x))*directionalLightShadows[0].shadowMapSize.x);
        #endif
        worldPosition.xyz += lift*inverseTransformDirection(transformedNormal, viewMatrix);
        #endif
        #include <shadowmap_vertex>`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', `#define FINE ${{ low: 0, mid: 1, high: 2 }[q]}\n${FRAGMENT}${kind.glsl}${CAKE}\nvoid main() {`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        vec3 facing = normalize(vFacing);
        Skin piece = Skin(vec3(.5), .8, vec3(0.), 0.);
        skin(piece, vSolid, facing);
        if (uDust > 0.) cake(piece, vRest, facing);
        diffuseColor.rgb = piece.colour;
        roughnessFactor = piece.rough;
        normal = normalize(normalMatrix*(facing - piece.slope + facing*dot(piece.slope, facing)));
        #define SHADE_SELF (1. - .45*piece.hollow)`,
      )
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${kind.lit ?? ''}`)
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
        float open = (1. - .55*piece.hollow)*mix(1., .35 + .65*smoothstep(0., .55*uBulk.y, vRest.y), .5 - .5*facing.y);
        open *= mix(1., .55 + .45*smoothstep(-.02, .10, vHeight), uDust);
        vec3 body = max(diffuseColor.rgb, vec3(.004));
        #ifndef USE_ENVMAP
        reflectedLight.indirectSpecular += irradiance*(.045*RECIPROCAL_PI);
        #endif
        reflectedLight.indirectDiffuse = pale(reflectedLight.indirectDiffuse/body)*body*open;
        reflectedLight.indirectSpecular = pale(reflectedLight.indirectSpecular)*open;`,
      );
    if (rows) {
      // Seen from the piece everything is as large as it is for a piece of size 1.
      s.vertexShader = together(s.vertexShader, uniforms, 'uniform int uFirst;', 'vRow = uFirst + gl_InstanceID; lying = modelMatrix*instanceMatrix/length(instanceMatrix[0].xyz);');
      s.fragmentShader = together(s.fragmentShader, uniforms, '');
    }
    if (kind.matte && q === 'low') s.fragmentShader = `#undef USE_ENVMAP\n${s.fragmentShader}`;
    shade(s);
  };
  m.customProgramCacheKey = () => `piece-${kind.name}-${q}-${SHADE_KEY}${rows ? '-many' : ''}`;
  return m;
}
