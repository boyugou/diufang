import * as THREE from 'three';
import { flame } from './flame';
import { Rand, rgb, type Kit, type Part } from './kit';
import type { Spot } from './layout';
import { leafGeometry, type LeafForm } from './leaf';
import { Litter } from './litter';
import { moths } from './moth';
import { huskMaterial, peanutMaterial, peanutShells, sunflowerHusks } from './nuts';
import { oilLamp } from './oillamp';

const UP = new THREE.Vector3(0, 1, 0);

/** The papery red skin of a peanut. */
const SKIN: LeafForm = { length: 0.17, width: 0.13, outline: (u) => Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 0.5) * (1 + 0.16 * Math.sin(u * 17)), stalk: 0, rows: 10, cols: 4 };

export interface Lamp {
  parts: Part[];
  /** The middle of the flame, in the world. */
  flame: THREE.Vector3;
  glow(): number;
}

export function lamp(kit: Kit): Lamp {
  const fire = flame(kit);
  const l = oilLamp(kit, fire);
  const at = new THREE.Vector3();
  /** Keeps the flame on the wick, wherever the lamp is on its way to. */
  const light = () => fire.at.copy(l.wick).applyMatrix4(l.object.matrix);
  const insects = moths(kit, fire);
  /** Where the lamp stands in the plan. */
  const stand: Spot = { x: 0, z: 0 };

  const shells = new Litter(kit, peanutShells(kit), peanutMaterial(kit), 20);
  const husks = new Litter(kit, sunflowerHusks(kit), huskMaterial(kit), 36, { strewn: true });
  const skins = new Litter(
    kit,
    kit
      .shapes([
        { fold: 0.5, roll: 1.6, bow: 0.6, twist: 0.4, wave: 0.01 },
        { fold: -0.3, roll: -1.2, bow: -0.5, twist: -0.6, wave: 0.012 },
      ])
      .map((c, i) => leafGeometry(kit, SKIN, c, new Rand(81 + i))),
    kit.surface(
      {
        name: 'skin',
        thin: 0.022,
        fragment: /* glsl */ `void surf(inout Surf s){ float n = noise(vQ*30.); s.colour = mix(${rgb('#553527')}, ${rgb('#8a6350')}, n); s.rough = .6; s.through = s.colour*.5; }`,
      },
      { side: THREE.DoubleSide },
    ),
    20,
    { strewn: true },
  );

  return {
    flame: at,
    glow: () => fire.uniforms.uGlow.value,
    parts: [
      {
        object: l.object,
        place(area) {
          // Behind the board, spout towards the players. In the corner away from the pile that lies
          // on that side, or the pile would throw its shadow across the board.
          const [x, z, turn] = area.tall ? [area.clear.x - 1.35, -area.clear.z - 1.08, 4.45] : [-3.75, -area.clear.z - 0.84, -0.95];
          Object.assign(stand, { x, z });
          // The ground is painted for a light at this very spot. It stays there even if the lamp has to leave the picture.
          const spot = area.at(x, z);
          at.copy(l.wick).applyAxisAngle(UP, turn).add({ x: spot.x, y: 0.3, z: spot.z });
          // All light here comes from its flame, and even cut by a plaque it tells from where.
          area.touch(area.stand(l.object, x, z, turn, l.radius + 0.1, { behind: true }), 0.95, 0.95, 0, 0.8, l.foot / 0.95);
          l.object.updateMatrix();
          light();
        },
        update(dt, time) {
          light();
          fire.update(dt, time);
        },
      },
      {
        object: insects.object,
        place(area) {
          const side = area.tall ? -1 : 1;
          const perches = [{ x: stand.x + 1.75 * side, z: stand.z - 0.45, turn: 2.2 }, { x: stand.x - 1.35 * side, z: stand.z - 0.1, turn: 0.6 }];
          for (const p of perches) area.take(p.x, p.z, 0.32);
          insects.settle(perches.map((p) => ({ ...p, ...area.at(p.x, p.z, stand) })));
        },
        update: (_, time) => insects.fly(time),
      },
      {
        object: shells.object,
        place(area) {
          const p = new Rand(17);
          for (const litter of [shells, husks, skins]) litter.begin(area);
          // whoever sits by the lamp has been eating: one heap there, a few by the other corner
          const piles = area.tall
            ? [{ x: -0.5, z: -area.clear.z - 0.62, n: 11, wide: 1.0 }, { x: 1 - area.clear.x, z: area.clear.z + 0.5, n: 5, wide: 0.7 }]
            : [{ x: -0.7, z: -area.clear.z - 0.85, n: 11, wide: 1.25 }, { x: area.clear.x - 1.6, z: -area.clear.z - 0.75, n: 5, wide: 0.9 }, { x: area.clear.x - 2.6, z: area.clear.z + 0.6, n: 4, wide: 0.9 }];
          for (const pile of piles) {
            const strew = (n: number, size: number, keep: boolean, put: (at: Spot, i: number) => void) => {
              for (let i = 0; i < n; i++)
                for (let tries = 0; tries < 40; tries++) {
                  const [x, z] = [pile.x + p.near(0, 1.7) * pile.wide, pile.z + p.near(0, 0.75) * pile.wide];
                  if (!area.free(x, z, size)) continue;
                  if (keep) area.take(x, z, size);
                  put(area.at(x, z, pile), i);
                  break;
                }
            };
            strew(pile.n, 0.27, true, (at, i) =>
              // the last kind is a nut still whole
              shells.put(i % 9 === 4 ? 4 : Math.floor(p.next() * 4), at, { turn: p.next() * 6.28, size: p.range(0.86, 1.1) }, [p.next(), p.next(), 0, 0], [0.4, 0.2, 0.5]),
            );
            strew(pile.n * 1.7, 0.08, false, (at) => husks.put(Math.floor(p.next() * 3), at, { turn: p.next() * 6.28, size: p.range(0.85, 1.15) }, [p.next(), 0, 0, 0], [0.17, 0.09, 0.4]));
            strew(pile.n, 0.08, false, (at, i) => skins.put(i, at, { turn: p.next() * 6.28, size: p.range(0.7, 1.2) }, [0, 0, 0, 0]));
          }
          for (const litter of [shells, husks, skins]) litter.done();
        },
      },
      { object: husks.object },
      { object: skins.object },
    ],
  };
}
