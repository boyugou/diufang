import * as THREE from 'three';
import { shade, SHADE_KEY } from '../shade';
import { GRAIN_SIDE } from './grain';
import { AHEAD, NEAR, TILE, type Painter, type Rect } from './painter';

/** The ground that is ever in view. Further out there is only haze. */
export const BEYOND: Rect = { x0: -30, z0: -34, x1: 30, z1: 20 };

/** What the material needs to know beyond the painted textures. */
export interface View {
  [uniform: string]: THREE.IUniform;
  /** how strongly the finest grain shows in relief and in tone, how much sunlight seeps through shadow edges, sparkle */
  gForm: { value: THREE.Vector4 };
  gHaze: { value: THREE.Color };
  /** how much of the depth of the furrows is given to the mesh */
  gLift: { value: number };
  /** where the haze begins, where it is full, and how thick it gets */
  gAirAt: { value: THREE.Vector3 };
  /** the darkness under whatever stands on the ground, and half the side of the square it covers */
  coMap: { value: THREE.Texture | null };
  coHalf: { value: number };
}

/** Lets the materials see what `p` has painted. */
export function look(v: View, p: Painter) {
  v.gNearA.value = p.near.textures[0];
  v.gNearR.value = p.near.textures[1];
  v.gFarA.value = p.far.textures[0];
  v.gFarR.value = p.far.textures[1];
  v.gBend.value = p.bend.texture;
  v.gGrain.value = p.grain.texture;
}

/** The one that was made last: what the ground looks like now, for the water that lies on it and lets it show through. */
export let ground: View;

export function view(): View {
  const painted = Object.fromEntries(['gNearA', 'gNearR', 'gFarA', 'gFarR', 'gBend', 'gGrain'].map((k) => [k, { value: null }]));
  return (ground = {
    ...painted,
    gForm: { value: new THREE.Vector4(1, 1, 0, 0) },
    gHaze: { value: new THREE.Color() },
    gLift: { value: 1 },
    gAirAt: { value: new THREE.Vector3(12, 62, 0.92) },
    coMap: { value: null },
    coHalf: { value: 8 },
  });
}

const PARS = /* glsl */ `
varying vec2 vGround;
uniform sampler2D gNearA, gNearR, gFarA, gFarR, gGrain, coMap;
uniform float coHalf;
uniform vec3 gHaze, gAirAt;
uniform vec4 gForm;
#ifdef SLAB
varying vec3 vAlong, vOut;
#endif
vec3 bounce(float ao, vec3 a) {   // light that has bounced between the walls of a hollow takes on its colour
  return max(vec3(ao), ((ao * (2.0404 * a - .3324) + (-4.7951 * a + .6417)) * ao + (2.7552 * a + .6903)) * ao);
}
vec3 hash3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// Crystals that happen to lie so as to mirror the sun. Their size follows the pixels, so they never swim.
vec3 glints(vec2 p, vec3 v) {
  float px = max(length(dFdx(p)), length(dFdy(p)));
  float size = exp2(ceil(log2(max(px * 1.1, .006))));
  vec3 r = hash3(vec3(floor(p / size), size * 512.));
  float lit = smoothstep(.0, 1., 1. - abs(fract(r.x * 7. + dot(v, vec3(9., 5., 7.)) * (.6 + r.y)) - .5) * 110. * (.7 + 2. * r.z)) * (.15 + r.z * r.z);
  return lit * mix(vec3(1.), .5 + r, .5);
}
`;

