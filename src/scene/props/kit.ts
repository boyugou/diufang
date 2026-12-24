import * as THREE from 'three';
import { SHADE_KEY, shade } from '../shade';
import type { Quality } from '../types';
import type { Layout } from './layout';

/** One thing, or one kind of litter, in a scene. */
export interface Part {
  object: THREE.Object3D;
  /** Finds a place outside the playing area. Called again whenever that area changes. */
  place?(l: Layout): void;
  update?(dt: number, time: number): void;
}

/** Repeatable randomness: the same seed always lays out the same scene. */
export class Rand {
  constructor(private s: number) {}
  next() {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) {
    return a + (b - a) * this.next();
  }
  /** Mostly close to `mean`, never further away than `spread`. */
  near(mean: number, spread: number) {
    return mean + (this.next() + this.next() - 1) * spread;
  }
  sign() {
    return this.next() < 0.5 ? -1 : 1;
  }
}

/**
 * Tips a loose thing over until it lies the way it would come to rest: with its centre of
 * mass as low as it can get. Leaves it standing on y = 0.
 */
export function rest(g: THREE.BufferGeometry, reach = 0.5) {
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const centre = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) centre.add(v.fromBufferAttribute(p, i));
  centre.divideScalar(p.count);
  const height = (a: number, b: number) => {
    // y after a turn by a about x, then b about z
    const [sa, ca, sb, cb] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b)];
    let low = Infinity;
    for (let i = 0; i < p.count; i++) low = Math.min(low, sb * p.getX(i) + cb * (ca * p.getY(i) - sa * p.getZ(i)));
    return sb * centre.x + cb * (ca * centre.y - sa * centre.z) - low;
  };
  let a = 0;
  let b = 0;
  let best = height(0, 0);
  for (let d = 0.16; d > 0.004; d *= 0.6)
    for (let moved = true; moved; ) {
      moved = false;
      for (const [da, db] of [[d, 0], [-d, 0], [0, d], [0, -d]]) {
        if (Math.abs(a + da) > reach || Math.abs(b + db) > reach) continue;
        const h = height(a + da, b + db);
        if (h < best - 1e-6) [a, b, best, moved] = [a + da, b + db, h, true];
      }
    }
  g.rotateX(a).rotateZ(b);
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox!.min.y, 0);
  return g;
}

/** An sRGB hex colour as a GLSL vec3 in the linear space shaders work in. */
export function rgb(hex: string) {
  const c = new THREE.Color(hex);
  return `vec3(${[c.r, c.g, c.b].map((v) => v.toFixed(4)).join(',')})`;
}

export const GLSL_NOISE = /* glsl */ `
float hash1(float p){ p = fract(p*.1031); p *= p+33.33; p *= p+p; return fract(p); }
float hash2(vec2 p){ vec3 q = fract(p.xyx*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float hash3(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec2 hash22(vec2 p){ vec3 q = fract(p.xyx*vec3(.1031,.1030,.0973)); q += dot(q, q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float noise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(hash3(i), hash3(i+vec3(1,0,0)), f.x), mix(hash3(i+vec3(0,1,0)), hash3(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i+vec3(0,0,1)), hash3(i+vec3(1,0,1)), f.x), mix(hash3(i+vec3(0,1,1)), hash3(i+vec3(1)), f.x), f.y), f.z);
}
#ifdef LIGHT
// two octaves, spread as widely as the four
float fbm(vec3 p){ return .5+1.1*(.5*noise(p)+.25*noise(p*2.03+7.1)-.375); }
#else
float fbm(vec3 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s += a*noise(p); p = p*2.03+7.1; a *= .5; } return s*1.066; }
#endif
// from this fragment to the eye, in world space
vec3 toEye(vec3 viewPosition){ return normalize((vec4(viewPosition, 0.)*viewMatrix).xyz); }
// fades a pattern out before it gets finer than the pixels
float seen(float cyclesPerPixel){ return 1.-smoothstep(.18,.5,cyclesPerPixel); }
`;

export interface SurfaceSpec {
  /** Tells programs apart: same name, same shader. */
  name: string;
  /** Declarations for the vertex stage, and code that runs once `transformed` is known. */
  vertexPars?: string;
  vertex?: string;
  /**
   * GLSL that defines `void surf(inout Surf s)`: colour, roughness, light let through, openness
   * to the sky, light of its own, and alpha. If it also defines `float relief(vec3 q)`, height in world units over vQ, set `relief`.
   */
  fragment: string;
  relief?: boolean;
  /** The cheap way of shading a relief works in blocks of two by two pixels: too coarse for gloss and for fine veins. */
  crisp?: boolean;
  /**
   * Leaves and petals: light on the far side shines through as `s.through`. The number is how far
   * above itself it looks for shadows, so that its own folds do not cut dark slits into it.
   */
  thin?: number;
  /** Something flat that lies on the ground: it wins the depth test against the ground's bumps. */
  decal?: boolean;
  uniforms?: Record<string, THREE.IUniform>;
}

const FRAGMENT_PARS = /* glsl */ `
varying vec3 vQ;
struct Surf { vec3 colour; float rough; vec3 through; float open; vec3 glow; float alpha; };
Surf s;
${GLSL_NOISE}
vec3 bumped(vec3 p, vec3 n, vec2 dh, float face){
  vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1)*face;
  return normalize(abs(det)*n - sign(det)*(dh.x*r1 + dh.y*r2));
}
`;

/** Moves a flat thing towards the eye in depth only, by more than the ground is uneven. */
const LIFT = /* glsl */ `
{ vec4 nearer = projectionMatrix*vec4(mvPosition.xyz - normalize(mvPosition.xyz)*.06, 1.); gl_Position.z = nearer.z/nearer.w*gl_Position.w; }
`;

