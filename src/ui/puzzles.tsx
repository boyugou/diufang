import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { PUZZLES, THEMES, type Puzzle, type Theme } from '../content/puzzles';
import { decodeView } from '../engine/engine';
import { PRESETS } from '../engine/rules';
import { lying } from '../game/laying';
import { dayOf, nextFor, puzzleFor, runOn, skill } from '../game/solve';
import { choice, daily, draft, solved, tried } from '../game/store';
import { lay, stage, still, table } from '../game/world';
import { joint, L, tr } from '../i18n';
import { useView } from './app';
import { MiniBoard } from './board';
import { copy } from './copy';
import { Icon } from './icons';
import { useEscape } from './keys';
import { Cell, Choices, Group, IconCell, Item, Panel, Pick, Seal } from './kit';
import { Month, ringAround, written } from './month';
import { dateOf, EFFORT, howItWent, inARow, question, report, weekdayOf } from './puzzle-words';
import './puzzles.css';
import { back, go, later, on } from './route';
import { puzzleLink, ruleOf, Sitting, Taken, Tally, useBoard } from './solving';
import { ruleName } from './words';

export function PuzzlesPage({ id }: { id?: string }) {
  return id ? <Sitting key={id} id={id} /> : <Book />;
}

/** A position as a small drawing: dots for one side, strokes for the other, and a red ring once it is solved. */
function Diagram({ puzzle: p, size = 56 }: { puzzle: Puzzle; size?: number }) {
  const { cols, rows, palace } = ruleOf(p);
  const cells = decodeView(p.start).cells;
  const draw = (want: number, mark: (x: number, y: number) => string) => Array.from(cells, (c, i) => (c === want ? mark(i % cols, Math.floor(i / cols)) : '')).join('');
  const lines = [...Array.from({ length: cols }, (_, c) => `M${c} 0V${rows - 1}`), ...Array.from({ length: rows }, (_, r) => `M0 ${r}H${cols - 1}`)];
  const [mx, my] = [(cols - 1) / 2, (rows - 1) / 2];
  const done = solved.value[p.id];
  return (
    <svg class="diagram" viewBox={`-0.9 -0.9 ${cols + 0.8} ${rows + 0.8}`} width={size} height={(size * (rows + 0.8)) / (cols + 0.8)} aria-hidden="true" data-done={done ? '' : undefined}>
      <path class="lines" d={lines.join('') + (palace ? `M${mx - 1} ${my - 1}l2 2m0 -2l-2 2` : '')} />
      <path class="dots" d={draw(1, (x, y) => `M${x - 0.34} ${y}a.34 .34 0 1 0 .68 0a.34 .34 0 1 0 -.68 0`)} />
      <path class="strokes" d={draw(2, (x, y) => `M${x - 0.34} ${y + 0.17}l.68 -.34`)} />
      <path class="gone" d={draw(3, (x, y) => `M${x - 0.2} ${y - 0.2}l.4 .4m0 -.4l-.4 .4`)} />
      {done && <path class="ring" data-help={done.help || undefined} d={ringAround(mx, my, mx + 0.62, my + 0.62)} />}
    </svg>
  );
}

const standing = (p: Puzzle) => {
  const s = solved.value[p.id];
  return s ? howItWent(s) : tried.value[p.id] ? L('试过，还没做出来', 'Tried, not solved yet') : L('还没做', 'Not tried yet');
};

/** Drawings in rows. Arrow keys go from one to the next. */
function Shelf({ label, puzzles, at, onPick }: { label: string; puzzles: Puzzle[]; at: Puzzle; onPick: (p: Puzzle) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const here = Math.max(0, puzzles.indexOf(at));
  const step = (e: KeyboardEvent) => {
    const cells = [...box.current!.children] as HTMLElement[];
    const cols = cells.filter((c) => c.offsetTop === cells[0].offsetTop).length;
    const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (!by) return;
    e.preventDefault();
    if (!puzzles[here + by]) return;
    onPick(puzzles[here + by]);
    cells[here + by].focus();
  };
  return (
    <div ref={box} class="shelf" role="radiogroup" aria-label={label} onKeyDown={step}>
      {puzzles.map((p, i) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          class="cell"
          aria-checked={p === at}
          aria-label={[ruleName(p.rule), question(p), standing(p)].join(joint('，', ', '))}
          tabIndex={i === here ? 0 : -1}
          onClick={() => onPick(p)}
          onDblClick={() => solve(p)}
        >
          <Diagram puzzle={p} />
        </button>
      ))}
    </div>
  );
}

