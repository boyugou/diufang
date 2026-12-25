import * as THREE from 'three';
import { tableHalf } from './ground/table';
import { brick } from './props/brick';
import { Glide } from './props/glide';
import { kang } from './props/kang';
import { Kit, type Part } from './props/kit';
import { lamp } from './props/lamp';
import { lantern } from './props/lantern';
import { Layout } from './props/layout';
import { loess } from './props/loess';
import { rain } from './props/rain';
import { shore } from './props/shore';
import type { Sight } from './props/sight';
import { slate } from './props/slate';
import { snow } from './props/snow';
import { wheat } from './props/wheat';
import type { Clear, Quality, SceneId } from './types';

/** Things lying around the board and drifting through the air. Purely for looks. */
export interface Props {
  readonly group: THREE.Group;
  /** The middle of the flame, in the lamp scene. It moves when the layout does. */
  readonly flame: THREE.Vector3 | null;
  /** How brightly the flame burns at this moment, about 1. */
  readonly glow: number;
  /** Keeps props out of the playing area. Nothing is in its place before the first call. */
  setClear(c: Clear): void;
  /** What is to be seen once the camera has come to rest. `atOnce` if it has already. */
  setSight(sight: Sight, atOnce?: boolean): void;
  /**
   * Keeps props off words carved into the ground: centre x and z, half width and half height, and
   * `turn` as in `Environment.setWords`. With null, what had to make room comes back.
   */
  setWords(box: [x: number, z: number, halfW: number, halfH: number] | null, turn: number): void;
  update(dt: number, time: number): void;
  dispose(): void;
}

const SCENES: Record<Exclude<SceneId, 'lamp'>, (kit: Kit) => Part[]> = { loess, snow, slate, brick, wheat, kang, shore, rain, lantern };
/** Where the board is on a table, and all else lies on it, too. */
const TABLES: SceneId[] = ['slate', 'kang'];

export function createProps(scene: SceneId, q: Quality, o: { still: boolean }): Props {
  const kit = new Kit(q, o.still);
  const layout = new Layout(kit, TABLES.includes(scene) ? tableHalf : undefined);
  const light = scene === 'lamp' ? lamp(kit) : null;
  const parts = scene === 'lamp' ? light!.parts : SCENES[scene](kit);
  const objects = [layout.contacts, ...parts.map((p) => p.object)];
  const group = new THREE.Group();
  group.name = 'props';
  group.add(...objects);

  const glide = new Glide(objects);
  let clear: Clear | null = null;
  let seen = false;
  const settle = (atOnce = false) => {
    if (!clear) return;
    glide.begin();
    const turned = layout.begin(clear);
    for (const p of parts) p.place?.(layout);
    layout.end();
    for (const x of objects) x.updateMatrix();
    glide.end(atOnce || turned || !seen || o.still);
  };

  // With reduced motion everything stays as it was put down.
  const moving = o.still ? [] : parts.filter((p) => p.update);
  return {
    group,
    flame: light?.flame ?? null,
    get glow() {
      return light?.glow() ?? 0;
    },
    setClear(c) {
      clear = { ...c };
      // A table changes size in an instant, and what lies on it has to come along.
      settle(TABLES.includes(scene));
    },
    setSight(sight, atOnce) {
      layout.sight = sight;
      settle(atOnce);
    },
    setWords(box, turn) {
      layout.words = box && { x: box[0], z: box[1], w: box[2], h: box[3], turn };
      settle(!!box);
    },
    update(dt, time) {
      seen = true;
      glide.update(dt);
      for (const p of moving) p.update!(dt, time);
    },
    dispose() {
      group.removeFromParent();
      kit.dispose();
    },
  };
}
