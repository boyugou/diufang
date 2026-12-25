import * as THREE from 'three';
import type { Quality } from './types';

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];

/** Light everywhere. */
export const blank = new THREE.DataTexture(new Uint8Array([255, 255, 128, 128]), 1, 1);
blank.needsUpdate = true;

/** Shared by every lit material, so leaf shadows fall across ground and pieces alike. */
export const shadeUniforms: Record<string, THREE.IUniform> = {
  shTex: { value: blank }, // light let through by the high crown and by near branches, and two slow fields
  shU: { value: new THREE.Vector3(1, 0, 0) }, // the plane that faces the sun
  shV: { value: new THREE.Vector3(0, 0, 1) },
  shForm: { value: new THREE.Vector4(1, 1, 0, 0) }, // tile frequencies, strength of crown and of branch
  shWind: { value: new THREE.Vector4() }, // lean, phase, sway
  shDrift: { value: new THREE.Vector4() }, // where the gusts have got to; how much light the crown lets through
  shEdge: { value: new THREE.Vector2(1e3, 1e4) }, // where the shade of the tree ends
  shEave: { value: new THREE.Vector4() }, // the shadow of a roof: direction, distance, softness of its edge
  shNight: { value: 0 },
  // Two lanterns out of the picture: where they hang, where the light of each falls and how far it reaches, the light that
  // is left on the ground, how far their shadows have swung, the scale and strength of these, and how large a lantern is.
  shHang: { value: [new THREE.Vector3(), new THREE.Vector3()] },
  shPool: { value: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)] },
  shSoft: { value: [blank, blank] },
  shSwing: { value: [new THREE.Vector2(), new THREE.Vector2()] },
  shLantern: { value: new THREE.Vector3(0.05, 0, 1) },
  shBall: { value: new THREE.Vector4() }, // something round that sways in their light, and its radius
  // Two small ones among the things that lie about: where, and how much of the light right below them their foot takes.
  shLamp: { value: [new THREE.Vector4(0, -1), new THREE.Vector4(0, -1)] },
  shLampLight: { value: [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)] },
};

const PARS = /* glsl */ `
uniform sampler2D shTex;
uniform vec3 shU, shV;
uniform vec4 shForm, shWind, shDrift;
uniform vec4 shEave;
uniform vec2 shEdge;
uniform float shNight;
#if NUM_SPOT_LIGHTS > 0
uniform vec3 shPool[2];
// A lantern sheds its light all around, so that it has no edge but runs out slowly.
void lanternInfo(const in SpotLight l, vec3 pool, vec3 at, vec3 seen_, out IncidentLight light) {
  light.direction = normalize(l.position - seen_);
  light.color = l.color * exp(-pow(length(at.xz - pool.xy) / pool.z, 1.6));
  light.visible = true;
}
uniform vec4 shLamp[2];
uniform vec3 shLampLight[2];
vec3 lampsNear(vec3 at, vec3 n) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < 2; i++) {
    vec3 l = shLamp[i].xyz - at;
    float d2 = dot(l, l), d = sqrt(d2);
    sum += shLampLight[i] * max(dot(n, l) / d, 0.) * (1. - shLamp[i].w * smoothstep(.72, .97, l.y / d)) / (d2 + .3);
  }
  return sum;
}
#endif
#if defined(SHADE_GROUND) && NUM_SPOT_LIGHTS > 0
uniform sampler2D shSoft[2];
uniform vec2 shSwing[2];
uniform vec3 shLantern, shHang[2];
uniform vec4 shBall;
float lanternLight(sampler2D soft, vec2 p) {
  vec2 uv = p * shLantern.x + .5, d = vec2(.8, .3) / vec2(textureSize(soft, 0));
  float seen_ = texture2D(soft, uv + d).r + texture2D(soft, uv - d).r + texture2D(soft, uv + vec2(-d.y, d.x)).r + texture2D(soft, uv + vec2(d.y, -d.x)).r;
  return mix(1., .25 * seen_, shLantern.y);
}
// How much of a lantern is seen past the ball.
float pastBall(vec3 lamp, vec3 at) {
  if (shBall.w <= 0.) return 1.;
  vec3 to = shBall.xyz - at, way = lamp - at;
  float far_ = length(way), along = max(dot(to, way) / far_, 0.);
  float soft = shLantern.z * along / (far_ - along) + .02;
  return 1. - shLantern.y * min(shBall.w * shBall.w / (soft * soft), 1.) * (1. - smoothstep(-soft, soft, length(to - way * along / far_) - shBall.w));
}
#endif
float shadeLeaves(vec3 w) {
  if (shForm.z + shForm.w <= 0.) return 1.;
  vec2 q = vec2(dot(w, shU), dot(w, shV));
  #ifdef SHADE_PLAIN
  vec2 sway = shWind.xy * 1.1 + shWind.w * vec2(sin(shWind.z + q.y * .5), cos(shWind.z * .81 + q.x * .5));
  float crown = min(texture2D(shTex, (q + sway) * shForm.x).r * shDrift.z, 1.);
  #else
  vec2 f = texture2D(shTex, q * .017 + .31).ba;           // which bough this is: each moves in its own time
  vec2 sway = shWind.xy * (.6 + f.y) + shWind.w * vec2(sin(shWind.z + f.x * 15.), cos(shWind.z * .81 + f.y * 15.));
  float gust = texture2D(shTex, q * .041 + shDrift.xy).b;  // gaps open and close as a gust goes through
  float crown = clamp(texture2D(shTex, (q + sway) * shForm.x).r * (shDrift.z + shDrift.w * (gust - .5)), 0., 1.);
  #endif
  float near_ = texture2D(shTex, (q + sway * 1.9) * shForm.y).g;
  float t = mix(1., crown, shForm.z) * mix(1., near_, shForm.w);
  t = mix(t, 1., smoothstep(shEdge.x, shEdge.y, length(w.xz)));
  if (shEave.w > 0.) {
    float tiles = abs(sin(dot(q, vec2(-shEave.y, shEave.x)) * .95));      // the round ends of the roof tiles
    t *= smoothstep(-shEave.w, shEave.w, dot(q, shEave.xy) - shEave.z + .45 * tiles);
  }
  return t;
}
`;