/** What was being looked at, so that the book opens at the same place after a puzzle. */
const chosen = signal<Puzzle | null>(null);
const level = signal<Puzzle['level'] | null>(null);
const only = signal<string | null>(null);
/** The day on the white sheet, if it is not today, and whether the calendar below it is open. */
const leaf = signal<number | null>(null);
const leafing = signal(false);
let scrolled = 0;

function solve(p: Puzzle, id = p.id) {
  chosen.value = p;
  go('puzzles', id);
}

function Book() {
  useView('game');
  const ours = useBoard('puzzles');
  const [day] = useState(() => dayOf(new Date()));
  const today = puzzleFor(day, PUZZLES);
  const next = nextFor(PUZZLES, choice.value.ruleId, today);
  useMemo(() => {
    if (!chosen.value || solved.value[chosen.value.id]) {
      chosen.value = solved.value[today.id] ? (next ?? today) : today;
      leaf.value = null;
    }
    level.value ??= Math.min(5, Math.round(skill(PUZZLES))) as Puzzle['level'];
  }, []);
  const at = chosen.value!;
  const own = draft.value;
  const pick = (p: Puzzle) => (chosen.value = p);
  // What lies on the white sheet
  const sheet = leaf.value ?? day;
  const its = leaf.value === null ? today : puzzleFor(sheet, PUZZLES);
  const enter = () => solve(its, leaf.value === null ? 'today' : written(sheet));
  const turn = (d: number) => {
    leaf.value = d === day ? null : d;
    pick(puzzleFor(d, PUZZLES));
  };
  const leaves = () => {
    leafing.value = !leafing.value;
    if (!leafing.value && leaf.value !== null) turn(day);
  };
  useEscape(leaves, leafing.value);
  const calendar = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(leafing.value);
  useEffect(() => {
    if (leafing.value && !wasOpen.current) calendar.current!.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' });
    wasOpen.current = leafing.value;
  }, [leafing.value]);

  // The puzzle that is looked at lies on the ground as well.
  useEffect(() => {
    if (!ours) return;
    return later('puzzles', () => {
      stage.setNear(at.side);
      lay(ruleOf(at), 1.1);
      table.open(ruleOf(at), { start: at.start, seconds: 0.7 });
    }, 60);
  }, [ours, at]);

  const page = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = page.current!.parentElement!;
    box.scrollTop = scrolled;
    return () => void (scrolled = on('puzzles') ? box.scrollTop : 0);
  }, []);

  return (
    <Panel title={L('残局', 'Puzzles')} onClose={back} data-inset="right" class="puzzles" foot={ours === false ? <Taken /> : <Foot at={at} today={today} known={(at === its && sheet === day) || at === next} onGo={at === its ? enter : () => solve(at)} />}>
      <div ref={page}>
        <Sheet puzzle={its} day={sheet} late={sheet < day} at={at} onPick={pick} onOpen={enter} />
        {(daily.value.last > 0 || Object.keys(solved.value).length > 0) && (
          <div class="earlier" ref={calendar}>
            <Item title={L('往日的', 'Earlier days')} end={leafing.value ? L('收起', 'Close') : L('翻开', 'Open')} aria-expanded={leafing.value} onClick={leaves} />
            {leafing.value && (
              <Month
                today={day}
                day={sheet}
                onPick={turn}
                onOpen={(d) => {
                  turn(d);
                  solve(puzzleFor(d, PUZZLES), d === day ? 'today' : written(d));
                }}
              />
            )}
          </div>
        )}
        {next && (
          <Group title={L('接下来试试这个', 'You could try this next')}>
            <Item
              class="next-one"
              aria-pressed={at === next}
              image={<Diagram puzzle={next} />}
              title={question(next)}
              sub={`${ruleName(next.rule)} · ${tr(EFFORT[next.level])}`}
              onClick={() => pick(next)}
              onDblClick={() => solve(next)}
            />
          </Group>
        )}
        <Collection at={at} onPick={pick} />
        <Group title={L('考考别人', 'For somebody else to solve')}>
          <Item
            image={own?.cells.some(Boolean) && <MiniBoard rule={own.rule} cells={lying(own)} size={54} />}
            title={L('自己摆个残局', 'Set up your own')}
            sub={L('摆好了跟机器下，或者发给朋友', 'Then play it against the computer, or send it to a friend')}
            end={<Icon name="forward" size={20} />}
            onClick={() => go('position')}
          />
        </Group>
      </div>
    </Panel>
  );
}

