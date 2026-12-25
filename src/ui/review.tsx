import { effect, signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { madeText } from '../content/say';
import { handheld } from '../device';
import type { Level } from '../engine/ai';
import { fromOf, kindOf, MOVE, TAKE, toOf, type Side } from '../engine/engine';
import { meIn } from '../game/book';
import { suggestion } from '../game/match';
import { NotationError, pack, replay, turnsOf, unpack, write, type Game, type Turn } from '../game/notation';
import { Review, type Knot } from '../game/review';
import { choice, newId, records, remark, remarkOn, remember, settings, type GameRecord, type Setup } from '../game/store';
import { ai, desk, lay, stage, startMatch, still, table, takeUp, waits } from '../game/world';
import { dense, joint, L, lang, percent, same, tr, type Text } from '../i18n';
import { linkTo } from '../net/share';
import { canFile, canShare } from '../wechat';
import { useNames, useView } from './app';
import { useCard } from './card';
import { copy } from './copy';
import { BoardGrid } from './grid';
import { Big, Heading, Hud, TitleTag } from './hud';
import { grown } from './grown';
import { useWayOut } from './keys';
import { Cell, IconCell, Pick, Plaque, Pop, Seal } from './kit';
import { portrait } from './portrait';
import './review.css';
import { back, go, on, up } from './route';
import { consult } from './rules';
import { useBoard } from './solving';
import { toast } from './toast';
import { called, endingText, goOn, LEVELS, levelOptions, notate, num, outcome, pointName, ruleName, seatName, size, versus, type Prompt, type Shown, type Told } from './words';

// ---- how a game is called ----

/** In somebody else's game nobody is "you". Two people without a name go by their pieces, as two at one screen do. */
export const setupOf = ({ setup, foreign }: Pick<Game, 'setup' | 'foreign'>): Told =>
  foreign && setup.seats.some((s) => s.kind !== 'human')
    ? { ...setup, seats: setup.seats.map((s): Shown => (s.kind === 'human' ? { kind: 'somebody' } : s)) as [Shown, Shown] }
    : setup;

export const pairing = (g: Pick<Game, 'setup' | 'foreign'>) => versus(setupOf(g).seats);

// ---- passing a game on ----

/** What it is called in a message, where "me" is whoever sends it. */
const announced = (g: Game) => {
  const { seats } = setupOf(g);
  const [a, b] = ([0, 1] as const).map((s) => (meIn(g) === s ? L('我', 'Me') : seatName(seats, s)));
  return `${ruleName(g.setup.ruleId)} · ${L('{a}对{b}', '{a} v. {b}', { a, b })}`;
};
/** The page of a game on any device, also where it is not in the book. */
const pageOf = (g: Game) => `review/${pack(desk, g)}`;
/** For the pages that show it, which a browser may pass on by itself. */
export const useGameCard = (page: 'review' | 'rubbing', id: string, g: Game | undefined) => useCard(page, id, g ? announced(g) : null, useMemo(() => g && pageOf(g), [g]));

/** Opens on any device. Null in a file and in the Android app, whose addresses mean nothing elsewhere. */
export const gameLink = (g: Game) => linkTo(pageOf(g));
/** The notation has words of its own, in Chinese and English, by which any copy of the game can read it. */
const textOf = (g: Game | GameRecord) => write(desk, 'id' in g ? { ...g, remark: remarkOn(g.id) } : g, lang.value === 'zh' ? 'zh' : 'en');

export const copyText = (g: Game) => copy(textOf(g));

/** Whether files are saved from a share sheet, which can send them as well. The app for the Mac asks where to put them. */
export const bySheet = !!navigator.standalone || (!!window.phone && handheld());
/** The browser puts a file away without a word. Our apps have ways of their own, see android.ts. */
export async function download(href: string, name: string) {
  if (navigator.standalone) {
    // From the home screen of an iPhone a download only opens for a look, while the share sheet does save it.
    const b = await (await fetch(href)).blob();
    return navigator.share({ files: [new File([b], name, { type: b.type })] }).catch(() => {});
  }
  Object.assign(document.createElement('a'), { href, download: name }).click();
  if (!window.phone) toast(L('存好了，在下载里', 'Saved with your downloads'));
}

/** 丢方-2026-12-24-1830, so that two files of one day keep apart. */
export function fileName({ date }: Pick<Game, 'date'>, what = L('丢方', 'diufang')) {
  const d = new Date(date || Date.now());
  const [year, month, day, hour, minute] = [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0'));
  return `${what}-${year}-${month}-${day}-${hour}${minute}`;
}

export const textFile = (text: string, name: string) => new File([text], `${name}.txt`, { type: 'text/plain' });
export function saveFile(f: File) {
  const href = URL.createObjectURL(f);
  void download(href, f.name);
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}
export const save = (g: Game) => saveFile(textFile(textOf(g), fileName(g)));

/** The share sheet of the device. The link if others can open it, or else the text. */
export async function send(g: Game) {
  const url = gameLink(g);
  const title = announced(g);
  await navigator.share(url ? { title, text: title, url } : { title, text: textOf(g) }).catch(() => {});
}

/** Puts a game from outside into the book. `mine`: the player in it is whoever sits here. */
export function take({ remark: written = '', ...g }: Game, mine = false): GameRecord {
  const r: GameRecord = { left: [0, 0], hints: 0, undos: 0, ...g, id: newId(), date: g.date || Date.now(), foreign: !mine };
  remember(r);
  remark(r.id, written);
  return r;
}

// ---- walking through a game ----

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** how far each game has been walked, so that a look at the rules does not lose the place */
const places = new Map<string, number>();

/** Goes back and forth in a game, and off the path to show what would have been better. */
class Walk {
  /** how many turns have been played */
  readonly at = signal(0);
  readonly playing = signal(false);
  /** the better line that is being shown instead of the game */
  readonly aside = signal<Knot | null>(null);
  /** the stones lie where the game had them */
  readonly rests = signal(true);
  /** knots whose better line has been seen */
  readonly told = new Set<number>();
  private run = 0;

  constructor(
    readonly review: Review,
    at: number,
  ) {
    this.at.value = Math.min(at, this.last);
  }

  get turns() {
    return this.review.turns;
  }
  get last() {
    return this.review.turns.length;
  }
  /** Number of actions in the first `k` turns. */
  private end(k: number) {
    return k ? this.turns[k - 1].to : 0;
  }
  knotOf(k: number) {
    const t = this.turns[k - 1];
    return this.review.knots.value.find((x) => x.at >= t?.from && x.at < t.to) ?? null;
  }
  get knot() {
    return this.knotOf(this.at.value);
  }
  /** After which turn the next knot is, going round if there is none ahead. */
  ahead(by: 1 | -1) {
    const all = this.turns.map((_, i) => i + 1).filter((k) => this.knotOf(k));
    if (by < 0) all.reverse();
    return all.find((k) => (k - this.at.value) * by > 0) ?? all[0];
  }

  open(seconds: number) {
    const { start, actions, setup } = this.review.game;
    lay(setup.rule, 0.9);
    table.open(setup.rule, { start, actions, at: this.end(this.at.value), seconds: still() ? 0 : seconds });
  }

  /** Nothing on the board is this walk's business any more. */
  halt() {
    this.run++;
    this.playing.value = false;
  }

  async to(k: number, glide = false) {
    if (k < 0 || k > this.last) return;
    this.halt();
    await this.step(k, this.run, glide);
  }

  /** Shows the position after `k` turns. One turn further on, it is played stone by stone. */
  private async step(k: number, run: number, glide = false) {
    const on = !glide && !this.aside.value && k === this.at.value + 1;
    this.rests.value = false;
    this.at.value = k;
    if (this.aside.value) {
      this.aside.value = null;
      this.open(0.4);
      await pause(400);
    } else if (on) {
      const { from, to } = this.turns[k - 1];
      if (table.at.value !== from) void table.show(from, 0);
      for (let n = from + 1; n <= to; n++) {
        const done = table.show(n);
        if (still()) stage.time.finish();
        await done;
        if (run !== this.run) return false;
      }
    } else await table.show(this.end(k), still() ? 0 : glide ? 0.16 : 0.32);
    if (run !== this.run) return false;
    this.rests.value = true;
    return true;
  }

  async play() {
    if (this.playing.value) return this.halt();
    this.halt();
    const run = this.run;
    this.playing.value = true;
    if (this.at.value === this.last && !this.aside.value) {
      if (!(await this.step(0, run))) return;
      await pause(500);
    }
    while (run === this.run && this.at.value < this.last) {
      if (!(await this.step(this.at.value + 1, run))) return;
      await pause(this.knot ? 3600 : 420);
    }
    if (run === this.run) this.playing.value = false;
  }

  /** Puts the stones back to that one moment, and plays what would have been better. */
  async show(knot: Knot) {
    this.halt();
    const run = this.run;
    this.aside.value = knot;
    this.rests.value = false;
    this.told.add(knot.at);
    const { review } = this;
    const line = review.line(knot);
    await table.show(knot.at, still() ? 0 : 0.5);
    if (run !== this.run) return;
    table.extra.value = suggestion(line[0]);
    table.refresh();
    await pause(900);
    for (const a of line) {
      if (run !== this.run) return;
      const done = table.act(a);
      if (still()) stage.time.finish();
      await done;
      await pause(kindOf(a) === TAKE ? 250 : 420);
    }
    if (run === this.run) this.rests.value = true;
  }
}

// ---- what to say ----

/** A chance as people put it: in tenths, or in percent. */
const share = (p: number): Text => {
  const n = Math.max(1, Math.min(9, Math.round(p * 10)));
  return { ...percent(p), zh: `${n === 2 ? '二' : num(n).zh}成` };
};
const [SURE, GONE] = [0.96, 0.04];

/** Who stands better, given the chance of the first player. */
function standing(seats: Told['seats'], first: number): string {
  const side = first < 0.5 ? 1 : 0;
  const p = side ? 1 - first : first;
  const who = called(seats, side);
  if (p < 0.6) return L('两家差不多', 'Nothing in it');
  if (p < 0.78) return L('{who}稍好些', '{Who} {who, select, you {are} pieces {are} other {is}} a little ahead', { who });
  if (p < SURE) return L('{who}占了上风', '{Who} {who, select, you {are} pieces {are} other {is}} well ahead', { who });
  return L('{who}赢定了', '{Who} {who, select, you {have} pieces {have} other {has}} this won', { who });
}

/** Who did what in a turn: 你丢在 a5，成了一方，掐 c4. */
function deed({ review: { steps, turns, game } }: Walk, k: number): string {
  const { rule } = game.setup;
  const { from, to, side } = turns[k - 1];
  const [first, ...rest] = steps.slice(from, to);
  const at = (a: number) => pointName(toOf(a), rule);
  const taking = kindOf(first.action) === TAKE && !first.yielding;
  const taken = (taking ? [first, ...rest] : rest).map((s) => same(at(s.action)));
  const values = { k, who: called(setupOf(game).seats, side), point: at(first.action), from: pointName(fromOf(first.action), rule), points: taken };
  const made = !taking && kindOf(first.action) !== TAKE && madeText(first.effect, rule);
  return [
    taking
      ? L('第 {k} 手，{who}掐 {points}', 'Turn {k}, {who}: {points, and} {n, plural, one {comes} other {come}} off', { ...values, n: taken.length })
      : kindOf(first.action) === TAKE
        ? L('第 {k} 手，{who}让出 {point}', 'Turn {k}, {who}: {point} given up', values)
        : kindOf(first.action) === MOVE
          ? L('第 {k} 手，{who} {from} 走到 {point}', 'Turn {k}, {who}: {from} to {point}', values)
          : L('第 {k} 手，{who}丢在 {point}', 'Turn {k}, {who}: {point}', values),
    made && tr(made),
    !taking && taken.length > 0 && L('掐 {points}', '{points, and} {n, plural, one {comes} other {come}} off', { points: taken, n: taken.length }),
  ]
    .filter(Boolean)
    .join(joint('，', ', '));
}

/** Two big words for what went wrong. In the display face 一 is nothing but a dash, so they do without it. */
function blame(r: Review, k: Knot): string {
  const f = r.fault(k);
  switch (f.t) {
    case 'missed':
      return f.square ? L('能成方，没看见', 'There was a square') : L('能掐子，没看见', 'There was more to take');
    case 'gave':
      return L('{point} 没堵上', '{point} was left open', { point: r.name(f.p) });
    case 'take':
      return L('掐错了子', 'The wrong one to take');
    case 'yield':
      return L('让错了子', 'The wrong one to give');
    case 'moved':
      return L('这子不该动', 'Better left alone');
    case 'aimed':
      return L('走错了地方', 'Right stone, wrong place');
    case 'placed':
      return L('这子丢偏了', 'Off the mark');
  }
}

/** What would have been better, by the marks on the ground, and what it was worth. */
function instead(r: Review, k: Knot): string {
  const [a] = r.better(k);
  const { before, after } = k;
  const values = {
    who: called(setupOf(r.game).seats, r.sideOf(k.at)),
    from: r.name(fromOf(a)),
    to: r.name(toOf(a)),
    chance: before >= SURE ? { ...share(before), is: 'sure' } : share(before),
  };
  // A point in brackets stays on the same line as what it explains.
  const better =
    kindOf(a) === TAKE
      ? L('要是掐红圈里那个\u2060（{to}），{chance, select, sure {就赢定了} other {还有{chance}赢面}}', 'With the one in the red ring ({to}) gone {who} had {chance, select, sure {it won} other {{chance}}}', values)
      : kindOf(a) === MOVE
        ? L('要是照红圈走\u2060（{from} 到 {to}），{chance, select, sure {就赢定了} other {还有{chance}赢面}}', 'Along the red rings ({from} to {to}) {who} had {chance, select, sure {it won} other {{chance}}}', values)
        : L('要是丢到红圈那搭\u2060（{to}），{chance, select, sure {就赢定了} other {还有{chance}赢面}}', 'In the red ring ({to}) {who} had {chance, select, sure {it won} other {{chance}}}', values);
  return better + joint('，', '. ') + (after <= GONE ? L('这下没了', 'Now it is next to nothing') : L('这下剩{chance}', 'Now it is {chance}', { chance: share(after) }));
}

function say(w: Walk, bare: boolean): Prompt {
  const { review: r, at, turns, last } = w;
  const { game } = r;
  const setup = setupOf(game);
  const k = at.value;
  const aside = w.aside.value;
  if (aside) {
    const done = table.actions.slice(aside.at);
    const played = turnsOf(table.steps.value.slice(aside.at)).map((t) => notate(done.slice(t.from, t.to), game.setup.rule));
    const side = r.sideOf(aside.at);
    const chance = aside.before >= SURE ? L('这么下就赢定了', 'That was a win') : L('这么下，{who}有{chance}赢面', '{chance} for {who}', { chance: share(aside.before), who: called(setup.seats, side) });
    return { big: L('该这么下', 'Like this instead'), small: [played.join(joint('，', ', ')), w.rests.value && chance].filter(Boolean).join(joint('。', '. ')) };
  }
  if (!k) return { big: game.start ? L('摆好的局面', 'Set up like this') : L('空盘', 'An empty board'), small: L('往后 {n} 手', '{n, plural, one {# turn} other {# turns}} to come', { n: last }) };
  if (w.knot) return { big: blame(r, w.knot), small: deed(w, k) + joint('。', '. ') + instead(r, w.knot) };

  const first = r.chances.value[turns[k - 1].to];
  if (k < last) return { big: first === null ? L('第 {k} 手', 'Turn {k}', { k }) : standing(setup.seats, first), small: deed(w, k) };

  const n = r.knots.value.length;
  const left = first !== null && game.result.how === 'resign' ? (game.result.winner === 0 ? 1 - first : first) : 0;
  const more = !r.done.value
    ? L('正从头往后看', 'Looking it through from the start')
    : left >= 0.3
      ? L('那会儿还有{chance}赢面', 'There was still a {chance} chance', { chance: share(left) })
      : n && bare
        ? L('要紧的有 {n} 手', '{n, plural, one {One turn} other {# turns}} mattered', { n })
        : n
          ? L('红线上打了结的，是要紧的 {n} 手', '{n, plural, one {The knot in the thread is the turn that mattered} other {The # knots in the thread are the turns that mattered}}', { n })
          : L('两家都没走出大错，奏得窝样走', 'Neither side went badly wrong. That’s how you play it');
  return { big: outcome({ result: game.result, setup }), small: [game.result.how !== 'open' && endingText(game.result, setup), more].filter(Boolean).join(joint('。', '. ')) };
}

// ---- the thread ----

const PHASES: Text[] = [
  { zh: '丢子', en: 'Placing' },
  { zh: '逼子', en: 'Exchange' },
  { zh: '走子', en: 'Moving' },
];

/** A curve through all points that never swings past them. */
function curve(pts: [x: number, y: number][]): string {
  const n = pts.length;
  if (n < 2) return '';
  const d = pts.slice(1).map(([x, y], i) => (y - pts[i][1]) / (x - pts[i][0]));
  const m = pts.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  const f = (v: number) => +v.toFixed(1);
  return pts
    .map(([x, y], i) => {
      if (!i) return `M${f(x)} ${f(y)}`;
      const [px, py] = pts[i - 1];
      const h = (x - px) / 3;
      return `C${f(px + h)} ${f(py + m[i - 1] * h)} ${f(x - h)} ${f(y - m[i] * h)} ${f(x)} ${f(y)}`;
    })
    .join('');
}

/** Room above and below the thread, so that a knot at the edge is still whole. */
const PAD = 8;

/**
 * Who was ahead, from the first turn to the last, as a thread that is pulled one way or the
 * other: up towards the stones of the near side, down towards the far side's. It is also how
 * one gets from one place in the game to another.
 */
function Strand({ w, near }: { w: Walk; near: Side }) {
  const box = useRef<HTMLDivElement>(null);
  const [[width, height], setSize] = useState([0, 0]);
  useLayoutEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight]));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { review: r, turns, last } = w;
  const k = w.at.value;
  const chances = r.chances.value;
  const setup = setupOf(r.game);
  const x = (n: number) => (n / last) * width;
  const y = (first: number) => PAD + (near ? first : 1 - first) * (height - 2 * PAD);
  const points = [0, ...turns.map((t) => t.to)].flatMap((to, i): [number, number][] => (chances[to] === null ? [] : [[x(i), y(chances[to]!)]]));
  const seen = points.length - 1;
  const path = width ? curve(points) : '';

  /** where the finger came down, until it has moved far enough to mean it */
  const drag = useRef<number | null>(null);
  const find = (e: PointerEvent, snap: boolean) => {
    const along = (e.clientX - box.current!.getBoundingClientRect().left) / grown;
    const at = Math.max(0, Math.min(last, Math.round((along / width) * last)));
    // A finger that wants a knot rarely hits it.
    const close = Array.from({ length: last }, (_, i) => i + 1).filter((n) => w.knotOf(n) && Math.abs(x(n) - along) < 11);
    return snap && close.length ? close.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a)) : at;
  };

  const phases = turns.map((t, i) => ({ ...t, i })).filter((t) => t.phase !== turns[t.i - 1]?.phase);
  /** what the longest name of a phase needs */
  const least = 8 + Math.max(...PHASES.map((p) => tr(p).length)) * (dense() ? 13 : 7.25);
  const aside = w.aside.value;
  const knot = aside ?? w.knot;
  const first = chances[k ? turns[k - 1].to : 0];
  return (
    <div
      class="strand"
      role="slider"
      tabIndex={0}
      aria-label={L('下到第几手', 'Turn')}
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={k}
      aria-valuetext={[k, first !== null && standing(setup.seats, first)].filter(Boolean).join(joint('，', ', '))}
      onPointerDown={(e) => {
        drag.current = e.clientX;
        e.currentTarget.setPointerCapture(e.pointerId);
        void w.to(find(e, true), true);
      }}
      onPointerMove={(e) => {
        if (drag.current === null || Math.abs(e.clientX - drag.current) < 5) return;
        drag.current = -Infinity;
        const to = find(e, false);
        if (to !== k) void w.to(to, true);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <div class="spans" aria-hidden="true">
        {phases.map((t, i) => {
          const wide = x((phases[i + 1]?.i ?? last) - t.i);
          return (
            <span key={t.i} style={{ left: `${x(t.i)}px`, width: `${wide}px` }}>
              {wide > least && tr(PHASES[t.phase])}
            </span>
          );
        })}
      </div>
      <img src={portrait(settings.value.pieces, near)} alt="" title={seatName(setup.seats, near)} />
      <img src={portrait(settings.value.pieces, (1 - near) as Side)} alt="" title={seatName(setup.seats, (1 - near) as Side)} />
      <div class="pull" ref={box}>
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            <path class="even" d={`M0 ${height / 2}H${width}`} />
            <path class="shade" d={path} />
            <path class="cord-1" d={path} />
            <path class="cord-2" d={path} />
            {knot && k > 0 && <path class="else" d={`M${x(k - 1)} ${y(r.sideOf(knot.at) ? 1 - knot.before : knot.before)}H${Math.min(width, x(k) + 22)}`} />}
          </svg>
        )}
        {turns.map((t, i) => w.knotOf(i + 1) && chances[t.to] !== null && <i key={i} class="tie" data-on={i + 1 === k || undefined} style={{ left: `${x(i + 1)}px`, top: `${y(chances[t.to]!)}px` }} />)}
        {seen >= 0 && seen < last && <i class="tip" style={{ left: `${points[seen][0]}px`, top: `${points[seen][1]}px` }} />}
        <span class="here" style={{ left: `${x(k)}px` }}>
          <i class="pebble" />
        </span>
      </div>
    </div>
  );
}

