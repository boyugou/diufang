import * as THREE from 'three';
import { Rand, rgb, type Kit, type Part } from './kit';

/** Husks in the hot air. They hardly fall, turn over and over, and now and then one of them catches the sun. */
export function chaff(kit: Kit, n: number): Part {
  const uTime = { value: 0 };
  const uBox = { value: new THREE.Vector3(10, 5, 8) };
  const g = kit.keep(new THREE.InstancedBufferGeometry());
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const r = new Rand(47);
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => r.next()), 4));
  g.instanceCount = n;
  const m = kit.surface(
    {
      name: 'chaff',
      uniforms: { uTime, uBox },
      vertexPars: /* glsl */ `attribute vec4 aSeed; uniform float uTime; uniform vec3 uBox; varying float vFade; varying float vGlint;
        mat3 about(vec3 k, float a){ float s = sin(a), c = cos(a); vec3 t = (1.-c)*k; return mat3(t*k.x+vec3(c,s*k.z,-s*k.y), t*k.y+vec3(-s*k.z,c,s*k.x), t*k.z+vec3(s*k.y,-s*k.x,c)); }`,
      vertex: /* glsl */ `
        float pace = .55+.9*aSeed.w;
        vec3 at = fract(aSeed.xyz + uTime*pace*vec3(.016, -.010+.006*aSeed.x, .005*(aSeed.y-.3)));
        vFade = smoothstep(0.,.1, at.y)*smoothstep(1.,.8, at.y)*smoothstep(0.,.06, at.x)*smoothstep(1.,.94, at.x);
        at = vec3((at.x*2.-1.)*uBox.x, .12+at.y*at.y*uBox.y, (at.z*2.-1.)*uBox.z);
        at += .30*vec3(sin(uTime*.42*pace+aSeed.y*30.), .6*sin(uTime*.63*pace+aSeed.z*30.), cos(uTime*.37*pace+aSeed.x*30.));
        mat3 turn = about(normalize(aSeed.xyz-.5), uTime*(.8+2.2*aSeed.y)+aSeed.x*40.);
        float size = mix(.020, .046, aSeed.w*aSeed.w);
        transformed = at + turn*vec3(position.xy*vec2(size, size*.34), 0.);
        vec3 facing = turn*vec3(0.,0.,1.), eye = normalize(cameraPosition-at);
        // both of its faces are smooth
        vGlint = pow(abs(dot(facing, normalize(eye + normalize(vec3(-.46,.84,-.28))))), 60.);
        vNormal = normalize((viewMatrix*vec4(facing*sign(dot(facing, eye)), 0.)).xyz);
        // close to the eye it would only be a blur
        vFade *= smoothstep(4., 9., length((viewMatrix*vec4(at, 1.)).xyz));`,
      fragment: /* glsl */ `
        varying float vFade; varying float vGlint;
        void surf(inout Surf s){
          float d = length(vQ.xy*vec2(1., .8+.4*vQ.x));
          s.colour = mix(${rgb('#d2a95a')}, ${rgb('#fff3d2')}, .5+.5*vGlint)*(1.+1.4*vGlint);
          s.rough = .6;
          s.alpha = vFade*(1.-smoothstep(.75, 1., d))*(.55+.45*vGlint);
        }`,
    },
    { transparent: true, depthWrite: false, side: THREE.DoubleSide },
  );
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 6;
  return {
    object: mesh,
    place(l) {
      uBox.value.set(l.clear.x + 4, 4.6, l.clear.z + 5);
    },
    update(_dt, time) {
      uTime.value = time;
    },
  };
}
