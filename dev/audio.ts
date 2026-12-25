import { effect, signal } from '@preact/signals';
import { h, render as mount, type ComponentChildren } from 'preact';
import { audio, type PlayOptions, type SoundName } from '../src/audio/index';
import { fill } from '../src/audio/orders';
import { Player } from '../src/audio/player';
import { sing, type Voices } from '../src/audio/serve';
import type { Open } from '../src/audio/workshop';
import type { Side } from '../src/engine/engine';
import { L, lang, tr, type Text } from '../src/i18n';
import type { PieceId, SceneId } from '../src/scene/types';

const SCENES: [SceneId, Text][] = [
  ['loess', { zh: '夏日黄土', en: 'Loess in summer' }],
  ['snow', { zh: '雪地', en: 'Snow' }],
  ['lamp', { zh: '油灯下', en: 'By lamplight' }],
  ['slate', { zh: '石桌', en: 'Slate table' }],
  ['brick', { zh: '青砖', en: 'Grey brick' }],
  ['wheat', { zh: '麦场', en: 'Threshing floor' }],
  ['shore', { zh: '河滩', en: 'Riverbank' }],
  ['rain', { zh: '檐下', en: 'Rain' }],
  ['kang', { zh: '炕桌', en: 'Kang' }],
  ['lantern', { zh: '灯笼', en: 'Lanterns' }],
];
const SETS: [PieceId, Text, Text][] = [
  ['stone', { zh: '石子', en: 'Pebble' }, { zh: '树枝', en: 'Twig' }],
  ['pit', { zh: '杏核', en: 'Apricot stone' }, { zh: '瓦片', en: 'Tile shard' }],
  ['date', { zh: '红枣', en: 'Dried date' }, { zh: '白果', en: 'Ginkgo nut' }],
  ['yunzi', { zh: '黑子', en: 'Black stone' }, { zh: '白子', en: 'White stone' }],
  ['reed', { zh: '羊粪蛋', en: 'Dropping' }, { zh: '苇秆', en: 'Reed' }],
  ['corn', { zh: '苞谷', en: 'Corn kernel' }, { zh: '黑豆', en: 'Black bean' }],
  ['cap', { zh: '红盖', en: 'Red cap' }, { zh: '银盖', en: 'Silver cap' }],
  ['coin', { zh: '铜钱', en: 'Coin' }, { zh: '瓷片', en: 'Porcelain shard' }],
  ['jade', { zh: '玉璧', en: 'Jade disc' }, { zh: '玉琮', en: 'Jade block' }],
];
const BOARD: [SoundName, Text, Text][] = [
  ['place', { zh: '丢子', en: 'Place' }, { zh: '子落在地上', en: 'a piece meets the ground' }],
  ['lift', { zh: '拿起', en: 'Lift' }, { zh: '手指捏住，离地', en: 'fingers close on it' }],
  ['slide', { zh: '走子', en: 'Slide' }, { zh: '顺着线推过去', en: 'pushed along a line' }],
  ['pinch', { zh: '掐子', en: 'Pinch' }, { zh: '拿掉对方一子', en: 'an enemy piece is taken' }],
  ['toss', { zh: '归堆', en: 'Toss' }, { zh: '落在一堆同样的子上', en: 'onto a pile of its kind' }],
  ['bury', { zh: '压子', en: 'Bury' }, { zh: '死子按进土里', en: 'pressed into the earth' }],
  ['scratch', { zh: '画线', en: 'Draw a line' }, { zh: '树枝、凿子或粉笔', en: 'a stick, a chisel or chalk' }],
  ['wipe', { zh: '抹掉', en: 'Wipe' }, { zh: '手掌把旧棋盘抹平', en: 'a palm clears the old board' }],
  ['refuse', { zh: '不行', en: 'Not allowed' }, { zh: '指节敲两下', en: 'two taps of a knuckle' }],
  ['form', { zh: '成方', en: 'A square' }, { zh: '四子之间的线拉紧', en: 'the thread pulls tight' }],
  ['line', { zh: '成线', en: 'A whole line' }, { zh: '一整条线拉紧', en: 'its bigger brother' }],
];
const GAME: [SoundName, Text, Text][] = [
  ['phase', { zh: '转走子', en: 'Moving begins' }, { zh: '梆子、鼓、三弦', en: 'clapper, drum, sanxian' }],
  ['win', { zh: '赢', en: 'Win' }, { zh: '欢音', en: 'the bright scale' }],
  ['lose', { zh: '输', en: 'Lose' }, { zh: '苦音', en: 'the bitter scale' }],
  ['draw', { zh: '和', en: 'Draw' }, { zh: '两边一样的一句', en: 'the same phrase twice' }],
  ['tick', { zh: '读秒', en: 'Tick' }, { zh: '最后十秒', en: 'the last ten seconds' }],
  ['correct', { zh: '走对了', en: 'Right' }, { zh: '教程和残局里', en: 'in lessons and puzzles' }],
  ['wrong', { zh: '不对', en: 'Not that one' }, { zh: '手掌捂住弦，两下', en: 'damped strings, twice' }],
];
const INTERFACE: [SoundName, Text, Text][] = [
  ['press', { zh: '按下', en: 'Press' }, { zh: '小石子点在纸上', en: 'a small stone on paper' }],
  ['release', { zh: '松开', en: 'Release' }, { zh: '离开', en: 'and off again' }],
  ['hover', { zh: '掠过', en: 'Hover' }, { zh: '几乎听不见', en: 'barely there' }],
  ['open', { zh: '展开', en: 'Open' }, { zh: '翻开一张纸', en: 'a sheet is turned' }],
  ['close', { zh: '收起', en: 'Close' }, { zh: '纸落回桌面', en: 'and laid flat' }],
  ['pat', { zh: '上墨', en: 'Pat' }, { zh: '拓包拍在湿纸上', en: 'an ink pad on damp paper' }],
  ['stamp', { zh: '盖印', en: 'Stamp' }, { zh: '印章压在纸上', en: 'a seal pressed on paper' }],
];