const THIN = /* glsl */ `
void RE_Direct_Thin(const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cc, const in PhysicalMaterial m, inout ReflectedLight r){
  RE_Direct_Physical(l, p, n, v, cc, m, r);
  r.directDiffuse += saturate(-dot(n, l.direction))*l.color*RECIPROCAL_PI*s.through;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Thin
`;

/** The ground around a thing by the lamp is lit as well, and throws some of that light back up at it. */
const BOUNCE = /* glsl */ `
#if NUM_POINT_LIGHTS > 0
{
  vec3 up = (viewMatrix*vec4(0., 1., 0., 0.)).xyz, l = pointLights[0].position + vViewPosition; float d = length(l);
  vec3 lit = pointLights[0].color*getDistanceAttenuation(d, pointLights[0].distance, pointLights[0].decay)*saturate(dot(l/d, up));
  reflectedLight.indirectDiffuse += lit*vec3(.22,.19,.15)*(.5-.5*dot(normal, up))*BRDF_Lambert(material.diffuseColor);
}
#endif
`;

/** The ground is drawn first, then the shade where things touch it, then the things, which it must not darken. */
export const ORDER = { contact: 1, solid: 2 };

/** What is left at each quality of the litter and the particles, and of the rows and columns of a mesh. */
const SHARE = { low: 0.45, mid: 0.75, high: 1 };
const DETAIL = { low: 0.4, mid: 0.7, high: 1 };

/** Owns everything a scene's props allocate, and makes their materials. */
export class Kit {
  private owned: { dispose(): void }[] = [];
  /** For old laptops and cheap phones: whatever nobody would miss is left out. */
  readonly light: boolean;
  constructor(
    readonly quality: Quality,
    readonly still: boolean,
  ) {
    this.light = quality === 'low';
  }

  keep<T extends { dispose(): void }>(x: T): T {
    this.owned.push(x);
    return x;
  }
  dispose() {
    for (const x of this.owned) x.dispose();
  }

  /** `n` particles at full quality, fewer below it. */
  count(n: number) {
    return Math.round(n * SHARE[this.quality]);
  }
  /**
   * Whether the i-th of many small things is still there at this quality; what lies `near` the board is the last to go.
   * All of them are always dealt out, so that one that stays is the same leaf in the same place when the quality
   * changes during a game.
   */
  keeps(i: number, near: boolean) {
    return (i * 0.618034) % 1 < SHARE[this.quality] * (near ? 1.4 : 1);
  }
  /** `n` rows, columns or sides at full quality, fewer below it. */
  fine(n: number, least = 1) {
    return Math.max(least, Math.round(n * DETAIL[this.quality]));
  }
  /** Each shape a kind of litter comes in is drawn by a call of its own. The first ones have to do when calls are dear. */
  shapes<T>(all: T[]): T[] {
    return this.light ? all.slice(0, Math.ceil(all.length / 2)) : all;
  }

  mesh(g: THREE.BufferGeometry, m: THREE.Material) {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.renderOrder = ORDER.solid;
    return mesh;
  }

  /** A lit material whose look comes from GLSL, with leaf shadows falling on it. */
  surface(spec: SurfaceSpec, params: THREE.MeshStandardMaterialParameters = {}) {
    const m = this.keep(new THREE.MeshStandardMaterial(params));
    m.onBeforeCompile = (p) => {
      Object.assign(p.uniforms, spec.uniforms);
      p.vertexShader = p.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vQ;\n${spec.vertexPars ?? ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvQ = position;\n${spec.vertex ?? ''}`);
      // Shadows are looked up a little off the surface, so that nothing shades itself in stripes, and further off when
      // the shadow map is coarse. A leaf looks them up from just above, or it would shade its own far side.
      const off = spec.thin
        ? `worldPosition.y += ${spec.thin.toFixed(3)}; transformedNormal = (viewMatrix*vec4(0.,1.,0.,0.)).xyz;`
        : `worldPosition.xyz += ${this.light ? '.035' : '.012'}*inverseTransformDirection(transformedNormal, viewMatrix);`;
      p.vertexShader = p.vertexShader.replace('#include <shadowmap_vertex>', `#ifdef USE_SHADOWMAP\n${off}\n#endif\n#include <shadowmap_vertex>`);
      if (spec.decal) p.vertexShader = p.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n${LIFT}`);
      p.fragmentShader = p.fragmentShader
        .replace('#include <common>', `#include <common>\n${this.light ? '#define LIGHT' : ''}\n${FRAGMENT_PARS}`)
        .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${spec.thin ? THIN : ''}`)
        .replace('void main() {', `${spec.fragment}\nvoid main() {`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          s = Surf(diffuseColor.rgb, roughness, vec3(0.), 1., vec3(0.), 1.);
          surf(s);
          diffuseColor = vec4(s.colour, diffuseColor.a*s.alpha); totalEmissiveRadiance += s.glow;`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = s.rough;')
        .replace(
          '#include <normal_fragment_maps>',
          spec.relief
            ? `#include <normal_fragment_maps>
              { float h = relief(vQ);
              vec2 dh = ${this.light && !spec.crisp ? 'vec2(dFdx(h), dFdy(h))' : 'vec2(relief(vQ+dFdx(vQ)), relief(vQ+dFdy(vQ)))-h'};
              normal = bumped(-vViewPosition, normal, dh, faceDirection); }`
            : '#include <normal_fragment_maps>',
        )
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${BOUNCE}\nreflectedLight.indirectDiffuse *= s.open; reflectedLight.indirectSpecular *= s.open;`);
      shade(p);
    };
    m.customProgramCacheKey = () => `prop-${spec.name}-${this.light}-${SHADE_KEY}`;
    return m;
  }
}