// ---- the page ----

const menu = signal(false);
/** where to play on from, while that is being asked */
const asking = signal(false);

/** On a phone lying on its side there is room beside the board, but none below it. */
const FLAT = '(max-height: 520px) and (min-aspect-ratio: 21/20)';
/** In half a phone screen the thread is left out. */
const HALF = '(max-height: 520px) and (max-aspect-ratio: 21/20)';
function useMedia(query: string) {
  const [on, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const look = () => set(m.matches);
    m.addEventListener('change', look);
    return () => m.removeEventListener('change', look);
  }, [query]);
  return on;
}

/** A game from the book, or one that came whole in the address. Or why there is none. */
function find(id: string): Game | Text {
  const r = records.value.find((x) => x.id === id);
  if (r) return !r.actions.length || replay(desk, r).length ? r : { zh: '它是另一版的丢方记下的，这一版摆不出来', en: 'Another version of Diufang wrote it down, and this one cannot set it up' };
  if (!id.startsWith('P')) return { zh: '这盘棋不在本子里了', en: 'This game is no longer in the book' };
  try {
    return { ...unpack(desk, id), foreign: true };
  } catch (e) {
    return (e as NotationError).text;
  }
}

export function ReviewPage({ id = '' }: { id?: string }) {
  const ours = useBoard('review');
  // The game stays open, whatever happens to its page in the book.
  const game = useMemo(() => find(id), [id]);
  const w = useMemo(() => ('setup' in game ? new Walk(new Review(game, desk, ai), places.get(id) ?? Infinity) : null), [game]);
  const flat = useMedia(FLAT);
  /** the walk whose game lies on the board */
  const [laid, setLaid] = useState<Walk | null>(null);

  useEffect(() => {
    if (!ours || !w || !on('review', id)) return;
    stage.setNear(meIn(w.review.game) ?? 0);
    w.open(0.6);
    setLaid(w);
    void w.review.start();
    // Everything stops the moment another page is called for: the table is no longer ours,
    // though this one stays on screen a little longer.
    return effect(() => {
      if (on('review', id)) return;
      places.set(id, w.at.peek());
      w.halt();
      w.review.stop();
      menu.value = asking.value = false;
    });
  }, [ours, w]);

  if (ours === false) return <Notice big={L('盘上正下着哩', 'The board is in use')} small={L('跟朋友的那盘还没下完。下完再来复盘', 'Your game with a friend is not over yet. This one can wait')} label={L('回去接着下', 'Back to the game')} run={() => go('game')} />;
  if (!('setup' in game)) return <Notice big={L('寻不见这盘棋', 'No game here')} small={tr(game)} label={L('翻棋谱', 'Open the book')} run={() => up('records')} />;
  return w && laid === w ? <Talk key={`${id}${flat}`} w={w} id={id} flat={flat} /> : null;
}

