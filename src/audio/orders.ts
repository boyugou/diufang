import { board, type Cue, type Recipe } from './board';
import { RATE, type Samples } from './dsp';
import type { SoundName } from './index';
import { music } from './music';
import { yard } from './space';
import { ui } from './ui';
import { village } from './village';
import { water } from './water';
import { wild } from './wild';

/** Which way into the desk a sound takes, and the recipes that belong there. */
const BUSES = { board, music, touch: ui };
export type BusName = keyof typeof BUSES;
const RECIPES = Object.fromEntries(
  Object.entries(BUSES).flatMap(([bus, recipes]) => Object.entries(recipes).map(([sound, recipe]) => [sound, { bus, recipe }])),
) as Record<SoundName, { bus: BusName; recipe: Recipe }>;

const NATURE = { ...wild, ...water, ...village, yard };
export type Nature = keyof typeof NATURE;

/** A sound of the game, or something that belongs to the place. */
export type Order = { sound: SoundName; cue: Cue } | { nature: Nature; rate: number; with?: number[] };

/** One stretch of finished sound. A phrase has many of them. */
export interface Piece {
  bus?: BusName;
  /** seconds after the start of the phrase */
  at: number;
  pan: number;
  rate: number;
  channels: Samples[];
}

/** Makes what was ordered, the earliest piece first. Whenever it yields, something more urgent may go first. */
export function* fill(order: Order): Generator<Piece | undefined, void> {
  if ('sound' in order) {
    const { bus, recipe } = RECIPES[order.sound];
    for (const { at, pan = 0, make } of recipe(order.cue).sort((a, b) => a.at - b.at)) yield { bus, at, pan, rate: RATE, channels: [make(RATE)] };
    return;
  }
  const { rate } = order;
  const work: (rate: number, ...o: number[]) => ReturnType<(typeof NATURE)[Nature]> = NATURE[order.nature];
  const made = work(rate, ...(order.with ?? []));
  const sound = 'next' in made ? yield* made : made;
  yield { at: 0, pan: 0, rate, channels: Array.isArray(sound) ? sound : [sound] };
}
