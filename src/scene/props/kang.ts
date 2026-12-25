import * as THREE from 'three';
import { steam } from './air';
import { teaBowl } from './celadon';
import { Rand, rest, rgb, type Kit, type Part } from './kit';
import type { Layout, Spot } from './layout';
import { Litter } from './litter';
import { huskMaterial, peanutMaterial, peanutShells, sunflowerHusks } from './nuts';
import { outline } from './sight';

/** A melon seed that nobody has cracked yet. Like its husks it says where on it each point is: angle, length, and 0 for outside. */
function seed(kit: Kit): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, kit.fine(16), kit.fine(12));
  const { position, uv } = g.attributes;
  const at: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const [a, t] = [uv.getX(i) * 2 * Math.PI, 1 - uv.getY(i)];
    const r = 0.066 * Math.sin(Math.PI * t ** 0.78) ** 0.75;
    position.setXYZ(i, (t - 0.5) * 0.27, Math.sin(a) * r * 0.5, Math.cos(a) * r);
    at.push(a, t, 0);
  }
  g.setAttribute('aShell', new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  return rest(g);
}

/** The stone of a red date: a spindle, sharper at one end. */
function dateStone(kit: Kit): THREE.BufferGeometry {
  const n = kit.fine(16);
  const line = Array.from({ length: n + 1 }, (_, i) => new THREE.Vector2(0.064 * Math.sin(Math.PI * (i / n) ** 0.86) ** 1.1, (i / n - 0.5) * 0.4));
  return rest(new THREE.LatheGeometry(line, kit.fine(18)).rotateZ(-Math.PI / 2));
}

function stoneMaterial(kit: Kit) {
  return kit.surface({
    name: 'date stone',
    relief: true,
    crisp: true,
    vertexPars: 'attribute vec4 aKind; varying vec4 vKind;',
    vertex: 'vKind = aKind;',
    fragment: /* glsl */ `
      varying vec4 vKind;
      // short wrinkles that run from point to point and into one another
      float furrow(vec3 q){
        vec2 a = normalize(q.yz+1e-5);
        float n = noise(vec3(a*3., q.x*14.+vKind.x*30.));
        float k = abs(noise(vec3(a*(4.2+n), q.x*17.+vKind.x*50.))-.5)*2.;
        return smoothstep(.02, .5, k)*(.55+.45*smoothstep(.02, .4, abs(noise(vec3(a*8.5, q.x*26.+vKind.x*20.))-.5)*2.));
      }
      float relief(vec3 q){ return .011*furrow(q); }
      void surf(inout Surf s){
        float n = fbm(vQ*14.+vKind.x*20.);
        vec3 c = mix(${rgb('#33241d')}, mix(${rgb('#6a4d37')}, ${rgb('#836750')}, vKind.x), furrow(vQ)*(.7+.5*n));
        // a little of the date still clings to it
        s.colour = mix(c, ${rgb('#441f1b')}, .7*smoothstep(.56, .74, fbm(vQ*9.+vKind.x*50.)));
        s.rough = .62;
      }`,
  });
}

/** Whether a bar of the interface lies over some of this. */
const barred = ({ sight }: Layout, points: THREE.Vector3[]) => !!sight && sight.share(points, false) < sight.share(points, true);

/** A winter morning at the low table: tea, and what is left where two people have been cracking melon seeds. */
export function kang(kit: Kit): Part[] {
  const tea = teaBowl(kit);
  const shape = outline(tea.object);
  const striped = huskMaterial(kit);
  const seeds = new Litter(kit, [seed(kit)], striped, 12);
  const husks = new Litter(kit, sunflowerHusks(kit), striped, 18, { strewn: true });
  const dates = new Litter(kit, [dateStone(kit)], stoneMaterial(kit), 3, { tall: true });
  const nuts = new Litter(kit, peanutShells(kit).slice(0, 2), peanutMaterial(kit), 2, { tall: true });
  const all = [seeds, husks, dates, nuts];
  return [
    {
      object: tea.object,
      place(l) {
        // Between the board and a bar above it there may be too little room for a bowl. Then it stands further back, where it does not show.
        const snap = (s: Spot) => (barred(l, shape.map((p) => new THREE.Vector3(p.x + s.x, p.y, p.z + s.z))) ? { x: s.x, z: s.z - 2 * tea.radius } : s);
        const at = l.stand(tea.object, l.tall ? l.clear.x - 1.15 : -2.5, -l.clear.z - 0.82, l.tall ? 0.1 : -0.35, tea.radius, { snap });
        l.touch(at, 0.86, 0.86, 0, 0.72, tea.foot / 0.86);
      },
    },
    ...(kit.light ? [] : [steam(kit, tea.object, tea.gap)]),
    {
      object: seeds.object,
      place(l) {
        // There is little room in a tall window. With this number everything finds some.
        const p = new Rand(l.tall ? 153140 : 23);
        for (const litter of all) litter.begin(l);
        // Handfuls: where they lie, how far each has spread, and what is in it. They are behind the board, beside the tea,
        // because in front of it no place is clear of the plaques in every window.
        const handfuls = l.tall
          ? [{ x: 1.42, z: -5.95, wide: 0.5, deep: 0.36, nuts: 1, dates: 2, seeds: 3, husks: 5 }]
          : [
              { x: 0.8, z: -4.36, wide: 0.8, deep: 0.36, nuts: 0, dates: 1, seeds: 7, husks: 11 },
              { x: 2.6, z: -4.4, wide: 0.52, deep: 0.36, nuts: 2, dates: 2, seeds: 0, husks: 3 },
            ];
        for (const h of handfuls) {
          const { x, z } = l.at(h.x, h.z, h);
          const corners = [-1, 1].flatMap((a) => [-1, 1].map((b) => new THREE.Vector3(x + a * (h.wide + 0.15), 0, z + b * (h.deep + 0.12))));
          const shows = +!barred(l, corners);
          const size = (least: number, most: number) => p.range(least, most) * shows;
          /** Finds room for `n` of a kind, each `room` from the others. Most of them lie close together. */
          const drop = (n: number, room: number, put: (at: Spot, turn: number, i: number) => void) => {
            for (let i = 0; i < n; i++)
              for (let tries = 0; tries < 60; tries++) {
                const [x, z] = [h.x + p.near(0, h.wide), h.z + p.near(0, h.deep)];
                if (!l.free(x, z, room)) continue;
                l.take(x, z, room);
                put(l.at(x, z, h), p.next() * 6.28, i);
                break;
              }
          };
          drop(h.nuts, 0.24, (at, turn, i) => nuts.put(i, at, { turn, size: size(0.9, 0.96) }, [p.next(), p.next(), 0, 0], [0.4, 0.2, 0.5]));
          drop(h.dates, 0.13, (at, turn) => dates.put(0, at, { turn, size: size(0.9, 1.08) }, [p.next(), 0, 0, 0], [0.2, 0.1, 0.55]));
          drop(h.seeds, 0.085, (at, turn) => seeds.put(0, at, { turn, size: size(0.92, 1.1) }, [p.next(), 0, 0, 0], [0.17, 0.09, 0.45]));
          drop(h.husks, 0.065, (at, turn) => husks.put(Math.floor(p.next() * 3), at, { turn, size: size(0.88, 1.12) }, [p.next(), 0, 0, 0], [0.17, 0.09, 0.4]));
        }
        for (const litter of all) litter.done();
      },
    },
    ...[husks, dates, nuts].map(({ object }) => ({ object })),
  ];
}