function Notice({ big, small, label, run }: { big: string; small: string; label: string; run: () => void }) {
  useView('game');
  return (
    <div class="hud-bottom" data-inset="bottom">
      <Plaque class="bar ending">
        <div class="prompt" role="status">
          <Big text={big} />
          <span>{small}</span>
        </div>
        <div class="next">
          <Seal onClick={run}>{label}</Seal>
        </div>
      </Plaque>
    </div>
  );
}

function Talk({ w, id, flat }: { w: Walk; id: string; flat: boolean }) {
  useNames();
  useView('game');
  const { review: r } = w;
  const { game } = r;
  useGameCard('review', id, game);
  const near: Side = meIn(game) ?? 0;
  const { knot } = w;
  const rests = w.rests.value;
  const aside = w.aside.value;

  // What would have been better is marked on the ground once the stones lie still.
  useEffect(() => {
    if (aside || !rests || !on('review')) return;
    table.extra.value = knot ? suggestion(knot.line[0]) : [];
    table.refresh();
  }, [knot, rests, aside]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const at = document.activeElement;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (at?.closest('[role=grid], [role=radiogroup], .menu-pop')) return;
      else if (e.key === 'ArrowRight') void w.to(w.at.value + 1);
      else if (e.key === 'ArrowLeft') void w.to(aside ? w.at.value : w.at.value - 1);
      else if (e.key === 'ArrowDown') void w.to(w.ahead(1) ?? -1);
      else if (e.key === 'ArrowUp') void w.to(w.ahead(-1) ?? -1);
      else if (e.key === 'Home') void w.to(0);
      else if (e.key === 'End') void w.to(w.last);
      else if (e.key === ' ' && !at?.closest('button')) void w.play();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    // Ahead of the board's own use of the arrows.
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [w, aside]);

  const { big, small } = say(w, useMedia(HALF));
  const k = w.at.value;
  useWayOut(back, flat);
  const record = records.value.find((x) => x.id === id);
  // At the end of a game that broke off there is nothing to ask: it goes on as it was.
  const rest = record && k === w.last && waits(record) ? record : null;
  const playOn = () => {
    w.halt();
    menu.value = false;
    if (!rest) return void (asking.value = !asking.value);
    takeUp(rest);
    go('game');
  };
  const more = (
    <IconCell icon="more" label={L('更多', 'More')} aria-expanded={menu.value} onClick={() => ((menu.value = !menu.value), (asking.value = false))} />
  );
  const body = (
    <>
      <Strand w={w} near={near} />
      <div class="prompt" role="status">
        <Big key={big} text={big} />
        <span>{small}</span>
      </div>
      <div class="ways">
        <Way w={w} />
        <Cell disabled={!rest && !canPlay(w)} aria-expanded={asking.value} onClick={playOn}>
          {rest ? goOn(rest.setup.seats) : L('接着下', 'Play on')}
        </Cell>
      </div>
      <div class="steps-row">
        <IconCell icon="first" label={L('回到开头', 'To the start')} disabled={!k && !aside} onClick={() => void w.to(0)} />
        <IconCell icon="prev" label={L('退一步', 'Back')} disabled={!k && !aside} onClick={() => void w.to(aside ? k : k - 1)} />
        <IconCell icon={w.playing.value ? 'pause' : 'play'} label={w.playing.value ? L('停一下', 'Pause') : L('放一遍', 'Play')} onClick={() => void w.play()} />
        <IconCell icon="next" label={L('走一步', 'On')} disabled={k === w.last} onClick={() => void w.to(k + 1)} />
        <IconCell icon="last" label={L('到末尾', 'To the end')} disabled={k === w.last} onClick={() => void w.to(w.last)} />
      </div>
      {asking.value && <PlayOn w={w} />}
    </>
  );
  const pop = menu.value && <More w={w} id={id} />;
  const heading = { title: L('复盘', 'Review'), sub: `${ruleName(game.setup.ruleId)} · ${pairing(game)}`, written: remarkOn(id) };
  return (
    <>
      {flat ? (
        <Plaque class="talk" data-flat data-inset="right">
          <header>
            <IconCell icon="back" label={L('返回', 'Back')} onClick={back} />
            <Heading {...heading} />
            {more}
          </header>
          {body}
          {pop}
        </Plaque>
      ) : (
        <Hud
          top={
            <>
              <TitleTag {...heading} narrow={game.setup.rule.cols > game.setup.rule.rows} onBack={back} />
              <Plaque class="corner" data-inset="upper">{more}</Plaque>
              {pop}
            </>
          }
        >
          <Plaque class="talk">{body}</Plaque>
        </Hud>
      )}
      <BoardGrid table={table} />
    </>
  );
}