/** The way in. A drawing from the shelves does not say what is asked, so it is said here. */
function Foot({ at, today, known, onGo }: { at: Puzzle; today: Puzzle; known: boolean; onGo: () => void }) {
  const done = solved.value[at.id];
  return (
    <>
      {!known && (
        <p class="about-one" key={at.id}>
          <b>{question(at)}</b>
          <small>
            {ruleName(at.rule)} · {tr(EFFORT[at.level])}
            {(done || tried.value[at.id]) && ` · ${standing(at)}`}
          </small>
        </p>
      )}
      <Seal onClick={onGo}>{done ? L('重做这道', 'Once more') : at === today ? L('做今天的', 'Solve today’s') : L('做这道', 'Solve this one')}</Seal>
    </>
  );
}

/** The puzzle of a day, as on a calendar with a leaf for each. */
function Sheet({ puzzle: p, day, late, at, onPick, onOpen }: { puzzle: Puzzle; day: number; late: boolean; at: Puzzle; onPick: (p: Puzzle) => void; onOpen: () => void }) {
  const done = solved.value[p.id];
  const run = late ? 0 : runOn(day);
  const open = daily.value.last < day;
  return (
    <div class="today" data-chosen={at === p || undefined}>
      <Cell aria-pressed={at === p} onClick={() => onPick(p)} onDblClick={onOpen}>
        <span class="dateline">
          {dateOf(day)} <i>{weekdayOf(day)}</i>
        </span>
        <strong>{question(p)}</strong>
        <small>
          {ruleName(p.rule)} · {tr(EFFORT[p.level])}
          {done && ` · ${howItWent(done)}`}
        </small>
      </Cell>
      {run > 0 && (
        <div class="run">
          <Tally n={run} open={open} />
          <small aria-hidden="true">{inARow(run, open)}</small>
          {done && <IconCell icon="share" size={20} label={L('拷给朋友', 'Copy for a friend')} onClick={() => void copy(report(day, done, run, puzzleLink(p)))} />}
        </div>
      )}
    </div>
  );
}

const listing = signal(false);

/** All puzzles: chapters by how long they take, sorted by what they are about. */
function Collection({ at, onPick }: { at: Puzzle; onPick: (p: Puzzle) => void }) {
  const mine = PUZZLES.filter((p) => !only.value || p.rule === only.value);
  const levels = ([1, 2, 3, 4, 5] as const).filter((l) => mine.some((p) => p.level === l));
  const now = levels.reduce((a, b) => (Math.abs(b - level.value!) < Math.abs(a - level.value!) ? b : a), levels[0]);
  const count = (list: Puzzle[]) => `${list.filter((p) => solved.value[p.id]).length} / ${list.length}`;
  const page = mine.filter((p) => p.level === now).sort((a, b) => +(b.rule === choice.value.ruleId) - +(a.rule === choice.value.ruleId) || a.rule.localeCompare(b.rule) || a.ask - b.ask);
  const sets = PRESETS.filter((r) => PUZZLES.some((p) => p.rule === r.id));
  useEscape(() => (listing.value = false), listing.value);
  const keep = (id: string | null) => {
    only.value = id;
    listing.value = false;
  };
  return (
    <>
      <Group title={L('要多大工夫', 'How long it takes')} class="efforts">
        <Pick
          label={L('要多大工夫', 'How long it takes')}
          class="tight"
          value={now}
          onPick={(l) => (level.value = l)}
          options={levels.map((l) => ({
            value: l,
            label: (
              <span>
                {tr(EFFORT[l])}
                <small>{count(mine.filter((p) => p.level === l))}</small>
              </span>
            ),
          }))}
        />
        {sets.length > 1 && (
          <Item
            title={listing.value ? L('要哪一套规矩', 'Which rules') : only.value ? ruleName(only.value) : L('各套规矩都有', 'All rule sets')}
            end={listing.value ? L('收起', 'Close') : L('换一套', 'Change')}
            aria-expanded={listing.value}
            onClick={() => (listing.value = !listing.value)}
          />
        )}
        {listing.value && (
          <Choices label={L('规矩', 'Rules')}>
            <Item role="option" aria-selected={!only.value} title={L('各套规矩都有', 'All rule sets')} end={count(PUZZLES)} onClick={() => keep(null)} />
            {sets.map((r) => (
              <Item key={r.id} role="option" aria-selected={only.value === r.id} image={<MiniBoard rule={r.engine} size={34} />} title={ruleName(r.id)} end={count(PUZZLES.filter((p) => p.rule === r.id))} onClick={() => keep(r.id)} />
            ))}
          </Choices>
        )}
      </Group>
      {(Object.keys(THEMES) as Theme[]).map((t) => {
        const puzzles = page.filter((p) => p.theme === t);
        return (
          puzzles.length > 0 && (
            <Group key={t} title={tr(THEMES[t])}>
              <Shelf label={tr(THEMES[t])} puzzles={puzzles} at={at} onPick={onPick} />
            </Group>
          )
        );
      })}
    </>
  );
}