const SAMPLE = /* glsl */ `
vec4 gA, gR;
{
  vec2 dx = dFdx(vGround), dy = dFdy(vGround);
  vec2 at = vGround - vec2(0., ${AHEAD});
  float out_ = max(abs(at.x), abs(at.y));
  #ifdef SLAB
  float k = step(out_, ${NEAR}.);           // the table ends before anything else begins
  #else
  float k = 1. - smoothstep(${NEAR - 1}., ${NEAR - 0.1}, out_);
  #endif
  vec4 a0 = vec4(0.), r0 = vec4(0.), a1 = vec4(0.), r1 = vec4(0.);
  if (k > 0.) {
    vec2 uv = at / ${2 * NEAR}. + .5;
    a0 = textureGrad(gNearA, uv, dx / ${2 * NEAR}., dy / ${2 * NEAR}.);
    r0 = textureGrad(gNearR, uv, dx / ${2 * NEAR}., dy / ${2 * NEAR}.);
  }
  if (k < 1.) {
    vec2 uv = vGround / ${TILE}.;
    a1 = textureGrad(gFarA, uv, dx / ${TILE}., dy / ${TILE}.);
    r1 = textureGrad(gFarR, uv, dx / ${TILE}., dy / ${TILE}.);
    a1.rgb *= .80 + .40 * textureGrad(gGrain, vGround * .0113, dx * .0113, dy * .0113).b;    // hides the repeat
  }
  gA = mix(a1, a0, k); gR = mix(r1, r0, k);
}
vec4 gFine = texture2D(gGrain, vGround / ${GRAIN_SIDE}.);
diffuseColor.rgb = gA.rgb * (1. + gForm.y * (.56 * gFine.b - .28));
vec2 gLean = gR.xy * 2. - 1.;
gLean = gLean / sqrt(max(1. - dot(gLean, gLean), .04)) - (gFine.xy - .5) * 2. * gForm.x;
#ifdef SLAB
float gFresh = length(vAlong) - 1.;       // how recently the edge was knocked off here
bool gTop = gFresh < -.5;
vec3 gUp = normalize(vOut), gT = gTop ? vec3(1., 0., 0.) : normalize(vAlong);
if (!gTop) diffuseColor.rgb = mix(diffuseColor.rgb * .72, vec3(.30, .312, .312) * (.6 + .8 * gFine.b), .75 * smoothstep(.15, .8, gFresh));
vec3 gNormal = normalize(gUp + gT * gLean.x + cross(gT, gUp) * gLean.y);
#else
const bool gTop = true;
vec3 gNormal = normalize(vec3(gLean.x, 1., gLean.y));
#endif
vec3 gAO = bounce(gR.b, gA.rgb);
vec3 gSelf = gTop ? mix(vec3(gR.a), pow(vec3(gR.a), vec3(1.5, 1.1, .7)), gForm.z) : vec3(1.);
float gStand = 1.;
if (gTop && max(abs(vGround.x), abs(vGround.y)) < coHalf) gStand = mix(texture2D(coMap, vGround / (2. * coHalf) + .5).r, 1., .35 * gForm.z);
#ifdef SLAB
const float gAir = 0.;
#else
float gAir = smoothstep(gAirAt.x, gAirAt.y, length(vGround)) * gAirAt.z;
#ifdef PLATE
{ vec2 out_ = max(vec2(${BEYOND.x0}., ${BEYOND.z0}.) - vGround, vGround - vec2(${BEYOND.x1}., ${BEYOND.z1}.)); gAir = max(gAir, smoothstep(-6., -.5, max(out_.x, out_.y))); }
#endif
#endif
#define SHADE_SELF gSelf
`;

export interface Use {
  /** the stone table, which has sides */
  slab?: boolean;
  /** the mesh is fine enough to follow the furrows */
  bent?: boolean;
  /** what comes out is a finished picture, to be kept and shown as it is */
  plate?: boolean;
}

/** The material of the ground, lit and shaded. */
export function groundMaterial(v: View, { slab = false, bent = false, plate = false }: Use): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, v);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vGround; uniform sampler2D gBend; uniform float gLift;\n#ifdef SLAB\nattribute vec2 lay; attribute vec3 along; varying vec3 vAlong, vOut;\n#endif`)
      .replace(
        '#include <begin_vertex>',
        slab
          ? 'vec3 transformed = position; vGround = lay; vAlong = along; vOut = normal;'
          : `vec3 transformed = position; vGround = position.xz;
             ${bent ? `vec2 at = vGround - vec2(0., ${AHEAD}); if (gLift > 0. && max(abs(at.x), abs(at.y)) < ${NEAR}.) transformed.y += gLift * textureLod(gBend, at / ${2 * NEAR}. + .5, 0.).r;` : ''}`,
      );
    if (!slab) {
      s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);');
      // Nothing is mirrored in earth.
      s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', '');
    }
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <map_fragment>', SAMPLE)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gA.a;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gNormal, 0.)).xyz);')
      .replace(
        '#include <aomap_fragment>',
        `reflectedLight.indirectDiffuse *= gAO * gStand; reflectedLight.indirectSpecular *= gR.b * gR.b * gStand;
         if (gForm.w > 0.) reflectedLight.directSpecular += reflectedLight.directDiffuse * gForm.w * glints(vGround, normalize(vViewPosition) * mat3(viewMatrix));`,
      )
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, gHaze, gAir);\n#include <opaque_fragment>');
    if (slab) for (const k of ['vertexShader', 'fragmentShader'] as const) s[k] = `#define SLAB\n${s[k]}`;
    if (plate) {
      s.fragmentShader = `#define PLATE\n#define SHADE_FINE\n${s.fragmentShader}`
        .replace('#include <common>', `#include <common>\n${THREE.ShaderChunk.tonemapping_pars_fragment}`)
        .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = CustomToneMapping(gl_FragColor.rgb);')
        .replace('#include <colorspace_fragment>', 'gl_FragColor = sRGBTransferOETF(gl_FragColor);');
    }
    shade(s);
  };
  m.customProgramCacheKey = () => `ground${+slab}${+bent}${+plate}${SHADE_KEY}`;
  return m;
}
