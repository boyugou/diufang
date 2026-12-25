/**
 * For `lit` of a kind that is made of metal, in places at least. No light goes into metal: it mirrors all there is, in its own
 * colour. The skin says where, in a variable of its own: `metal` is 0 on paint, rust and dirt, and 1 where metal is bare.
 */
export const MIRROR = /* glsl */ `
{
  float bare = metal*(1. - smoothstep(.72, 1., piece.rough));
  vec2 share = DFGApprox(normal, geometryViewDir, material.roughness);
  reflectedLight.directDiffuse *= 1. - bare;
  // So far it was mirrored as by paint, which gives back a twenty-fifth.
  reflectedLight.directSpecular *= mix(vec3(1.), 25.*diffuseColor.rgb, bare);
  reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, pale(radiance)*(diffuseColor.rgb*share.x + share.y), bare);
  reflectedLight.indirectSpecular *= 1. - bare;
}
`;
