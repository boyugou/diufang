import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Cue } from '../src/audio/board';
import { RATE } from '../src/audio/dsp';
import { audio, type SoundName } from '../src/audio/index';
import { FLOORS, PIECES } from '../src/audio/materials';
import { fill, type Order, type Piece } from '../src/audio/orders';
import * as kang from '../src/audio/places/kang/voices';
import * as lantern from '../src/audio/places/lantern/voices';
import * as rain from '../src/audio/places/rain/voices';
import * as shore from '../src/audio/places/shore/voices';
import * as wheat from '../src/audio/places/wheat/voices';
import { serve, sing, type Reply, type Request, type Voices } from '../src/audio/serve';
import { Shelf } from '../src/audio/shelf';
import type { PieceId, SceneId } from '../src/scene/types';

const SCENES = Object.keys(FLOORS) as SceneId[];
const cues = SCENES.flatMap((scene) => (Object.keys(PIECES) as PieceId[]).flatMap((pieces) => ([0, 1] as const).map((side): Cue => ({ scene, pieces, side, duration: 0.2 }))));
const ON_THE_BOARD: SoundName[] = ['place', 'lift', 'slide', 'pinch', 'toss', 'bury', 'scratch', 'wipe', 'refuse', 'form', 'line'];
const ELSEWHERE: SoundName[] = ['phase', 'win', 'lose', 'draw', 'tick', 'correct', 'wrong', 'press', 'release', 'hover', 'open', 'close', 'pat', 'stamp'];

const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const mean = (x: Float32Array) => x.reduce((a, b) => a + b, 0) / x.length;
/** Loudest tenth of a second, in dB. */
const loudness = (x: Float32Array) => {
  const n = RATE / 10;
  let most = 0;
  for (let from = 0; from < x.length; from += n / 4) most = Math.max(most, x.subarray(from, from + n).reduce((a, v) => a + v * v, 0) / n);
  return 10 * Math.log10(most);
};
const made = (order: Order) => [...fill(order)].filter((p): p is Piece => !!p);
const heard = (sound: SoundName, cue = cues[0]) => {
  const pieces = made({ sound, cue });
  const out = new Float32Array(Math.max(...pieces.map((p) => Math.ceil(p.at * RATE) + p.channels[0].length)));
  for (const { at, channels } of pieces) channels[0].forEach((v, i) => (out[Math.round(at * RATE) + i] += v));
  return out;
};
const loudOf = (sound: SoundName, cue = cues[0]) => {
  const takes = Array.from({ length: 5 }, () => loudness(heard(sound, cue)));
  return takes.reduce((a, b) => a + b) / takes.length;
};

describe('sounds', () => {
  it.each([...ON_THE_BOARD, ...ELSEWHERE])('%s is clean on every ground, with every piece', (sound) => {
    for (const cue of ON_THE_BOARD.includes(sound) ? cues : cues.slice(0, 2))
      for (const { channels } of made({ sound, cue })) {
        const [x] = channels;
        const top = peak(x);
        expect(top).toBeGreaterThan(0.001);
        expect(top).toBeLessThan(0.75);
        expect(Math.abs(x[x.length - 1])).toBeLessThan(1e-6);
        expect(Math.abs(mean(x)) / top).toBeLessThan(1e-3);
      }
  });

  it('never plays the same landing twice', () => {
    const [a, b] = [0, 1].map(() => heard('place'));
    expect(peak(a.map((v, i) => v - (b[i] ?? 0)))).toBeGreaterThan(0.1);
  });

  it('keeps its proportions', () => {
    const [place, form, line, press, hover] = (['place', 'form', 'line', 'press', 'hover'] as const).map((s) => loudOf(s));
    expect(form).toBeGreaterThan(place + 3);
    expect(line).toBeGreaterThan(form);
    expect(press).toBeLessThan(place - 5);
    expect(hover).toBeLessThan(press - 5);
    expect(loudOf('place', cues.find((c) => c.scene === 'snow'))).toBeLessThan(place - 3);
  });

  it('lands the note of a square when the thread is tight', () => {
    const x = heard('form');
    expect(loudness(x.subarray(0.12 * RATE, 0.22 * RATE))).toBeGreaterThan(loudness(x.subarray(0, 0.11 * RATE)) + 6);
  });

  it.each(['leaves', 'cicadas', 'field'] as const)('loops %s without a seam', (nature) => {
    expect(seam(made({ nature, rate: RATE / 2, with: [1800] })[0].channels[0])).toBeLessThanOrEqual(1);
  });
});

/** The step from the end back to the start, beside the largest there is anywhere else. */
function seam(x: Float32Array) {
  let largest = 0;
  for (let i = 1; i < x.length; i++) largest = Math.max(largest, Math.abs(x[i] - x[i - 1]));
  return Math.abs(x[0] - x[x.length - 1]) / largest;
}

