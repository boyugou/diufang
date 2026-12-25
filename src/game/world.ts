import { effect, signal } from '@preact/signals';
import { audio } from '../audio';
import { createAi, type Ai, type Level } from '../engine/ai';
import { Engine } from '../engine/engine';
import { PRESETS, presetById, type RuleSpec } from '../engine/rules';
import { sets } from '../scene/pieces';
import { places } from '../scene/places';
import { Stage } from '../scene/stage';
import type { BoardSpec, PieceId, SceneId } from '../scene/types';
import { L } from '../i18n';
import { toast } from '../ui/toast';
import { Match, type Ended, type Far } from './match';
import { placeFor } from './season';
import { change, choice, clockFor, person, saved, settings, shelve, type GameRecord, type Saved, type Seat, type Settings, type Setup, type Speed } from './store';
import { Table } from './table';
import { rulesModule } from './wasm';

/** The one stage, table and engine that every page shares. */
export let stage: Stage;
export let table: Table;
export let ai: Ai;
/** The rules on their own, for looking at games that are not on the table. */
export let desk: Engine;

export const match = signal<Match | null>(null);
/** The first picture is on the screen. */
export const shown = signal(false);
/** How many pages speak of points by their names, which are then written at the edge of the board. */
export const naming = signal(0);

export const boardOf = (r: RuleSpec): BoardSpec => ({ cols: r.cols, rows: r.rows, palace: r.palace > 0, corners: r.noCorners === 0 });

export const still = () => settings.value.still ?? matchMedia('(prefers-reduced-motion: reduce)').matches;

export function setVolume(s: Partial<Pick<Settings, 'effects' | 'ambience' | 'mute'>>) {
  change(s);
  const { effects, ambience, mute } = settings.value;
  audio.setVolume(mute ? 0 : effects, mute ? 0 : ambience);
}

/** Moves to another place. If that cannot be fetched one stays, and says so. */
export async function moveTo(scene: SceneId) {
  change({ scene });
  // Somebody may have chosen again since.
  if ((await stage.setScene(scene)) || settings.value.scene !== scene) return;
  change({ scene: stage.place });
  missing();
}

/** The same with other pieces. */
export async function take(pieces: PieceId) {
  change({ pieces });
  if ((await stage.setPieces(pieces)) || settings.value.pieces !== pieces) return;
  // What was chosen just before may never have been laid down. The shards of the history lie nowhere that one can choose.
  change({ pieces: stage.pieces as PieceId });
  missing();
}

const missing = () => toast(L('没取下来，多半是网断了', 'Nothing arrived. The connection may be down'));

/** Moves to the place that suits the hour, if the player wants that. */
export function follow() {
  const { season, scene } = settings.value;
  const now = season ? placeFor(new Date()) : scene;
  if (now === scene) return;
  if (stage) void moveTo(now);
  else change({ scene: now });
}

export async function boot(host: HTMLElement) {
  follow();
  const { scene, pieces, quality, sharp, rate, help, aim } = settings.value;
  setVolume({});
  const [module, here, there] = await Promise.all([rulesModule(), places.bring(scene), sets.bring(pieces)]);
  // Without the place or the pieces that were chosen one begins with those that are always there. The choice stays for the next time.
  stage = new Stage(host, { quality, sharp, rate, still: still(), scene: here ? scene : 'loess', pieces: there ? pieces : 'stone' });
  if (!here || !there) shown.subscribe((now) => now && missing());
  table = new Table(stage, await Engine.open(module));
  table.help.value = help;
  table.aim.value = aim;
  ai = createAi(module);
  ai.setEffort(settings.value.effort);
  desk = await Engine.open(module);
  effect(() => stage.setNames(settings.value.names || naming.value > 0));
  if (import.meta.env.DEV) Object.assign(window, { df: { stage, table, ai, match, settings, choice } });
  window.addEventListener('pointerdown', () => audio.unlock(), { capture: true });
  window.addEventListener('keydown', () => audio.unlock(), { capture: true });
  document.addEventListener('visibilitychange', () => audio.suspend(document.hidden));
  // Registered after the ones in store.ts, so what another window wrote is known by now.
  window.addEventListener('storage', goAlong);
}

/** Settings and games that came from another device hold at once: for the ground, the ear, and the game on the table. */
export function adopt() {
  const { pieces, help, aim } = settings.value;
  setVolume({});
  follow();
  void stage.setScene(settings.value.scene);
  void stage.setPieces(pieces);
  void stage.setPicture({ still: still() });
  table.help.value = help;
  table.aim.value = aim;
  table.refresh();
  goAlong();
}

let drawn = '';
/** Draws the board for a rule set, unless it is already on the ground. `null` leaves the ground bare. True if there was something to do. */
export function lay(r: RuleSpec | null, seconds = 0): boolean {
  const b = r && boardOf(r);
  const key = JSON.stringify(b);
  if (key === drawn) return false;
  drawn = key;
  void stage.setBoard(b, seconds);
  return true;
}

/** The game that was over when its board was needed for something else. */
let last: { from: Saved; ended: Ended } | null = null;

function open(m: Match) {
  match.value?.close();
  last = null;
  match.value = m;
  stage.setNear(m.me);
  m.begin();
}

