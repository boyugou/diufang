import type { GroundKind } from '../ground';
import type { SceneId } from '../types';
import type { LanternLight } from './lanterns';
import type { Sky } from './sky';

/** One hour of one day in one place. */
export interface Mood {
  ground: GroundKind;
  /** towards the sun or moon */
  sun: [number, number, number];
  /** how far from the playing area things still throw a shadow */
  room: number;
  sunlight: string;
  power: number;
  /** diffuse light from above and from the ground around, and where the sky is most open */
  above: string;
  below: string;
  ambient: number;
  open: [number, number, number];
  exposure: number;
  /** crown and near branch of the tree: how often they repeat, and how dark their shade is */
  crown: [number, number];
  branch: [number, number];
  /** where the shade of the tree ends */
  shade: [number, number];
  /** the shadow of a roof: which way it lies in the plane facing the sun, how far off, how soft its edge is */
  eave?: [number, number, number, number];
  haze: string;
  /** where the haze begins, where it is full, how thick it gets */
  air: [number, number, number];
  /** finest grain in relief and in tone, light seeping through shadow edges, sparkle */
  form: [number, number, number, number];
  /**
   * The oil lamp, in the one scene that has it: how fast its light fades, where it ends, how far
   * above the flame it hangs, and how dark its shadows are, for some light comes back from all around.
   */
  lamp?: { colour: string; power: number; decay: number; reach: number; lift: number; shadow: number };
  lanterns?: LanternLight;
  sky: Sky;
  look: { dust: string; dustAmount: number; mark: string; markLight: boolean; dark: boolean };
}

const loess: Mood = {
  ground: 'loess',
  sun: [-0.62, 0.66, -0.42],
  room: 3,
  sunlight: '#ffecce',
  power: 4.9,
  above: '#a6bbea',
  below: '#7c6c5e',
  ambient: 1.35,
  open: [0.35, 1, 0.4],
  exposure: 2.0,
  crown: [1 / 16, 1],
  branch: [1 / 13, 0.85],
  shade: [14, 19],
  haze: '#e9dcc0',
  air: [12, 62, 0.92],
  form: [1, 1, 0, 0],
  sky: { zenith: '#8fb4dd', horizon: '#e8e0cc', ground: '#7a5c38', glow: '#ffd9a0', tree: 0.95, leaf: '#4d6a22', level: 0.75 },
  look: { dust: '#d9b27c', dustAmount: 1, mark: '#4a2d14', markLight: false, dark: false },
};

const snow: Mood = {
  ground: 'snow',
  sun: [-0.6, 0.46, -0.52],
  room: 10,
  sunlight: '#fff0d6',
  power: 4.2,
  above: '#a3c4ee',
  below: '#c9d8ea',
  ambient: 1.7,
  open: [0.35, 1, 0.4],
  exposure: 2.1,
  crown: [1 / 16, 0.9],
  branch: [1 / 15, 0.85],
  shade: [18, 30],
  haze: '#dfe8f4',
  air: [10, 55, 0.95],
  form: [0.6, 0.35, 1, 6],
  sky: { zenith: '#5b8fd6', horizon: '#dfe9f4', ground: '#cad7ea', glow: '#fff0d8', tree: 0.3, leaf: '#4a433c', level: 0.9 },
  look: { dust: '#f2f6ff', dustAmount: 0.8, mark: '#2f4a78', markLight: false, dark: false },
};

/** The same earth by night: one flame, and a low moon from the side for whatever turns its back on it. */
const lamp: Mood = {
  ground: 'loess',
  sun: [0.85, 0.42, 0.1],
  room: 0,
  sunlight: '#7f9fe6',
  power: 1.4,
  above: '#365890',
  below: '#181d30',
  ambient: 0.7,
  open: [0.5, 1, 0.5],
  exposure: 2.2,
  crown: [1, 0],
  branch: [1, 0],
  shade: [1e3, 1e4],
  haze: '#070b17',
  air: [7, 24, 1],
  form: [0.45, 1, 0, 0],
  lamp: { colour: '#ffb45e', power: 68, decay: 1.65, reach: 30, lift: 2, shadow: 0.72 },
  sky: { zenith: '#0e1738', horizon: '#1c2748', ground: '#120d0a', glow: '#39487a', tree: 0.9, leaf: '#05070c', level: 0.45 },
  look: { dust: '#b98d5c', dustAmount: 0.6, mark: '#e8c48c', markLight: true, dark: true },
};

