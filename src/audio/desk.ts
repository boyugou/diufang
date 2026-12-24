import type { Samples } from './dsp';
import type { Piece } from './orders';
import type { Make } from './workshop';

const VOICES = 28;

interface Voice {
  out: GainNode;
  source: AudioBufferSourceNode;
}

/** An input whose loudness can be set, part of which also reaches the surroundings. */
export interface Bus {
  input: GainNode;
  send: GainNode;
}

/**
 * Where all sound comes together: buses into one shared space, then a ceiling. It works
 * the same on a live context and on an offline one, which is how it is measured.
 */
export class Desk {
  /** Sounds made on the board, music, the interface, which stays nearly dry, and the calls of birds. */
  readonly board: Bus;
  readonly music: Bus;
  readonly touch: Bus;
  readonly calls: Bus;
  /**
   * What never stops: wind, leaves, insects. It gets no echo. Wind would turn into an engine,
   * nobody would miss it on the rest, and as long as something echoes the room costs more than all else.
   */
  readonly steady: GainNode;
  private room: ConvolverNode;
  private mix: GainNode;
  private master: GainNode;
  private voices: Voice[] = [];

  constructor(
    readonly ctx: BaseAudioContext,
    make: Make,
  ) {
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.mix = this.ceiling(this.master);
    this.room = ctx.createConvolver();
    this.room.normalize = false;
    make({ nature: 'yard', rate: ctx.sampleRate }, 'soon', (yard) => (this.room.buffer = this.buffer(yard)));
    this.room.connect(this.mix);
    this.board = this.bus(0.15);
    this.music = this.bus(0.3);
    this.touch = this.bus(0.03);
    this.calls = this.bus(0.4);
    this.steady = ctx.createGain();
    this.steady.connect(this.mix);
  }

  private bus(send: number): Bus {
    const b = { input: this.ctx.createGain(), send: this.ctx.createGain() };
    b.send.gain.value = send;
    b.input.connect(this.mix);
    b.input.connect(b.send).connect(this.room);
    return b;
  }

  /**
   * Rounds off what reaches above 0.8, so that nothing ever clips. Single sounds stay below
   * that, and a busy turn touches it for less than a millisecond. A compressor would do
   * it more gently, but it holds every sound back by 6 ms, works even when all is quiet,
   * and in Firefox it ducks at any sharp click, however soft.
   */
  private ceiling(out: AudioNode) {
    const { ctx } = this;
    const [knee, top] = [0.8, 0.97];
    const round = ctx.createWaveShaper();
    // The curve only reaches from -1 to 1 but has to take twice that, so it is fed half.
    round.curve = Float32Array.from({ length: 4097 }, (_, i) => {
      const x = (i / 2048 - 1) * 2;
      const over = Math.abs(x) - knee;
      return over < 0 ? x : Math.sign(x) * (knee + (top - knee) * Math.tanh(over / (top - knee)));
    });
    const mix = ctx.createGain();
    mix.gain.value = 0.5;
    mix.connect(round).connect(out);
    return mix;
  }

  buffer({ channels, rate }: { channels: Samples[]; rate: number }) {
    const b = this.ctx.createBuffer(channels.length, channels[0].length, rate);
    channels.forEach((c, i) => b.copyToChannel(c, i));
    return b;
  }

  /** Plays one piece at `when`, in the time of the context. */
  start(piece: Piece, when: number, gain: number, pan: number, speed: number) {
    const { ctx } = this;
    const source = ctx.createBufferSource();
    source.buffer = this.buffer(piece);
    source.playbackRate.value = speed;
    const out = ctx.createGain();
    out.gain.value = gain;
    const place = ctx.createStereoPanner();
    place.pan.value = Math.max(-1, Math.min(1, pan + piece.pan));
    source.connect(out).connect(place).connect(this[piece.bus!].input);
    source.start(when);

    const voice = { out, source };
    this.voices.push(voice);
    source.onended = () => {
      this.voices = this.voices.filter((v) => v !== voice);
      place.disconnect();
    };
    if (this.voices.length > VOICES) {
      const oldest = this.voices.shift()!;
      oldest.out.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
      oldest.source.stop(ctx.currentTime + 0.06);
    }
  }

  /** The end is set down on its own: while nothing sounds, browsers let such a change stand still and would begin with it at the next sound. */
  fade(param: AudioParam, to: number, seconds: number) {
    const now = this.ctx.currentTime;
    param.cancelScheduledValues(now);
    // Before the clock starts there is nothing to fade from.
    if (now === 0) param.value = to;
    else param.setTargetAtTime(to, now, seconds / 6).setValueAtTime(to, now + seconds);
  }

  /** Fades everything, for when the page goes away and comes back. */
  shut(closed: boolean, seconds: number) {
    this.fade(this.master.gain, closed ? 0 : 1, seconds);
  }
}