/** The next thing worth doing: on to a knot, and there, see what would have been better. One button leads through the whole talk. */
function Way({ w }: { w: Walk }) {
  const { knot } = w;
  const ahead = w.ahead(1);
  const [label, run] = w.aside.value
    ? [L('放回去', 'Put it back'), () => w.to(w.at.value)]
    : knot && !w.told.has(knot.at)
      ? [L('摆给我看', 'Show me'), () => w.show(knot)]
      : knot && ahead === w.at.value
        ? [L('再摆给我看', 'Show me again'), () => w.show(knot)]
        : [L('看要紧处', 'Key turns'), () => w.to(ahead, true)];
  const nothing = !ahead && w.review.done.value;
  const Button = asking.value || nothing ? Cell : Seal;
  return (
    <Button class="way" disabled={!ahead} onClick={() => void run()}>
      {label}
    </Button>
  );
}

/** At a knot one plays on from before the mistake, elsewhere from what is on the board. */
const fork = (w: Walk) => (w.knot ? w.at.value - 1 : w.at.value);
const canPlay = (w: Walk) => {
  const k = fork(w);
  return k < w.last || !['few', 'stuck', 'quiet'].includes(w.review.game.result.how);
};

function PlayOn({ w }: { w: Walk }) {
  const { game } = w.review;
  const { seats, rule } = game.setup;
  const k = fork(w);
  const next: Turn | undefined = w.turns[k];
  const engine = seats.find((s) => s.kind === 'ai');
  const [level, setLevel] = useState<Level>(engine?.kind === 'ai' ? engine.level : choice.value.level);
  const both = !game.foreign && seats.every((s) => s.kind === 'human');
  const [me, setMe] = useState<Side | 2>(both ? 2 : (meIn(game) ?? next?.side ?? 0));
  const seat = (s: Side, label: string) => ({
    value: s,
    label: (
      <span class="seat">
        <img src={portrait(settings.value.pieces, s)} alt="" />
        {label}
      </span>
    ),
  });
  const begin = () => {
    const actions = game.actions.slice(0, k ? w.turns[k - 1].to : 0);
    // The two who played it here go on by their names.
    const next = me === 2 && both ? seats : ([0, 1].map((s) => (me === 2 || me === s ? { kind: 'human' } : { kind: 'ai', level })) as Setup['seats']);
    const setup: Setup = { ruleId: game.setup.ruleId, rule, clock: null, seats: next };
    // Somebody who has seen how it went has a head start, as after taking a turn back.
    startMatch(setup, { setup, start: game.start, actions, left: [0, 0], hints: 0, undos: 1 });
    go('game');
  };
  return (
    <Pop class="play-on" onAway={() => (asking.value = false)}>
      <p>
        <b>{L('从第 {k} 手下起', 'From turn {k}', { k: k + 1 })}</b>
        {game.setup.clock && <small>{L('这回不计时', 'Without a clock this time')}</small>}
      </p>
      <Pick
        label={L('你下哪家', 'Your side')}
        value={me}
        onPick={setMe}
        options={[seat(0, L('先手', 'First')), seat(1, L('后手', 'Second')), { value: 2, label: L('两个人', 'Two players') }]}
      />
      {me !== 2 && <Pick label={L('本事', 'Strength')} cols={3} value={level} onPick={setLevel} options={levelOptions.map((l) => ({ value: l, label: tr(LEVELS[l].name) }))} />}
      <Seal onClick={begin}>{L('下吧', 'Start')}</Seal>
    </Pop>
  );
}