const LIGHTS = THREE.ShaderChunk.lights_fragment_begin
  .replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    `getDirectionalLightInfo( directionalLight, directLight );
		#if UNROLLED_LOOP_INDEX == 0
		directLight.color *= shLeaves * mix( vec3( SHADE_SELF ), vec3( 1. ), shNight );
		#endif`,
  )
  .replace(
    'getPointLightInfo( pointLight, geometryPosition, directLight );',
    `getPointLightInfo( pointLight, geometryPosition, directLight );
		directLight.color *= SHADE_SELF;`,
  )
  .replace(
    'getSpotLightInfo( spotLight, geometryPosition, directLight );',
    // The shadows that the ground throws on itself have been painted for the first of the lanterns.
    `lanternInfo( spotLight, shPool[ i ], shAt, geometryPosition, directLight );
		directLight.color *= UNROLLED_LOOP_INDEX == 0 ? vec3( SHADE_SELF ) : .5 + .5 * vec3( SHADE_SELF );`,
  )
  .replace(
    /(directLight\.color \*= [^;]*spotShadowMap[^;]*;)/,
    `#ifdef SHADE_GROUND
			directLight.color *= lanternLight( shSoft[ i ], shAt.xz + shSwing[ i ] ) * pastBall( shHang[ i ], shAt ) * ( .3 + .7 * gStand );
		#else
			$1
		#endif`,
  )
  .concat(`
#if NUM_SPOT_LIGHTS > 0
reflectedLight.directDiffuse += lampsNear( shAt, inverseTransformDirection( geometryNormal, viewMatrix ) ) * material.diffuseColor;
#endif
`);

/**
 * Most of the picture is wholly in or wholly out of a shadow, and five samples are enough
 * to tell. Only along the edges are the other sixteen worth their price, and on a slow
 * machine not even there, except where the light is worked out once and kept (SHADE_FINE).
 */
const SHADOWS = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
  /(#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \))([\s\S]*?)(#elif defined\( SHADOWMAP_TYPE_VSM \))/,
  (_, head: string, body: string, tail: string) => `${head}
		vec2 probe = 1.5 / shadowMapSize;
		shadow = .2 * ( texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) +
			texture2DCompare( shadowMap, shadowCoord.xy + probe, shadowCoord.z ) +
			texture2DCompare( shadowMap, shadowCoord.xy - probe, shadowCoord.z ) +
			texture2DCompare( shadowMap, shadowCoord.xy + vec2( probe.x, - probe.y ), shadowCoord.z ) +
			texture2DCompare( shadowMap, shadowCoord.xy + vec2( - probe.x, probe.y ), shadowCoord.z ) );
		#if ! defined( SHADE_PLAIN ) || defined( SHADE_FINE )
		if ( shadow > .1 && shadow < .9 ) {
			${body}
		}
		#endif
		${tail}`,
);

let plain = false;
/** Add to `customProgramCacheKey` of a material that uses `shade`. It changes with the quality. */
export let SHADE_KEY = 'shade';
/** Chooses how much shade may cost in all programs that are built from now on. */
export function shadeFor(quality: Quality) {
  plain = quality === 'low';
  SHADE_KEY = plain ? 'plain shade' : 'shade';
}

/**
 * Call inside `onBeforeCompile` of any MeshStandardMaterial or MeshPhysicalMaterial.
 * A material that already knows how much light its own relief lets through can define
 * SHADE_SELF.
 */
export function shade(s: Shader) {
  Object.assign(s.uniforms, shadeUniforms);
  // The ground is the one thing that knows what stands on it.
  const ground = 'coMap' in s.uniforms;
  s.fragmentShader = (plain ? '#define SHADE_PLAIN\n' : '') + (ground ? '#define SHADE_GROUND\n' : '') + s.fragmentShader
    .replace('#include <lights_pars_begin>', `#include <lights_pars_begin>\n${PARS}`)
    .replace('#include <shadowmap_pars_fragment>', SHADOWS)
    .replace(
      '#include <lights_fragment_begin>',
      `#ifndef SHADE_SELF
         #define SHADE_SELF 1.
       #endif
       vec3 shAt = cameraPosition - vViewPosition * mat3( viewMatrix );
       float shLeaves = shadeLeaves( shAt );
       ${LIGHTS}`,
    )
    // The hemisphere light is the diffuse sky; the map is there to be mirrored.
    .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', ''));
}