describe('the places that bring their own voices', () => {
  const places: Record<string, Voices> = { wheat, shore, rain, kang, lantern };
  const loops = ['straw', 'river', 'roof', 'kettle', 'fire'];
  const numbers: Record<string, number[]> = { straw: [1], drop: [0.6, 3], sparrows: [2900] };
  const voices = Object.entries(places).flatMap(([place, all]) => Object.keys(all).map((nature) => [place, nature] as const));
  const takes = (place: string, nature: string, n: number) =>
    Array.from({ length: n }, () => [...sing(places[place], { nature, rate: RATE / 2, with: numbers[nature] })].flatMap((p) => p!.channels)).flat();

  it.each(voices)('%s: %s is clean', (place, nature) => {
    for (const x of takes(place, nature, 4)) {
      expect(x.every(Number.isFinite)).toBe(true);
      expect(peak(x)).toBeGreaterThan(0.01);
      if (loops.includes(nature)) expect(seam(x)).toBeLessThanOrEqual(1);
      else expect(Math.max(Math.abs(x[0]), Math.abs(x[x.length - 1]))).toBeLessThan(1e-6);
    }
  });

  it('never makes the same wave twice', () => {
    const [a, , b] = takes('shore', 'wave', 2);
    expect(peak(a.map((v, i) => v - (b[i] ?? 0)))).toBeGreaterThan(0.05);
  });
});

describe('the thread', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it('makes the most urgent first, and nothing that was called off', async () => {
    const port = { onmessage: null as ((e: { data: Request<string> }) => void) | null, postMessage: ({ id, piece }: Reply) => void done.push(`${id} ${piece ? 'piece' : 'end'}`) };
    vi.stubGlobal('self', port);
    const done: string[] = [];
    const steps: string[] = [];
    serve(function* (name: string) {
      for (const step of [1, 2]) {
        steps.push(name + step);
        yield;
      }
      yield { at: 0, pan: 0, rate: RATE, channels: [new Float32Array(1)] };
    });
    const post = (data: Request<string>) => port.onmessage!({ data });
    post({ id: 1, job: { urgency: 'later', order: 'wind' } });
    post({ id: 2, job: { urgency: 'soon', order: 'lift' } });
    post({ id: 3, job: { urgency: 'now', order: 'place' } });
    post({ id: 2 });
    await vi.waitFor(() => expect(done).toHaveLength(5));
    expect(steps).toEqual(['place1', 'place2', 'wind1', 'wind2']);
    expect(done).toEqual(['3 piece', '3 end', '2 end', '1 piece', '1 end']);
  });

  it('is not even started while the sound is switched off', () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('there is something to hear');
        }
      },
    );
    audio.setVolume(0, 0);
    audio.unlock();
    audio.play('place');
    expect(() => audio.setVolume(0.5, 0)).toThrow('there is something to hear');
  });
});

describe('the shelf', () => {
  /** A workshop that finishes only when told to. */
  const slow = () => {
    const open: { sound: SoundName; urgency: string; finish(): void }[] = [];
    const shelf = new Shelf((order, urgency, use) => {
      if (!('sound' in order)) throw new Error();
      const job = { sound: order.sound, urgency, finish: () => use({ at: 0, pan: 0, rate: RATE, channels: [new Float32Array([order.cue.duration])] }) };
      open.push(job);
      return () => void (open.includes(job) && open.splice(open.indexOf(job), 1));
    });
    return { shelf, finish: () => open.splice(0).map((o) => (o.finish(), `${o.sound} ${o.urgency}`)) };
  };
  const cue = cues[0];

  it('hands over what it has at once, and has the next one made', () => {
    const { shelf, finish } = slow();
    shelf.fill([['place', cue]]);
    expect(finish()).toEqual(['place soon']);
    let heard = 0;
    shelf.take('place', cue, () => heard++);
    expect(heard).toBe(1);
    expect(finish()).toEqual(['place soon']);
    expect(heard).toBe(1);
  });

  it('has a sound made at once when it has none', () => {
    const { shelf, finish } = slow();
    let heard = 0;
    shelf.take('win', cue, () => heard++);
    expect(heard).toBe(0);
    expect(finish()).toEqual(['win now']);
    expect(heard).toBe(1);
  });

  it('plays a line at another speed only if the difference is small', () => {
    const { shelf, finish } = slow();
    shelf.fill([['slide', cue]]);
    finish();
    const speeds: number[] = [];
    shelf.take('slide', { ...cue, duration: 0.25 }, (_, speed) => speeds.push(speed));
    expect(speeds).toEqual([0.8]);
    finish();
    shelf.take('slide', { ...cue, duration: 1 }, (_, speed) => speeds.push(speed));
    expect(speeds).toHaveLength(1);
    expect(finish()).toEqual(['slide soon', 'slide now']);
    expect(speeds).toEqual([0.8, 1]);
  });

  it('forgets the sounds of the last place, and calls off those still being made', () => {
    const { shelf, finish } = slow();
    shelf.fill([['place', cue]]);
    shelf.fill([]);
    expect(finish()).toEqual([]);
    let heard = 0;
    shelf.take('place', cue, () => heard++);
    expect(heard).toBe(0);
    expect(finish()).toEqual(['place now']);
  });
});