function More({ w, id }: { w: Walk; id: string }) {
  const { game } = w.review;
  const r = records.value.find((x) => x.id === id);
  const link = gameLink(game);
  const run = (f: () => void) => () => {
    menu.value = false;
    f();
  };
  return (
    <Pop onAway={() => (menu.value = false)}>
      <p>
        <b>{ruleName(game.setup.ruleId)}</b>
        <small>{size(game.setup.rule)}</small>
      </p>
      {r ? (
        <Cell onClick={() => go('rubbing', id)}>{L('拓一张', 'Rubbing')}</Cell>
      ) : (
        <Cell
          onClick={run(() => {
            const { id } = take(game);
            places.set(id, w.at.value);
            go('review', id, true);
            toast(L('收进棋谱了', 'It is in the book now'));
          })}
        >
          {L('收进棋谱', 'Put in the book')}
        </Cell>
      )}
      {link && <Cell onClick={run(() => void copy(link))}>{L('拷个链接', 'Copy a link')}</Cell>}
      <Cell onClick={run(() => void copyText(game))}>{L('拷成文字', 'Copy as text')}</Cell>
      {canFile && <Cell onClick={run(() => save(game))}>{L('存成文件', 'Save as a file')}</Cell>}
      {canShare() && <Cell onClick={run(() => void send(game))}>{L('发给朋友', 'Send to a friend')}</Cell>}
      <Cell onClick={() => consult(game.setup)}>{L('看规矩', 'Rules of this game')}</Cell>
    </Pop>
  );
}