const slate: Mood = {
  ground: 'slate',
  sun: [-0.42, 0.85, -0.32],
  room: 3,
  sunlight: '#fff6e4',
  power: 2.1,
  above: '#d6dfe2',
  below: '#74796a',
  ambient: 2.1,
  open: [0.5, 1, -0.55],
  exposure: 1.95,
  crown: [1 / 20, 0.85],
  branch: [1 / 15, 0.7],
  shade: [60, 90],
  haze: '#8d9a86',
  air: [40, 120, 0.6],
  form: [0.35, 0.5, 0, 0],
  sky: { zenith: '#c9d6e0', horizon: '#e9eeee', ground: '#4d5348', glow: '#ffffff', tree: 0.85, leaf: '#46602f', level: 1 },
  look: { dust: '#c9c8c0', dustAmount: 0.35, mark: '#e9e7de', markLight: true, dark: false },
};

const brick: Mood = {
  ground: 'brick',
  sun: [-0.74, 0.4, -0.42],
  room: 4.5,
  sunlight: '#ffd39e',
  power: 7.4,
  above: '#a5b4d0',
  below: '#97816a',
  ambient: 1.5,
  open: [0.45, 1, 0.4],
  exposure: 2.05,
  crown: [1 / 21, 0.85],
  branch: [1 / 15, 0.75],
  shade: [40, 80],
  eave: [0.56, 0.83, -4.4, 0.75],
  haze: '#d6c8b8',
  air: [14, 70, 0.85],
  form: [0.5, 0.8, 0, 0],
  sky: { zenith: '#6f93cc', horizon: '#f2d3a6', ground: '#5d5246', glow: '#ffb766', tree: 0.35, leaf: '#5a5a26', level: 0.8 },
  look: { dust: '#e6dfd0', dustAmount: 0.5, mark: '#f4f1e8', markLight: true, dark: false },
};

/** Noon in June, with nothing between the floor and the sun but a stack of straw on one side. */
const wheat: Mood = {
  ground: 'wheat',
  sun: [-0.46, 0.84, -0.28],
  room: 4,
  sunlight: '#fff3dc',
  power: 5.4,
  above: '#b4c6e6',
  below: '#a88f6c',
  ambient: 1.3,
  open: [0.3, 1, 0.35],
  exposure: 1.6,
  crown: [1, 0],
  branch: [1 / 64, 0.96],
  shade: [1e3, 1e4],
  haze: '#efe4cb',
  air: [13, 52, 0.93],
  form: [0.7, 0.7, 0, 0],
  sky: { zenith: '#7ea9de', horizon: '#efe7d3', ground: '#a98c5a', glow: '#fff1cf', tree: 0, leaf: '#8a7a3c', level: 0.9 },
  look: { dust: '#d8c3a0', dustAmount: 0.8, mark: '#4a3018', markLight: false, dark: false },
};

/** Indoors, on a clear morning in the depth of winter. There is no tree: the light comes through the window in the wall. */
const kang: Mood = {
  ground: 'kang',
  sun: [-0.454, 0.515, -0.727],
  room: 3,
  sunlight: '#ffedcf',
  power: 5.6,
  above: '#dcd6cc',
  below: '#9a7c5e',
  ambient: 1.2,
  open: [-0.2, 1, -0.7],
  exposure: 1.95,
  crown: [1 / 26, 0.92],
  branch: [1 / 26, 0.45],
  shade: [1e3, 1e4],
  haze: '#8a7358',
  air: [40, 120, 0.6],
  form: [0.07, 0.22, 0, 0],
  sky: { zenith: '#5d5145', horizon: '#8d7a63', ground: '#6e5436', glow: '#fff0d2', tree: 0, leaf: '#000000', level: 0.8 },
  look: { dust: '#d9cbb2', dustAmount: 0.3, mark: '#f1e6d0', markLight: true, dark: false },
};

