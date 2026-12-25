import { board, type Cue, type Recipe } from './board';
import { RATE, type Samples } from './dsp';
import type { SoundName } from './index';
import { music } from './music';
import { sing } from './serve';
import { yard } from './space';
import { ui } from './ui';
import { wild } from './wild';

/** Which way into the desk a sound takes, and the recipes that belong there. */
const BUSES = { board, music, touch: ui };
export type BusName = keyof typeof BUSES;
const RECIPES = Object.fromEntries(
  Object.entries(BUSES).flatMap(([bus, recipes]) => Object.entries(recipes).map(([sound, recipe]) => [sound, { bus, recipe }])),
) as Record<SoundName, { bus: BusName; recipe: Recipe }>;

const NATURE = { ...wild, yard };
export type Nature = keyof typeof NATURE;

/** Something that belongs to the place, by its name. */
export interface Voice {
  nature: string;
  rate: number;
  with?: number[];
}
/** A sound of the game, or something that belongs to the place. */
export type Order = { sound: SoundName; cue: Cue } | Voice;

/** One stretch of finished sound. A phrase has many of them. */
export interface Piece {
  bus?: BusName;
  /** seconds after the start of the phrase */
  at: number;
  pan: number;
  rate: number;
  channels: Samples[];
}

/** Makes what was ordered, the earliest piece first. */
export function* fill(order: Order): Generator<Piece | undefined, void> {
  if (!('sound' in order)) return yield* sing(NATURE, order);
  const { bus, recipe } = RECIPES[order.sound];
  for (const { at, pan = 0, make } of recipe(order.cue).sort((a, b) => a.at - b.at)) yield { bus, at, pan, rate: RATE, channels: [make(RATE)] };
}
