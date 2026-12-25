/** For `lit` of a `Kind`. The shade is so blue that a thing nearly black would look dyed in it, even with half of the blue gone. */
export const UNDYED = /* glsl */ `
irradiance = pale(irradiance);
reflectedLight.indirectDiffuse = pale(reflectedLight.indirectDiffuse);
reflectedLight.indirectSpecular = pale(reflectedLight.indirectSpecular);
`;

/**
 * For `lit` as well: light that went into a piece on the other side and comes out again. The `glsl` of the `Kind`
 * then also defines `vec3 seep(vec3 l, vec3 n)`: how much of the light from l leaves a face that looks to n.
 * The large bias in the shadows leaves out the piece's own and keeps those of other things.
 */
export const THROUGH = /* glsl */ `
#if NUM_DIR_LIGHTS > 0
{
  DirectionalLight sun = directionalLights[0];
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  DirectionalLightShadow s = directionalLightShadows[0];
  if (receiveShadow) sun.color *= getShadow(directionalShadowMap[0], s.shadowMapSize, s.shadowIntensity, -.04, s.shadowRadius, vDirectionalShadowCoord[0]);
  #endif
  reflectedLight.directDiffuse += sun.color*shLeaves*seep(sun.direction, normal);
}
#endif
#if NUM_POINT_LIGHTS > 0
{
  IncidentLight flame;
  getPointLightInfo(pointLights[0], geometryPosition, flame);
  #if defined(USE_SHADOWMAP) && NUM_POINT_LIGHT_SHADOWS > 0
  PointLightShadow s = pointLightShadows[0];
  if (receiveShadow) flame.color *= getPointShadow(pointShadowMap[0], s.shadowMapSize, s.shadowIntensity, -.03, s.shadowRadius, vPointShadowCoord[0], s.shadowCameraNear, s.shadowCameraFar);
  #endif
  reflectedLight.directDiffuse += flame.color*seep(flame.direction, normal);
}
#endif
`;
