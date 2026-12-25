import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rgb, type Kit } from './kit';
import { field } from './layout';
import { tube } from './tube';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * A bough that has been in the river for years: no bark, ends worn round, two side branches broken off and one left.
 * `aGrain` is where a spot is in the wood: across the grain, and with z along it.
 */
function driftwood(kit: Kit): THREE.BufferGeometry {
  const limb = (path: THREE.Vector3[], thick: (t: number) => number, seed: number, steps: number) => {
    const long = new THREE.CatmullRomCurve3(path, false, 'centripetal').getLength();
    // the water has worn the ends to a blunt round
    const worn = (t: number) => (1 - (1 - Math.min(1, (Math.min(t, 1 - t) * long) / (1.15 * thick(t)))) ** 2.2) ** 0.5;
    const g = tube(path, {
      steps: kit.fine(steps, 12),
      sides: kit.fine(22, 9),
      radius(t, a) {
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const lump = field(c * 0.9 + seed * 2, s * 0.9 + t * long) - 0.5;
        const ridge = field(c * 2.2 + seed + 0.5 * t * long, s * 2.2 + t * long * 0.3) - 0.5;
        return thick(t) * worn(t) * (1 + 0.26 * lump + 0.2 * ridge);
      },
    });
    const round = g.attributes.aRound;
    const grain: number[] = [];
    // the fibres wind slowly round it, and at an end they are cut across
    for (let i = 0; i < round.count; i++) {
      const t = round.getY(i);
      const [a, r] = [round.getX(i) + 0.22 * t * long, thick(0.4) * worn(t)];
      grain.push(Math.cos(a) * r + seed, Math.sin(a) * r, t * long + seed * 5);
    }
    g.setAttribute('aGrain', new THREE.Float32BufferAttribute(grain, 3));
    return g.deleteAttribute('aRound');
  };
  const parts = [
    limb([V(-2.7, 0.2, 0.5), V(-1.7, 0.26, 0.16), V(-0.6, 0.24, -0.16), V(0.6, 0.22, -0.1), V(1.7, 0.36, 0.22), V(2.6, 0.62, 0.26), V(3.2, 0.92, 0.04)], (t) => 0.3 - 0.2 * t + 0.05 * Math.exp(-(((t - 0.53) / 0.06) ** 2)) + 0.045 * Math.exp(-(((t - 0.23) / 0.045) ** 2)), 1, 140),
    limb([V(0.5, 0.24, -0.1), V(1.15, 0.24, -0.5), V(1.9, 0.12, -0.8), V(2.5, 0.08, -1.25)], (t) => 0.13 - 0.08 * t + 0.07 * Math.exp(-9 * t), 4, 44),
    limb([V(-1.38, 0.2, 0.0), V(-1.36, 0.44, 0.13), V(-1.29, 0.57, 0.22)], (t) => 0.062 + 0.13 * Math.exp(-6 * t), 7, 18),
    limb([V(1.7, 0.34, 0.2), V(1.93, 0.5, 0.48), V(2.0, 0.55, 0.72)], (t) => 0.055 + 0.07 * Math.exp(-6 * t), 9, 18),
  ];
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return kit.keep(g.translate(0, -0.07, 0));
}

const size = new THREE.Vector2();

export function driftwoodMesh(kit: Kit): THREE.Mesh {
  // How large a pixel is at a distance of one. The shader could work that out by itself, but not where two triangles meet.
  const pixel = { value: 0 };
  const mesh = kit.mesh(driftwood(kit), driftwoodMaterial(kit, pixel));
  mesh.onBeforeRender = (r, _, camera) => void (pixel.value = 2 / (camera.projectionMatrix.elements[5] * r.getDrawingBufferSize(size).y));
  // the shadow map is too coarse for a round thing in a low sun
  mesh.receiveShadow = false;
  return mesh;
}

function driftwoodMaterial(kit: Kit, uPixel: THREE.IUniform<number>) {
  return kit.surface({
    name: 'driftwood',
    relief: true,
    crisp: true,
    uniforms: { uPixel },
    vertexPars: 'attribute vec3 aGrain; varying vec3 vStand;',
    vertex: 'vQ = aGrain; vStand = (modelMatrix*vec4(position, 1.)).xyz;',
    fragment: /* glsl */ `
      varying vec3 vStand; uniform float uPixel;
      float fibre(vec3 q, float across, float along){ return noise(vec3(q.xy*across, q.z*along)); }
      float pixel(){ return vViewPosition.z*uPixel; }
      // where it dried it has split along the grain: a few long cracks that open in the middle, and fade before they are finer than a pixel
      float split(vec3 q){
        float bent = .07*noise(vec3(q.xy*3., q.z*1.3)), least = 5.*pixel();
        float n = noise(vec3((q.xy + bent)*6.5, q.z*.30)), wide = .19*smoothstep(.45, .70, noise(vec3(q.xy*2.6 + 7., q.z*.42)));
        return smoothstep(wide + least, wide*.35, abs(n-.5) + .004)*smoothstep(.0, 1.6*least, wide);
      }
      // how much of a grain of so many fibres to one unit can be made out: less of it far away, nothing edge on
      float shown(float fibres){ return seen(pixel()*fibres)*smoothstep(.12, .45, abs(dot(normalize(vNormal), normalize(vViewPosition)))); }
      float relief(vec3 q){ return shown(13.)*(.0150*fibre(q, 13., .5) - .018*split(q)) + shown(33.)*.0080*fibre(q, 33., .8) + shown(78.)*.0036*fibre(q, 78., 1.9); }
      void surf(inout Surf s){
        float n = noise(vec3(vQ.xy*3., vQ.z*.8)), wide = fibre(vQ, 13., .5), g = mix(.5, fibre(vQ, 33., .8), shown(33.)), f = mix(.5, fibre(vQ, 78., 1.9), shown(78.));
        vec3 c = mix(${rgb('#a29d95')}, ${rgb('#c3beb5')}, .2+.6*n);
        c *= .62 + .40*wide + .20*g + .16*f;
        c *= 1. - .26*smoothstep(.56, .74, g) - .20*smoothstep(.58, .76, f);      // the soft wood between the rings has gone, and dirt sits there
        c = mix(c, ${rgb('#a08d72')}, .25*smoothstep(.55,.80,noise(vec3(vQ.xy*2.2+3., vQ.z*.9))));      // a trace of its old colour
        c = mix(c, ${rgb('#4f4840')}, .80*split(vQ));
        // damp where it lies in the sand, and some of that has stuck to it
        float low = 1.-smoothstep(.02,.24, vStand.y+.10*(n-.5));
        c *= mix(vec3(1.), vec3(.74,.71,.67), .8*low);
        float sand = smoothstep(.10,.02, vStand.y-.12*(g-.4));
        s.colour = mix(c, ${rgb('#a4977f')}*(.85+.3*f), .85*sand);
        s.rough = .92;
        s.open = mix(.55, 1., smoothstep(.0,.3,vStand.y));
      }`,
  });
}