type Timed = [name: SoundName, delay: number, o?: PlayOptions];
/** The sounds as they follow each other in play, with the timing of the animations. */
const IN_PLAY: [Text, Text, () => Timed[]][] = [
  [
    { zh: '重画棋盘', en: 'Drawing the board' },
    { zh: '抹掉旧的，再画七横七竖', en: 'the old one wiped away, seven lines each way' },
    () => [['wipe', 0, { duration: 0.48 }], ...Array.from({ length: 14 }, (_, i): Timed => ['scratch', 0.5 + i * 0.08, { duration: 0.057, pan: i < 7 ? 0 : (i - 10) / 7 }])],
  ],
  [
    { zh: '连丢十二子', en: 'Twelve placements' },
    { zh: '轮流，听会不会腻', en: 'in turns, to see if it tires' },
    () =>
      Array.from({ length: 12 }, (_, i): Timed[] => {
        const o = { side: (i % 2) as Side, pan: Math.random() - 0.5 };
        return [
          ['lift', i * 0.8, { ...o, pan: i % 2 ? 0.6 : -0.6 }],
          ['place', i * 0.8 + 0.42, o],
        ];
      }).flat(),
  ],
  [
    { zh: '成方掐子', en: 'A square, and a pinch' },
    { zh: '一整个回合', en: 'one whole turn' },
    () => [
      ['place', 0],
      ['form', 0.14],
      ['pinch', 1.3, { side: 1, pan: 0.2 }],
      ['toss', 1.9, { side: 1, pan: -0.6 }],
    ],
  ],
  [
    { zh: '走一步', en: 'One move' },
    { zh: '拿起、推过去、放下', en: 'lifted, pushed, set down' },
    () => [
      ['lift', 0],
      ['slide', 0.3, { duration: 0.37 }],
      ['place', 0.67, { gain: 0.9 }],
    ],
  ],
  [
    { zh: '拓一张', en: 'A rubbing' },
    { zh: '一排一排上墨，最后盖印', en: 'inked row by row, then the seal' },
    () => [...Array.from({ length: 15 }, (_, i): Timed => ['pat', i * 0.086, { pan: Math.abs(((i * 2 + 5) % 10) - 5) * 0.16 - 0.4 }]), ['stamp', 2.1]],
  ],
];

const scene = signal<SceneId>('loess');
const pieces = signal<PieceId>('stone');
const side = signal<Side>(0);
const levels = { effects: signal(0.8), ambience: signal(0.5), pan: signal(0), duration: signal(0.25) };

const start = () => {
  audio.setVolume(levels.effects.value, levels.ambience.value);
  audio.setScene(scene.value, pieces.value);
  audio.unlock();
};
const play = (name: SoundName) => {
  start();
  const long = name === 'slide' || name === 'scratch' || name === 'wipe';
  audio.play(name, { side: side.value, pan: levels.pan.value, ...(long && { duration: levels.duration.value }) });
};

const choices = <T>(list: (readonly [T, string])[], now: T, choose: (v: T) => void, two = false) =>
  h(
    'div',
    { class: two ? 'choices two' : 'choices' },
    list.map(([v, name]) => h('button', { 'aria-pressed': v === now, onClick: () => (choose(v), start()) }, name)),
  );
const slider = (label: string, value: { value: number }, min: number, max: number) =>
  h('label', null, label, h('input', { type: 'range', min, max, step: 0.01, value: value.value, onInput: (e: Event) => ((value.value = Number((e.target as HTMLInputElement).value)), start()) }), h('output', null, value.value.toFixed(2)));
