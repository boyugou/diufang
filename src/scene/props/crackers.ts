import * as THREE from 'three';
import { Rand, type Kit } from './kit';
import { join, lathe, net, part } from './net';
import { tube } from './tube';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

enum Of { Paper, End, Fuse, Tag }

const [LONG, THICK] = [0.44, 0.052];
/** Where the string lies, along x. */
const PATH = [V(-1.62, 0, 0.2), V(-1.1, 0, -0.12), V(-0.5, 0, -0.16), V(0.05, 0, 0.1), V(0.6, 0, 0.17), V(1.15, 0, -0.06), V(1.55, 0, -0.2)];
export const STRING = { long: 1.95, wide: 0.52 };

/** A string of firecrackers as it came out of its wrapping: two rows plaited along one fuse, and nobody has lit it yet. */
export function crackers(kit: Kit): THREE.Mesh {
  const r = new Rand(503);
  const curve = new THREE.CatmullRomCurve3(PATH, false, 'centripetal');
  const parts: THREE.BufferGeometry[] = [];
  const sides = kit.fine(9, 5);
  const up = V(0, 1, 0);
  const q = new THREE.Quaternion();
  const pairs = 34;
  for (let i = 0; i < pairs; i++) {
    const t = (i + 0.5) / pairs;
    const [at, way] = [curve.getPointAt(t), curve.getTangentAt(t)];
    for (const side of [-1, 1]) {
      const a = side * r.near(0.82, 0.24);
      const dir = V(way.x * Math.cos(a) - way.z * Math.sin(a), 0, way.x * Math.sin(a) + way.z * Math.cos(a));
      dir.y = r.near(0.02, 0.16);
      // each lies on the last one
      const y = THICK + 0.028 + 0.05 * ((i + (side > 0 ? 0.5 : 0)) % 2) + 0.03 * r.next();
      q.setFromUnitVectors(up, dir.normalize());
      const root = at.clone().add(V(0, y + Math.max(0, -dir.y * LONG), 0)).addScaledVector(dir, 0.03);
      const own = r.next();
      const long = LONG * r.range(0.96, 1.04);
      for (const [line, what] of [[[[THICK * 0.94, 0], [THICK, 0.03], [THICK, long]], Of.Paper], [[[0, 0.012], [THICK * 0.94, 0]], Of.End], [[[THICK, long], [0, long - 0.02]], Of.End]] as [[number, number][], Of][])
        parts.push(part(lathe(line, sides).applyQuaternion(q).translate(root.x, root.y, root.z), what, own));
    }
  }
  const [first, last] = [PATH[0], PATH[PATH.length - 1]];
  const plait = PATH.map((p) => p.clone().setY(0.1));
  parts.push(part(tube(plait, { steps: kit.fine(110, 48), sides: kit.fine(6, 4), radius: (t, a) => 0.022 + 0.007 * Math.sin(a - t * 280) }), Of.Fuse, 0.2));
  // the end that is lit, and a tag of red paper at the other
  const fuse = [V(0, 0.1, 0), V(0.22, 0.08, 0.0), V(0.45, 0.04, 0.14), V(0.6, 0.07, 0.34), V(0.62, 0.17, 0.5)].map((p) => p.add(last));
  parts.push(part(tube(fuse, { steps: kit.fine(44, 18), sides: kit.fine(6, 3), radius: (t, a) => (0.017 + 0.005 * Math.sin(2 * a - t * 90)) * (1 - 0.4 * t) }), Of.Fuse, 0.8));
  parts.push(part(net(kit.fine(10, 4), 2, (u, v, p) => p.set(first.x - 0.05 - 0.5 * v, 0.07 + 0.09 * Math.sin(v * 3.4) + 0.02 * u, first.z + 0.1 + (u - 0.5) * 0.24 - 0.16 * v)), Of.Tag, 0.5));

  return kit.mesh(kit.keep(join(parts)), kit.surface({
    name: 'crackers',
    vertexPars: 'attribute vec4 aWhat; varying vec4 vWhat;',
    vertex: 'vWhat = aWhat;',
    fragment: /* glsl */ `
      varying vec4 vWhat;
      void surf(inout Surf s){
        float a = vWhat.y, v = vWhat.z, own = vWhat.w, f = noise(vQ*34.);
        if(vWhat.x < .5){
          // thin red paper rolled round a tube, with the seam running along it, and the dye not the same on any two
          s.colour = mix(vec3(.30,.012,.012), vec3(.52,.034,.022), hash1(own*91.))*(.70+.5*f);
          float seam = smoothstep(.10, .03, abs(a-1.+4.*hash1(own*37.)));
          s.colour *= 1.-.35*seam;
          s.colour = mix(s.colour, vec3(.60,.30,.24), .35*smoothstep(.62,.9,noise(vQ*vec3(11.)+own*30.)));
          // rubbed pale at the ends
          s.colour = mix(s.colour, vec3(.50,.26,.20), .45*smoothstep(.06, .0, min(v, 1.-v))*f);
          s.rough = .82;
        } else if(vWhat.x < 1.5){
          // stopped with clay
          s.colour = mix(vec3(.33,.27,.20), vec3(.50,.43,.33), f); s.rough = .9; s.open = .75;
        } else if(vWhat.x < 2.5){
          float ply = .5+.5*sin(a*2.-v*(own < .5 ? 280. : 160.));
          s.colour = mix(vec3(.17,.18,.15), vec3(.40,.41,.34), ply*(.6+.5*f)); s.rough = .85;
        } else { s.colour = vec3(.52,.026,.02)*(.8+.4*f); s.rough = .6; }
      }`,
  }, { side: THREE.DoubleSide }));
}