/** Another window has played on with the game that lies here. This one goes along, or the next move here would wipe out all that. */
function goAlong() {
  const m = match.value;
  const news = m?.news;
  if (!m || !news) return;
  const next = new Match(table, news.from.setup, ai, news.from, false, null, news.ended);
  next.pace = m.pace;
  next.paused.value = m.paused.value;
  m.close(false);
  open(next);
}

/** Seconds between two moves of the engine against itself. */
const PACES: Record<Speed, number> = { slow: 1.8, normal: 0.35, fast: 0 };
/** Takes effect with the next move of the game that one looks on at. */
export function setSpeed(speed: Speed) {
  choice.value = { ...choice.value, speed };
  if (match.value?.watching && !match.value.idle) match.value.pace = PACES[speed];
}

/** Turns what was chosen on the setup page into a game. */
export function setupFrom(): Setup {
  const c = choice.value;
  const preset = presetById(c.ruleId);
  const engine = (level: Level): Seat => ({ kind: 'ai', level });
  const foe: Seat = c.opponent === 'friend' ? { kind: 'remote', name: '' } : engine(c.level);
  const human: Seat = { kind: 'human' };
  const first = c.first === 'lot' ? Math.random() < 0.5 : c.first === 'me';
  const seats: [Seat, Seat] = c.opponent === 'human' ? [person(c.names[0]), person(c.names[1])] : c.opponent === 'watch' ? [engine(c.watch[0]), engine(c.watch[1])] : first ? [human, foe] : [foe, human];
  const rule = preset?.engine ?? c.own;
  return { ruleId: preset ? preset.id : null, rule, seats, clock: c.opponent === 'watch' ? null : clockFor(c.clock, rule) };
}

export function startMatch(setup: Setup, from: Saved | null = null, far: Far | null = null): Match {
  leaveMatch();
  follow();
  stage.loud = 1;
  lay(setup.rule, from ? 0 : 1.6);
  const m = new Match(table, setup, ai, from, false, far);
  if (m.watching) m.pace = PACES[choice.value.speed];
  // Only one game can wait to be played on.
  if (!far && from !== saved.value && shelve()) toast(L('先头那盘没下完，收在棋谱里了', 'Your unfinished game is in the game book'), undefined, 5000);
  open(m);
  return m;
}

/** Whether a game in the book broke off halfway and can simply go on. */
export const waits = (r: GameRecord) => r.result.how === 'open' && !r.foreign && r.setup.seats.every((s) => s.kind !== 'remote');

/** Goes on with a game from the book where it broke off. */
export function takeUp(r: GameRecord) {
  // It may have been taken up before, and be further on by now.
  const g = saved.value?.id === r.id ? saved.value : r;
  startMatch(g.setup, g);
}

/** Seconds in which one may look at how the game behind the title has ended. */
const SEEN = 6;
/** A slow game of the engine against itself, for the home page. Once it is over, the next one begins. */
export function startIdle() {
  const before = match.value;
  if (before?.idle && !before.result.value) return;
  const rule = PRESETS[0];
  // With the first picture everything is there. After that one sees how the board is drawn.
  lay(rule.engine, shown.value ? 0.9 : 0);
  const m = alone({ ruleId: rule.id, rule: rule.engine, seats: [{ kind: 'ai', level: 4 }, { kind: 'ai', level: 4 }], clock: null });
  open(m);
  effect(() => {
    if (m.result.value) setTimeout(() => match.value === m && startIdle(), SEEN * 1000);
  });
}
/** For pages that show nothing of their own on the ground: whoever opens one of them first finds the same game there, and not bare earth. */
export const furnish = () => void (drawn || startIdle());
function alone(setup: Setup, actions?: number[]) {
  stage.loud = 0.3;
  const m = new Match(table, setup, ai, actions ? { setup, actions, left: [0, 0], hints: 0, undos: 0 } : null, true);
  m.pace = 1.1;
  return m;
}
/** The same behind another page, with a game that is under way. One that was over before can still be laid out again. */
export function goOnAlone(setup: Setup, actions: number[]) {
  const before = last;
  open(alone(setup, actions));
  last = before;
}

/** Lays the last finished game out again, for whoever comes back from looking at it. False if there is none. */
export function showEnd(): boolean {
  if (!last) return false;
  const { from, ended } = last;
  stage.loud = 1;
  lay(from.setup.rule);
  open(new Match(table, from.setup, ai, from, false, null, ended));
  return true;
}

/** Ends whatever is on the table; an unfinished game stays saved. */
export function leaveMatch() {
  const m = match.value;
  if (m?.ended && !m.idle && !m.far) last = { from: m.state, ended: m.ended };
  m?.close();
  match.value = null;
}

/**
 * For pages that show something on the board: clears the table for them. An unfinished game
 * stays saved and comes back when the player returns to it. False if the board has to be
 * left alone, because somebody on another device is in the middle of a game on it.
 */
export function takeBoard(): boolean {
  const m = match.value;
  if (m && !m.result.value && m.setup.seats.some((s) => s.kind === 'remote')) return false;
  leaveMatch();
  stage.loud = 1;
  stage.setNear(0);
  table.frozen = false;
  table.allow = null;
  table.hands.value = 'none';
  table.onChoose = (a) => void table.act(a);
  return true;
}