const block = (title: string, children: ComponentChildren) => h('section', null, h('h2', null, title), h('div', { class: 'sounds' }, children));
const sound = ([name, title, note]: [SoundName, Text, Text]) => h('button', { onClick: () => play(name) }, h('b', null, tr(title), h('code', null, name)), h('small', null, tr(note)));

function Panel() {
  const [, first, second] = SETS.find(([id]) => id === pieces.value)!;
  return [
    h(
      'div',
      { class: 'side' },
      h(
        'div',
        { class: 'plaque' },
        h('div', { class: 'head' }, h('h1', null, L('听声', 'Listening room')), h('button', { class: 'lang', onClick: () => void (lang.value = lang.value === 'zh' ? 'en' : 'zh') }, L('English', '中文'))),
        h('p', null, L('没有一段录音，全是现算的，每次都略有不同。点任何一处，声音就开始。', 'No recordings: everything is computed on the spot, a little different each time. Touch anything to begin.')),
      ),
      h(
        'div',
        { class: 'plaque' },
        h('h2', null, L('场景', 'Scene')),
        choices(SCENES.map(([id, name]) => [id, tr(name)] as const), scene.value, (v) => (scene.value = v), true),
        h('h2', null, L('棋子', 'Pieces')),
        choices(SETS.map(([id, a, b]) => [id, L(`${a.zh}与${b.zh}`, `${a.en}, ${b.en.toLowerCase()}`)] as const), pieces.value, (v) => (pieces.value = v), true),
        h('h2', null, L('哪一方', 'Side')),
        choices([[0, tr(first)], [1, tr(second)]] as const satisfies [Side, string][], side.value, (v) => (side.value = v), true),
        slider(L('音效', 'Effects'), levels.effects, 0, 1),
        slider(L('周围', 'Around'), levels.ambience, 0, 1),
        slider(L('左右', 'Pan'), levels.pan, -1, 1),
        slider(L('时长', 'Length'), levels.duration, 0.1, 1),
      ),
    ),
    h(
      'div',
      { class: 'plaque' },
      block(L('棋盘上', 'On the board'), BOARD.map(sound)),
      block(L('一局之中', 'The shape of a game'), GAME.map(sound)),
      block(L('界面', 'Interface'), INTERFACE.map(sound)),
      block(
        L('连起来听', 'As they come in play'),
        IN_PLAY.map(([title, note, list]) =>
          h('button', { onClick: () => (start(), list().forEach(([name, delay, o]) => audio.play(name, { side: side.value, delay, ...o }))) }, h('b', null, tr(title)), h('small', null, tr(note))),
        ),
      ),
    ),
  ];
}
effect(() => {
  document.documentElement.lang = lang.value;
});
mount(h(Panel, null), document.getElementById('app')!);

export interface Job {
  scene: SceneId;
  pieces?: PieceId;
  seconds: number;
  effects?: number;
  ambience?: number;
  rate?: number;
  /** false for what a small machine gets */
  rich?: boolean;
  cues?: (PlayOptions & { name: SoundName })[];
}

const PLACES = import.meta.glob('../src/audio/places/*/index.ts');
const AWAY: Voices = Object.assign({}, ...Object.values(import.meta.glob('../src/audio/places/*/voices.ts', { eager: true })));
/** Without threads: here there is time to wait. */
const atOnce: Open = () => ({
  make(order, _, use) {
    for (const piece of 'nature' in order && order.nature in AWAY ? sing(AWAY, order) : fill(order)) if (piece) use(piece);
    return () => {};
  },
  close() {},
});

/** Renders cues and air through the whole chain, faster than real time, for measuring. */
async function render(job: Job) {
  const rate = job.rate ?? 48000;
  const ctx = new OfflineAudioContext(2, Math.ceil(job.seconds * rate), rate);
  const player = new Player(ctx, atOnce, job.rich ?? true);
  player.setScene(job.scene, job.pieces ?? 'stone');
  player.setVolume(job.effects ?? 1, job.ambience ?? 0);
  // The player is fetching the place by now, and this comes in right after it.
  await PLACES[`../src/audio/places/${job.scene}/index.ts`]?.();
  await new Promise((done) => setTimeout(done));
  // Plan the air second by second, as the live player does. Firefox cannot, so there it is for single sounds only.
  for (let t = 1; job.ambience && t < job.seconds; t++)
    void ctx.suspend(t).then(() => {
      player.pump();
      void ctx.resume();
    });
  for (const { name, ...o } of job.cues ?? []) player.play(name, o);
  const t = performance.now();
  const out = await ctx.startRendering();
  const took = performance.now() - t;
  const channels = [0, 1].map((c) => {
    const bytes = new Uint8Array(out.getChannelData(c).slice().buffer);
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(s);
  });
  return { rate, took, channels };
}

declare global {
  interface Window {
    audio: typeof audio;
    render: typeof render;
  }
}
Object.assign(window, { audio, render });
