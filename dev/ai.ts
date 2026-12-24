// A real game between two levels, to see the workers at work: ?rule=qifang&one=6&two=5&effort=full&workers=8
import { createAi, type Ai, type Effort, type Level } from '../src/engine/ai';
import { Engine, kindOf, Phase, TAKE, toOf, winChance } from '../src/engine/engine';
import { PRESETS, presetById } from '../src/engine/rules';
import { rulesModule } from '../src/game/wasm';

const NAMES = ['碎娃', '后生', '庄稼汉', '老把式', '方家', '方王'];
const $ = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;
const query = new URLSearchParams(location.search);

const fill = (id: string, items: [string, string][], value: string) => {
  const s = $<HTMLSelectElement>(id);
  s.innerHTML = items.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  s.value = query.get(id) ?? value;
};
fill('rule', PRESETS.map((p) => [p.id, p.zh.name]), 'qifang');
for (const id of ['one', 'two']) fill(id, NAMES.map((n, i) => [String(i + 1), `${i + 1} ${n}`]), id === 'one' ? '6' : '5');
fill('effort', ['light', 'normal', 'full'].map((e): [string, string] => [e, e]), 'normal');
fill('workers', [['', 'auto'], ...[1, 2, 4, 8, 12, 16].map((n): [string, string] => [String(n), String(n)])], '');

const module = await rulesModule();
const e = new Engine(module);

/** Longest gap between two frames since the last reading: shows whether the page stays fluid. */
let gap = 0;
let before = performance.now();
const watch = (now: number) => {
  gap = Math.max(gap, now - before);
  before = now;
  requestAnimationFrame(watch);
};
requestAnimationFrame(watch);
const worstFrame = () => {
  const g = gap;
  gap = 0;
  return g;
};

function draw(cols: number, rows: number, last: number) {
  const { cells } = e.view();
  const lines = [
    ...Array.from({ length: rows }, (_, r) => `<path class="line" d="M0 ${r}H${cols - 1}"/>`),
    ...Array.from({ length: cols }, (_, c) => `<path class="line" d="M${c} 0V${rows - 1}"/>`),
  ];
  const stones = [...cells].map((c, p) => {
    const [x, y] = [p % cols, Math.floor(p / cols)];
    const mark = p === last ? `<circle class="last" cx="${x}" cy="${y}" r="0.42"/>` : '';
    if (!c) return mark;
    return (c === 3 ? `<circle class="b dead" cx="${x}" cy="${y}" r="0.2"/>` : `<circle class="${c === 1 ? 'a' : 'b'}" cx="${x}" cy="${y}" r="0.36"/>`) + mark;
  });
  const svg = $<SVGElement>('board');
  svg.setAttribute('viewBox', `-0.6 -0.6 ${cols + 0.2} ${rows + 0.2}`);
  svg.innerHTML = lines.join('') + stones.join('');
}

const row = (cells: (string | number)[], tag = 'td') => `<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`;

const effort = () => $<HTMLSelectElement>('effort').value as Effort;
function service(): Ai {
  const a = createAi(module, { workers: Number($<HTMLSelectElement>('workers').value) || undefined });
  a.setEffort(effort());
  return a;
}

let ai: Ai | null = null;
let stop = new AbortController();

