import type { SceneId } from '../scene/types';
import type { Desk } from './desk';
import { gather, Stage, type Raw } from './stage';
import type { Make } from './workshop';

/**
 * Loudness is given at full volume. At half, where most people will leave it, everything is
 * 12 dB lower. A machine that is not `rich` hears fewer voices, and its wind is part of the
 * leaves, which costs nothing while it blows.
 */
const SCENES: Record<SceneId, (s: Stage, rich: boolean) => void> = {
  // A summer afternoon under a poplar.
  loess(s, rich) {
    s.bed('leaves', [1800, rich ? 0 : 1], { calm: -48, gust: -35 });
    s.cicadas(4900, { loud: -40, pan: -0.65, rest: [6, 18], stay: [5, 14] });
    s.singer('cuckoo', [], { pace: 1.3, loose: 0.03, row: [2, 7], rest: [30, 80], loud: -41, pan: 0.45, echo: true });
    if (!rich) return;
    s.wind(800, 3.2, { calm: -52, gust: -43 });
    s.cicadas(5300, { loud: -44, pan: 0.75, rest: [8, 24], stay: [4, 12] });
  },
  // Almost nothing.
  snow(s, rich) {
    s.wind(780, 3.2, { calm: -52, gust: -44, wide: 0.9 });
    s.sometimes([28, 80], 'crow', -38);
    s.sometimes([35, 95], 'sift', -42);
    if (rich) s.wind(1350, 4, { calm: -63, gust: -51 });
  },
  // Night air, and a lamp close by.
  lamp(s, rich) {
    s.bed('field', [], { calm: rich ? -47 : -44, wide: 0.95 });
    s.singer('cricket', [4760, 4], { pace: 0.8, row: [6, 24], rest: [3, 14], loud: -41, pan: -0.7 });
    s.flame(-44);
    if (!rich) return;
    s.wind(620, 2.8, { calm: -50, gust: -45 });
    s.singer('cricket', [4980, 5], { pace: 0.95, row: [6, 24], rest: [3, 14], loud: -45, pan: 0.8 });
    s.singer('cricket', [4550, 7], { pace: 1.1, row: [6, 24], rest: [3, 14], loud: -45, pan: 0.25 });
  },
  // A courtyard with a tree in it.
  slate(s, rich) {
    s.bed('leaves', [2200, rich ? 0 : 1], { calm: -47, gust: -36 });
    s.sometimes([3, 13], 'sparrow', -39, { hz: 2900, from: -0.9, to: -0.1 });
    s.sometimes([4, 17], 'sparrow', -42, { hz: 3250, from: 0.1, to: 0.9 });
    if (!rich) return;
    s.wind(850, 3, { calm: -53, gust: -45 });
    s.sometimes([9, 30], 'sparrow', -45, { hz: 2650 });
  },
  // Late afternoon, brick still warm.
  brick(s, rich) {
    s.sometimes([14, 45], 'pigeon', -38);
    s.sometimes([9, 34], 'bell', -44, { from: 0.3, to: 0.6 });
    if (!rich) return s.bed('leaves', [1500, 1], { calm: -46, gust: -36 });
    s.wind(600, 2.6, { calm: -48, gust: -41 });
    s.bed('leaves', [1500], { calm: -53, gust: -42 });
  },
  // Noon in June. Somebody is still threshing on the floor of the next village.
  wheat(s, rich) {
    s.bed('straw', [], { calm: -50, gust: -38 });
    s.singer('suanhuang', [], { pace: 2.4, loose: 0.03, row: [3, 8], rest: [30, 90], loud: -41, pan: -0.5, echo: true });
    s.singer('creak', [], { pace: 1.9, loose: 0.03, row: [5, 11], rest: [40, 150], loud: -44, pan: 0.7, passing: true });
    s.sometimes([7, 26], 'sparrow', -42, { hz: 3000 });
    if (!rich) return;
    s.wind(700, 2.4, { calm: -51, gust: -42 });
    s.sometimes([10, 34], 'sparrow', -45, { hz: 2750 });
  },
  // The Wei in the morning. It is wide here, and its waves are small.
  shore(s, rich) {
    s.singer('wave', [], { pace: 4.4, loose: 0.3, row: [9, 40], rest: [6, 10], loud: -36, pan: 0, kept: rich ? 4 : 3, fresh: 0.2, rate: 16000 });
    s.singer('lark', [], { row: [12, 28], rest: [50, 160], loud: -49, pan: 0.35, passing: true, kept: 2, fresh: 1 });
    s.sometimes([18, 60], 'wagtail', -45);
    s.bed('frogs', [], { calm: -53, wide: 0.5 });
    if (rich) s.wind(420, 1.2, { calm: -48, gust: -44 });
  },
  // Rain that has set in for the day, heard from below the eaves.
  rain(s, rich) {
    s.bed('roof', [], { calm: -43, gust: -49, wide: 0.9 });
    s.bed('gutter', [], { calm: -50, pan: -0.8 });
    // Each of these falls into its own hollow: how often, how deep the water stands in it, how large its bubbles are, how loud, where.
    const eaves = [[1.37, 0.15, 2, -38, -0.5], [0.94, 1, 3.6, -38, 0.35], [2.3, 0.6, 2.6, -37, 0.8], [1.71, 0.3, 1.8, -40, 0], [3.1, 1, 4.4, -36, -0.85], [0.71, 0, 2, -43, 0.6], [2.7, 0.8, 3, -39, -0.2]];
    for (const [pace, deep, mm, loud, pan] of rich ? eaves : eaves.slice(0, 5)) s.singer('drop', [deep, mm], { pace, loose: 0.05, row: [40, 200], rest: [pace, 3 * pace], loud, pan, fresh: 0.4 });
    s.sometimes([240, 900], 'thunder', -42, { from: -0.4, to: 0.4, echo: false, rate: 8000 });
    if (rich) s.bed('wet', [], { calm: -50, gust: -45 });
  },
  // Indoors, in the depth of winter.
  kang(s, rich) {
    s.bed('kettle', [], { calm: -47, pan: -0.45 });
    s.singer('clock', [], { pace: 1.7, loose: 0, row: [30, 60], rest: [6, 24], loud: -53, pan: 0.6, passing: true, kept: 3 });
    s.sometimes([25, 100], 'coal', -46, { from: -0.5, to: -0.4 });
    s.sometimes([50, 190], 'magpie', -46);
    if (rich) s.wind(330, 1.6, { calm: -56, gust: -50 });
  },
  // An evening between New Year and the Lantern Festival. All of it is some lanes away.
  lantern(s, rich) {
    s.sometimes([18, 70], 'crackers', -43, { echo: false });
    s.sometimes([10, 48], 'bang', -43, { echo: false });
    s.sometimes([110, 330], 'troupe', -44, { echo: false });
    s.sometimes([26, 100], 'dog', -45);
    s.wind(560, 2.2, { calm: -49, gust: -43 });
    if (rich) s.sometimes([14, 60], 'bang', -48, { echo: false });
  },
};

/** The sound of the place, for as long as someone is there. */
export class Ambience {
  private raw: Raw | null = null;
  private scene: SceneId | null = null;
  private now: Stage | null = null;

  constructor(
    private desk: Desk,
    private make: Make,
    private rich: boolean,
  ) {
    gather(desk, make, (raw) => {
      this.raw = raw;
      this.enter();
    });
  }

  /** Fades over to another scene, or to silence. */
  show(scene: SceneId | null) {
    if (scene === this.scene) return;
    this.scene = scene;
    this.now?.leave();
    this.now = null;
    this.enter();
  }

  private enter() {
    if (!this.scene || !this.raw) return;
    this.now = new Stage(this.desk, this.make, this.raw);
    SCENES[this.scene](this.now, this.rich);
    this.pump();
  }

  /** Decides everything that will be heard in the next three seconds. */
  pump() {
    this.now?.pump(this.desk.ctx.currentTime + 3);
  }
}
