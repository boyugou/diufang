import type { Side } from '../engine/engine';
import type { PiecesId, SceneId } from '../scene/types';
import { Player } from './player';
import { openWorkshop } from './workshop';

export type SoundName =
  // on the board
  | 'place' // a piece lands on the ground
  | 'lift' // a piece is picked up
  | 'slide' // a piece is pushed along a line
  | 'pinch' // a piece is taken off the board
  | 'toss' // a piece lands on a pile
  | 'bury' // a dead piece is pressed into the ground
  | 'form' // four in a square: the thread is pulled tight
  | 'line' // a whole line
  | 'scratch' // one stroke of the board is drawn with a stick
  | 'wipe' // a palm sweeps the old drawing away
  | 'refuse' // not allowed
  // the shape of the game
  | 'phase' // placing ends, moving begins
  | 'win'
  | 'lose'
  | 'draw'
  | 'tick' // last ten seconds
  | 'correct' // the right move in a lesson or a puzzle
  | 'wrong'
  // interface
  | 'press'
  | 'release'
  | 'hover'
  | 'open'
  | 'close'
  | 'pat' // an ink pad on damp paper
  | 'stamp'; // the main button

export interface PlayOptions {
  /** -1 left … 1 right */
  pan?: number;
  /** 0…1, scales loudness */
  gain?: number;
  /** seconds from now */
  delay?: number;
  side?: Side;
  /** length of a slide, a scratch or a wipe, in seconds */
  duration?: number;
}

export interface Audio {
  /** Call from the first user gesture; safe to call again. */
  unlock(): void;
  play(name: SoundName, o?: PlayOptions): void;
  /** What the pieces and ground are made of, and which ambience to fade to. */
  setScene(scene: SceneId, pieces: PiecesId): void;
  setVolume(effects: number, ambience: number): void;
  /** Fades out when the page is hidden, back in when it returns. */
  suspend(hidden: boolean): void;
}

/**
 * Browsers stay silent until someone touches the page, so everything set before that is only remembered.
 * With the sound switched off it stays that way: nothing is set up, and nothing made.
 */
class Live implements Audio {
  private player: Player | null = null;
  private ctx: AudioContext | null = null;
  private scene: [SceneId, PiecesId] = ['loess', 'stone'];
  private volume: [number, number] = [1, 1];
  private touched = false;
  private hidden = false;
  private closing = 0;
  private woken = 0;

  private get quiet() {
    return this.hidden || (this.volume[0] === 0 && this.volume[1] === 0);
  }

  unlock() {
    this.touched = true;
    this.begin();
    this.wake();
  }

  private begin() {
    if (this.ctx || !this.touched || this.quiet || typeof AudioContext === 'undefined') return;
    // On iPhones, sit alongside music that is already playing and obey the mute switch.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
    this.ctx = new AudioContext();
    this.player = new Player(this.ctx, openWorkshop, (navigator.hardwareConcurrency || 4) > 4);
    this.player.setScene(...this.scene);
    this.player.setVolume(...this.volume);
    setInterval(() => this.player!.pump(), 1000);
    // A phone call or a locked screen can stop the sound for good, until the next touch.
    for (const e of ['pointerdown', 'pointerup', 'keydown']) addEventListener(e, () => this.wake(), { capture: true, passive: true });
  }

  private wake() {
    if (!this.ctx || this.quiet || this.ctx.state === 'running') return;
    this.woken = performance.now();
    void this.ctx.resume();
  }

  private settle(seconds: number) {
    if (!this.ctx) return;
    clearTimeout(this.closing);
    this.player!.shut(this.quiet, seconds);
    if (this.quiet) this.closing = window.setTimeout(() => void this.ctx!.suspend(), seconds * 1000);
    else this.wake();
  }

  play(name: SoundName, o: PlayOptions = {}) {
    if (!this.ctx || this.quiet) return;
    // Just woken, it is about to run. Stopped for longer, sounds would pile up and burst out together.
    if (this.ctx.state === 'running' || performance.now() - this.woken < 400) this.player!.play(name, o);
  }

  setScene(scene: SceneId, pieces: PiecesId) {
    this.scene = [scene, pieces];
    this.player?.setScene(scene, pieces);
  }

  setVolume(effects: number, ambience: number) {
    this.volume = [effects, ambience];
    this.player?.setVolume(effects, ambience);
    this.begin();
    this.settle(0.4);
  }

  suspend(hidden: boolean) {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.settle(hidden ? 0.5 : 1.2);
  }
}

export const audio: Audio = new Live();