async function game() {
  stop.abort();
  stop = new AbortController();
  const { signal } = stop;
  ai?.dispose();
  ai = service();
  const { engine: rule } = presetById($<HTMLSelectElement>('rule').value)!;
  const levels = ['one', 'two'].map((id) => Number($<HTMLSelectElement>(id).value) as Level);
  const actions: number[] = [];
  const spent = levels.map(() => ({ moves: 0, ms: 0, max: 0, nodes: 0, depth: 0, frame: 0 }));
  $('moves').innerHTML = row(['#', 'level', 'move', 'ms', 'depth', 'nodes', 'win %', 'frame'], 'th');

  let t = performance.now();
  await ai.setRule(rule);
  const load = performance.now() - t;
  e.setRule(rule);
  e.reset();
  draw(rule.cols, rule.rows, -1);
  worstFrame();
  try {
    for (;;) {
      const v = e.view();
      if (v.phase === Phase.Over) {
        document.documentElement.dataset.done = '1';
        $('state').textContent = `Over after ${actions.length} actions: ${v.winner === 2 ? 'draw' : `${NAMES[levels[v.winner] - 1]} wins`}`;
        return;
      }
      $('state').textContent = `${NAMES[levels[v.side] - 1]} is thinking. Rules and first worker ready in ${load.toFixed(0)} ms.`;
      t = performance.now();
      const thought = await ai.choose({ start: null, actions }, levels[v.side], { signal });
      const ms = performance.now() - t;
      const [best] = thought.moves;
      if (!e.apply(best.action)) throw new Error(`illegal action ${best.action}`);
      actions.push(best.action);
      const s = spent[v.side];
      const frame = worstFrame();
      s.moves++;
      s.ms += ms;
      s.max = Math.max(s.max, ms);
      s.nodes += thought.nodes;
      s.depth += thought.depth;
      s.frame = Math.max(s.frame, frame);
      draw(rule.cols, rule.rows, toOf(best.action));
      $('moves').firstElementChild!.firstElementChild!.insertAdjacentHTML(
        'afterend',
        row([
          actions.length,
          NAMES[levels[v.side] - 1],
          (kindOf(best.action) === TAKE ? '×' : '') + toOf(best.action),
          ms.toFixed(0),
          thought.depth,
          thought.nodes.toLocaleString(),
          (100 * winChance(best.score)).toFixed(0),
          frame.toFixed(0),
        ]),
      );
      $('sum').innerHTML =
        row(['', 'level', 'actions', 'mean ms', 'max ms', 'mean depth', 'Mnodes/s', 'worst frame'], 'th') +
        spent
          .map((x, i) =>
            row([i + 1, NAMES[levels[i] - 1], x.moves, (x.ms / x.moves || 0).toFixed(0), x.max.toFixed(0), (x.depth / x.moves || 0).toFixed(1), (x.nodes / x.ms / 1000 || 0).toFixed(2), x.frame.toFixed(0)]),
          )
          .join('');
    }
  } catch (err) {
    if ((err as Error).name !== 'AbortError') throw err;
  }
}

/** Starts and aborts analyses at random moments, then checks that the pool still answers, and how soon. */
async function storm(): Promise<string> {
  stop.abort();
  const a = service();
  await a.setRule(presetById('qifang')!.engine);
  await a.analyse({ start: null, actions: [24] }, { ms: 500 });
  const heard: number[] = [];
  const next: number[] = [];
  for (let i = 0; i < 60; i++) {
    const c = new AbortController();
    const p = a.analyse({ start: null, actions: [24] }, { ms: 5000, signal: c.signal }).then(() => 'finished', (err: Error) => err.name);
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 60));
    let t = performance.now();
    c.abort();
    if ((await p) !== 'AbortError') throw new Error('expected an AbortError');
    heard.push(performance.now() - t);
    t = performance.now();
    await a.choose({ start: null, actions: [] }, 6);
    next.push(performance.now() - t);
  }
  const late = await a.analyse({ start: null, actions: [24] }, { ms: 500 });
  a.dispose();
  const show = (l: number[]) => `median ${l.sort((x, y) => x - y)[l.length >> 1].toFixed(1)}, worst ${l[l.length - 1].toFixed(1)} ms`;
  return `abort heard: ${show(heard)}. Forced move right after (includes its pause): ${show(next)}. Afterwards depth ${late.depth}, ${late.nodes.toLocaleString()} nodes.`;
}

$('go').addEventListener('click', game);
$('effort').addEventListener('change', () => ai?.setEffort(effort()));
$('storm').addEventListener('click', async () => {
  $('state').textContent = 'Storm…';
  $('state').textContent = await storm();
});
Object.assign(window, { storm });
if (!query.has('idle')) game();
