import type { Side } from '../engine/engine';
import type { PiecesId, SceneId } from '../scene/types';
import { Ambience } from './ambience';
import type { Cue } from './board';
import { Desk } from './desk';
import type { PlayOptions, SoundName } from './index';
import { Shelf } from './shelf';
import { sounds, type Open } from './workshop';

/** Sounds that answer a hand or something seen on the board. Music can wait the moment it takes to make. */
const TOUCH: SoundName[] = ['press', 'release', 'hover', 'pat', 'stamp', 'place', 'lift', 'slide', 'pinch', 'toss', 'bury', 'scratch', 'refuse'];

/** How much of a sound comes back from the walls and trees around. Snow swallows nearly all of it. */
const ECHO: Record<SceneId, number> = { loess: 0.1, wheat: 0.06, slate: 0.2, brick: 0.16, shore: 0.04, rain: 0.22, snow: 0.03, kang: 0.12, lamp: 0.14, lantern: 0.18 };

/** All sound of the game on one audio context. `rich` is for machines with power to spare. */
export class Player {
  private desk: Desk;
  private shelf: Shelf;
  private ambience: Ambience;
  private scene: SceneId = 'loess';
  private pieces: PiecesId = 'stone';
  private listening = false;

  constructor(
    private ctx: BaseAudioContext,
    open: Open,
    rich: boolean,
  ) {
    const { make } = open(sounds);
    this.shelf = new Shelf(make);
    this.desk = new Desk(ctx, make);
    this.ambience = new Ambience(this.desk, make, open, rich);
  }

  private cue(sound: SoundName, side: Side, duration = sound === 'scratch' ? 0.18 : 0.37): Cue {
    return { scene: this.scene, pieces: this.pieces, side, duration };
  }

  play(sound: SoundName, { pan = 0, gain = 1, delay = 0, side = 0, duration }: PlayOptions = {}) {
    const asked = this.ctx.currentTime + delay;
    let start: number | undefined;
    this.shelf.take(sound, this.cue(sound, side, duration), (piece, speed) => {
      // If the first note is late, the phrase begins late, but it keeps its rhythm.
      start ??= Math.max(asked, this.ctx.currentTime);
      this.desk.start(piece, start + piece.at, gain, pan, speed);
    });
  }

  setScene(scene: SceneId, pieces: PiecesId) {
    this.scene = scene;
    this.pieces = pieces;
    this.desk.board.send.gain.value = ECHO[scene];
    this.shelf.fill(TOUCH.flatMap((sound) => ([0, 1] as const).map((side): [SoundName, Cue] => [sound, this.cue(sound, side)])));
    this.surround();
  }

  /** Loudness is felt in steps, not in amplitude, so halfway on the slider has to be a quarter here. */
  setVolume(effects: number, ambience: number) {
    for (const bus of [this.desk.board, this.desk.music, this.desk.touch]) this.desk.fade(bus.input.gain, effects ** 2, 0.1);
    for (const node of [this.desk.calls.input, this.desk.steady]) this.desk.fade(node.gain, ambience ** 2, 0.4);
    this.listening = ambience > 0;
    this.surround();
  }

  /** With the volume at zero no wind has to blow. */
  private surround() {
    this.ambience.show(this.listening ? this.scene : null);
  }

  shut(closed: boolean, seconds: number) {
    this.desk.shut(closed, seconds);
  }

  /** To be called every second or so: decides what will be heard around the board in the next few. */
  pump() {
    this.ambience.pump();
  }
}
