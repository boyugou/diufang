import * as THREE from 'three';
import { ORDER, Rand, rgb, type Kit, type Part } from './kit';
import { pose } from './litter';
import { MARGIN, shoreline } from './river';

const STEPS = 25;

/** A wagtail has run along the edge of the water, one foot before the other, stopped, and gone on. */
export function wagtail(kit: Kit): Part {
  const plane = kit.keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const m = kit.surface(
    {
      name: 'wagtail',
      relief: true,
      crisp: true,
      decal: true,
      fragment: /* glsl */ `
        float toe(vec2 p, vec2 a, vec2 b, float w){ vec2 q = p-a, d = b-a; float h = clamp(dot(q,d)/dot(d,d), 0., 1.); return length(q-d*h)-w*(1.-.45*h); }
        float print(vec2 p){
          float d = min(min(toe(p, vec2(0.), vec2(.31,.01), .030), toe(p, vec2(0.), vec2(.22,.17), .026)), min(toe(p, vec2(0.), vec2(.22,-.16), .026), toe(p, vec2(0.), vec2(-.33,.03), .022)));
          return min(d, length(p)-.045) + .022*(noise(vec3(p*15.,2.))-.5);
        }
        float relief(vec3 q){ float d = print(q.xz); return .62*(-.030*smoothstep(.045,-.03,d) + .010*exp(-pow((d-.065)/.028,2.))); }
        void surf(inout Surf s){
          float d = print(vQ.xz), deep = smoothstep(.025,-.012,d);
          s.colour = mix(${rgb('#a99d87')}, ${rgb('#7c705c')}, deep)*(.9+.2*noise(vQ*90.));
          s.rough = .9;
          s.alpha = max(.85*deep, .55*smoothstep(.12,.05,d));
        }`,
    },
    { transparent: true, depthWrite: false },
  );
  const mesh = kit.keep(new THREE.InstancedMesh(plane, m, STEPS));
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = ORDER.solid;
  const at = new THREE.Matrix4();
  return {
    object: mesh,
    place(l) {
      const r = new Rand(19);
      const from = l.tall ? 4.6 : 9.6;
      const way = (x: number) => -l.clear.z - MARGIN + shoreline(x) + 0.92 + 0.10 * Math.sin(x * 0.8 + 1);
      let x = from;
      mesh.count = 0;
      for (let i = 0; i < STEPS; i++) {
        // it hesitates once, with both feet side by side
        const stop = i === 15;
        x -= stop ? 0.12 : 0.47 + r.near(0, 0.05);
        const turn = Math.PI - Math.atan(-(way(x - 0.2) - way(x + 0.2)) / 0.4) + r.near(0, 0.16);
        const side = i % 2 ? 1 : -1;
        const spot = l.at(x, way(x) + side * 0.075);
        const size = l.blank(spot.x, spot.z, 0.3) && l.free(x, way(x), 0.06) ? 0.46 : 0;
        mesh.setMatrixAt(mesh.count++, pose(at, spot.x, 0.002, spot.z, { turn, size }));
      }
    },
  };
}
