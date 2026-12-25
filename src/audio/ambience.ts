import type { SceneId } from '../scene/types';
import type { Desk } from './desk';
import type { Nature } from './orders';
import { gather, Stage, type Raw } from './stage';
import type { Make, Open, Workshop } from './workshop';

/** What is to be heard at a place. */
interface Place {
  /**
   * Loudness is given at full volume. At half, where most people will leave it, everything is
   * 12 dB lower. A machine that is not `rich` hears fewer voices, and its wind is part of the
   * leaves or the straw, which costs nothing while it blows.
   */
  scene: (s: Stage<string>, rich: boolean) => void;
  /** the maker of its voices, if it brings its own */
  thread?: () => Worker;
}

/** These bring their own, and are fetched when somebody goes there. */
const AWAY = {
  wheat: () => import('./places/wheat'),
  shore: () => import('./places/shore'),
  rain: () => import('./places/rain'),
  kang: () => import('./places/kang'),
  lantern: () => import('./places/lantern'),
} satisfies Partial<Record<SceneId, () => Promise<Place>>>;

/** The voices of these are always at hand. */
const HERE: Record<Exclude<SceneId, keyof typeof AWAY>, (s: Stage<Nature>, rich: boolean) => void> = {
  // A summer afternoon under a poplar.
  loess(s, rich) {
    s.bed('leaves', [1800, rich ? 0 : 1], { calm: -48, gust: -35 });
    s.cicadas(4900, { loud: -40, pan: -0.65, rest: [6, 18], stay: [5, 14] });
    s.sometimes([26, 75], 'cuckoo', -40);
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
};

const isAway = (scene: SceneId): scene is keyof typeof AWAY => scene in AWAY;
const find = async (scene: SceneId): Promise<Place> => (isAway(scene) ? AWAY[scene]() : { scene: HERE[scene] });

/** The sound of the place, for as long as someone is there. */
export class Ambience {
  private raw: Promise<Raw> | null = null;
  private scene: SceneId | null = null;
  private now: Stage<string> | null = null;
  /** only for a place that brings its own voices */
  private workshop: Workshop | null = null;

  constructor(
    private desk: Desk,
    private make: Make,
    private open: Open,
    private rich: boolean,
  ) {}

  /** Fades over to another scene, or to silence. */
  show(scene: SceneId | null) {
    if (scene === this.scene) return;
    this.scene = scene;
    this.now?.leave();
    this.workshop?.close();
    this.now = this.workshop = null;
    if (scene) void this.enter(scene);
  }

  private async enter(scene: SceneId) {
    this.raw ??= gather(this.desk, this.make);
    // A place whose voices do not arrive stays quiet, and that is all.
    const [raw, place] = await Promise.all([this.raw, find(scene).catch(() => null)]);
    // Somebody may have gone on by now, or even come back.
    if (!place || this.scene !== scene || this.now) return;
    this.workshop = place.thread ? this.open(place.thread) : null;
    this.now = new Stage(this.desk, this.workshop?.make ?? this.make, raw);
    place.scene(this.now, this.rich);
    this.pump();
  }

  /** Decides everything that will be heard in the next three seconds. */
  pump() {
    this.now?.pump(this.desk.ctx.currentTime + 3);
  }
}
