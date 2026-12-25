import type { Tree } from './crown';
import type { Paint } from './ground/painter';
import type { TableOf } from './ground/tabletop';
import { loess } from './places/loess';
import type { Kit, Part } from './props/kit';
import type { Lamp } from './props/lamp';
import { Stock } from './stock';
import type { SceneId } from './types';

/** What belongs to one place alone. The hour of the day there is in env/moods.ts. */
export interface Place {
  /** what its bare ground is painted with */
  ground: Paint;
  /** what the light comes through on its way to the board */
  tree: Tree;
  /** What lies around the board and drifts through the air. If all light comes from a flame, it says where that is. */
  props: (kit: Kit) => Part[] | Lamp;
  /** where the board is on a table, and all else lies on it, too */
  table?: TableOf;
}

/** Where everybody begins is there from the start. The others are fetched when somebody goes there. */
export const places = new Stock<SceneId, Place>(
  { loess },
  {
    wheat: () => import('./places/wheat').then((m) => m.wheat),
    slate: () => import('./places/slate').then((m) => m.slate),
    brick: () => import('./places/brick').then((m) => m.brick),
    shore: () => import('./places/shore').then((m) => m.shore),
    rain: () => import('./places/rain').then((m) => m.rain),
    snow: () => import('./places/snow').then((m) => m.snow),
    kang: () => import('./places/kang').then((m) => m.kang),
    lamp: () => import('./places/lamp').then((m) => m.lamp),
    lantern: () => import('./places/lantern').then((m) => m.lantern),
  },
);