/** A clear morning in April. */
const shore: Mood = {
  ground: 'shore',
  sun: [-0.52, 0.5, -0.69],
  room: 6,
  sunlight: '#fff0d8',
  power: 5.2,
  above: '#b3c6e6',
  below: '#8f887c',
  ambient: 1.7,
  open: [0.35, 1, 0.4],
  exposure: 1.95,
  crown: [1, 0],
  branch: [1, 0],
  shade: [1e3, 1e4],
  haze: '#dfe3e2',
  air: [16, 66, 0.92],
  form: [0.8, 0.8, 0, 0.5],
  sky: { zenith: '#4f8ad8', horizon: '#dfeaf2', ground: '#6f6350', glow: '#ffe2b4', tree: 0, leaf: '#5d7a35', level: 0.9 },
  look: { dust: '#c9b99a', dustAmount: 0.35, mark: '#3f3120', markLight: false, dark: false },
};

/** Rain has been falling for days. What light there is comes in from the open side of the eaves. */
const rain: Mood = {
  ground: 'rain',
  sun: [-0.34, 0.62, -0.7],
  room: 3,
  sunlight: '#e4ecf2',
  power: 1.25,
  above: '#c6d3dd',
  below: '#6a6a66',
  ambient: 2.5,
  open: [-0.2, 1, -0.75],
  exposure: 2.0,
  crown: [1, 0],
  branch: [1, 0],
  shade: [1e3, 1e4],
  haze: '#a7b4be',
  air: [12, 52, 0.95],
  form: [0.22, 0.6, 0, 0],
  sky: { zenith: '#b4c1cc', horizon: '#d3dbe0', ground: '#4c4b48', glow: '#e8eef2', tree: 0.3, leaf: '#3a4038', level: 0.95 },
  look: { dust: '#cdd1cf', dustAmount: 0.35, mark: '#f1f4f4', markLight: true, dark: false },
};

/** After dusk on an evening of the New Year: lanterns from two sides, and the last blue of the sky wherever they do not reach. */
const lantern: Mood = {
  ground: 'lantern',
  sun: [0.3, 0.85, 0.42],
  room: 3,
  sunlight: '#95a1b8',
  power: 0.22,
  above: '#6a7080',
  below: '#3f353c',
  ambient: 0.85,
  open: [0.2, 1, 0.35],
  exposure: 2.1,
  crown: [1, 0],
  branch: [1, 0],
  shade: [1e3, 1e4],
  haze: '#2c2f38',
  air: [11, 36, 1],
  form: [0.6, 0.9, 0, 0.6],
  lanterns: {
    shadow: 0.94,
    radius: 2.1,
    hang: [
      { at: [-10, 8.6, -7.5], pool: [-0.6, 0.5, 7.4], colour: '#ffbf94', power: 4.3, aim: [-3.2, -2.4] },
      { at: [11.5, 8.2, -3], pool: [1.2, 0.6, 7], colour: '#ffcfa4', power: 3.2, aim: [3.8, -0.8] },
    ],
  },
  sky: { zenith: '#252b39', horizon: '#495063', ground: '#1a1512', glow: '#697186', tree: 0.5, leaf: '#0a0d16', level: 0.5 },
  look: { dust: '#cfc8bd', dustAmount: 0.5, mark: '#f2ede2', markLight: true, dark: false },
};

export const MOODS: Record<SceneId, Mood> = { loess, snow, lamp, slate, brick, wheat, kang, shore, rain, lantern };
