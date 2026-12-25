import { effect, signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { PUZZLES, type Puzzle } from '../content/puzzles';
import { presetById } from '../engine/rules';
import { dayOf, nextFor, puzzleFor, runOn, Solve } from '../game/solve';
import { settings, solved } from '../game/store';
import { ai, desk, lay, match, stage, still, table, takeBoard } from '../game/world';
import { joint, L, tr } from '../i18n';
import { linkTo } from '../net/share';
import { useView } from './app';
import { useCard } from './card';
import { copy } from './copy';
import { Announcer, BoardGrid } from './grid';
import { Big, Hud, PromptBar, TitleTag } from './hud';
import { Tallied } from './icons';
import { Act, Cell, fromStart, IconCell, InTime, Plaque, Pop, Seal } from './kit';
import { dayIn } from './month';
import { portrait } from './portrait';
import { after, dateOf, EFFORT, inARow, praise, promptOf, question, report } from './puzzle-words';
import { back, go, later, on, up, type Page } from './route';
import { toast } from './toast';
import { pointName, ruleName, size } from './words';

export const ruleOf = (p: Puzzle) => presetById(p.rule)!.engine;

/**
 * Asks for the board when this page opens: null until that is settled, false if a game with
 * somebody far away is on it. A game page that is just leaving would start its game again
 * if the board were taken from it too soon.
 */
export function useBoard(page: Page): boolean | null {
  const [ours, set] = useState<boolean | null>(null);
  useEffect(() => later(page, () => set(takeBoard()), match.value && !match.value.idle ? 330 : 0), []);
  return ours;
}

/** Null if there is no address that others could open. */
export const puzzleLink = (p: Puzzle) => linkTo(`puzzles/${p.id}`);

/** Days in a row, counted in strokes of 正. */
export function Tally({ n, open }: { n: number; open?: boolean }) {
  return (
    <span class="tally" role="img" aria-label={inARow(n, open)} title={inARow(n, open)}>
      {Array.from({ length: Math.ceil(n / 5) }, (_, i) => (
        <Tallied key={i} n={Math.min(5, n - i * 5)} />
      ))}
    </span>
  );
}

/** The same just after today's was solved: its stroke is still red. A long run is told in figures. */
function Fresh({ n }: { n: number }) {
  if (n <= 15) return <Tally n={n} />;
  return (
    <span class="tally" role="img" aria-label={inARow(n)} title={inARow(n)}>
      <small>{L('第 {n} 天', 'Day {n}', { n })}</small>
      <Tallied n={((n - 1) % 5) + 1} />
    </span>
  );
}

/** What there is to say while a game with somebody far away is on the board. */
export function Taken({ small = L('下完这盘，再来做残局', 'There is a game on the board. The puzzles can wait') }: { small?: string }) {
  return (
    <>
      <div class="prompt">
        <Big text={L('盘上正跟朋友下着哩', 'Your friend is waiting')} />
        <span>{small}</span>
      </div>
      <Seal onClick={() => go('game')}>{L('回去接着下', 'Back to the game')}</Seal>
    </>
  );
}

/** The last one worked on, so that a look at the rules does not cost the moves already found. */
let current: Solve | null = null;
const menu = signal(false);

export function Sitting({ id }: { id: string }) {
  const ours = useBoard('puzzles');
  // The day the page was opened counts, also if it is solved after midnight.
  const [{ day, late, puzzle }] = useState(() => {
    const now = dayOf(new Date());
    const day = id === 'today' ? now : dayIn(id);
    if (day !== null) return { day, late: day < now, puzzle: day > now ? undefined : puzzleFor(day, PUZZLES) };
    // Today's may have been picked from the shelves as well.
    const puzzle = PUZZLES.find((p) => p.id === id);
    return { day: puzzle === puzzleFor(now, PUZZLES) ? now : null, late: false, puzzle };
  });
  const [s, setSolve] = useState<Solve | null>(null);
  useEffect(() => {
    if (!puzzle) {
      toast(L('集子里寻不见这道题了', 'That puzzle is no longer in the book'));
      up('puzzles');
      return;
    }
    if (!ours || !on('puzzles', id)) return;
    if (current?.puzzle !== puzzle || current.day !== day) current = new Solve(table, ai, desk, puzzle, { day, late, auto: !still() });
    const mine = current;
    stage.setNear(puzzle.side);
    lay(ruleOf(puzzle), 1.1);
    mine.open();
    setSolve(mine);
    // Everything stops the moment another page is called for, and only once: this one stays on
    // screen a little longer, but the table is no longer its own.
    let gone = false;
    return effect(() => {
      if (gone || on('puzzles', id)) return;
      gone = true;
      mine.stop();
      table.frozen = true;
      menu.value = false;
    });
  }, [ours]);
  if (ours === false)
    return (
      <Hud top={<TitleTag title={L('残局', 'Puzzles')} onBack={back} />}>
        <Plaque class="bar ending taken">
          <Taken />
        </Plaque>
      </Hud>
    );
  return s && <Board id={id} s={s} day={day} late={late} />;
}

function Board({ id, s, day, late }: { id: string; s: Solve; day: number | null; late: boolean }) {
  useView('game');
  const { puzzle: p } = s;
  useCard('puzzles', id, L('丢方残局：{question}', 'A Diufang puzzle: {question}', { question: question(p) }), `puzzles/${p.id}`);
  const state = s.state.value;
  const over = state === 'solved' || state === 'shown';
  const next = over ? nextFor(PUZZLES, p.rule, p) : null;
  const onward = () => (next ? go('puzzles', next.id, true) : up('puzzles'));

  useEffect(() => {
    const plain = (e: KeyboardEvent) => !(e.metaKey || e.ctrlKey || e.altKey);
    const key = (e: KeyboardEvent) => {
      if (!plain(e) || e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 'h') s.hint();
      else if (k === 'n' && over) onward();
      else return;
      e.preventDefault();
    };
    // With nothing left to find, the arrows walk through the line instead of over the board.
    const walk = (e: KeyboardEvent) => {
      const by = over && plain(e) && ({ ArrowLeft: -1, ArrowRight: 1 } as const)[e.key as 'ArrowLeft'];
      if (!by) return;
      e.preventDefault();
      e.stopPropagation();
      void s.step(by);
    };
    window.addEventListener('keydown', key);
    window.addEventListener('keydown', walk, true);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('keydown', walk, true);
    };
  }, [s, over, next]);

  useEffect(() => {
    const touch = () => {
      menu.value = false;
      // Whoever has seen enough of a wrong move takes it back with a touch.
      if (s.state.value === 'spoil') s.hurry();
    };
    stage.canvas.addEventListener('pointerdown', touch);
    return () => stage.canvas.removeEventListener('pointerdown', touch);
  }, [s]);

  return (
    <>
      <Hud
        top={
          <>
            <TitleTag
              title={day === null ? ruleName(p.rule) : late ? L('{date}的残局', 'Puzzle of {date}', { date: dateOf(day) }) : L('今天的残局', 'Today’s puzzle')}
              sub={day === null ? tr(EFFORT[p.level]) : late ? ruleName(p.rule) : `${dateOf(day)} · ${ruleName(p.rule)}`}
              onBack={back}
            />
            <Plaque class="corner" data-inset="upper">
              <IconCell icon="more" label={L('更多', 'More')} aria-expanded={menu.value} onClick={() => (menu.value = !menu.value)} />
            </Plaque>
            {menu.value && <More s={s} />}
          </>
        }
      >
        <Cord found={s.found.value} goal={s.goal} done={state === 'solved'} />
        {state === 'solved' ? <Solved s={s} day={day} late={late} next={next} onward={onward} /> : <Working s={s} next={next} onward={onward} />}
      </Hud>
      <BoardGrid table={table} />
      <Announcer table={table} />
      <div class="sr" aria-live="polite">
        {s.hinting && table.extra.value.map((m) => pointName(m.p, table.rule)).join(joint('、', ', '))}
      </div>
    </>
  );
}

/** The way to the answer: a cord that is dyed as far as the solver has come, with a knot for every right move. */
function Cord({ found, goal, done }: { found: number; goal: number; done: boolean }) {
  return (
    <div class="cord" data-done={done || undefined} role="img" aria-label={L('走对了 {n} 步，共 {all} 步', '{n} of {all, plural, one {# move} other {# moves}} found', { n: found, all: goal })} style={{ '--k': found / goal }}>
      {Array.from({ length: goal }, (_, i) => (
        <i key={i} data-tied={i < found || undefined} style={fromStart(`${((i + 1) / goal) * 100}%`)} />
      ))}
    </div>
  );
}

/** Walks through the line, once there is nothing left to find. */
function Steps({ s }: { s: Solve }) {
  return (
    <InTime>
      <Act icon="prev" name={L('退一步', 'Back')} disabled={!table.at.value} onClick={() => void s.step(-1)} />
      <Act icon="next" name={L('走一步', 'On')} disabled={table.at.value === s.puzzle.line.length && !s.stray.value} onClick={() => void s.step(1)} />
    </InTime>
  );
}

function Working({ s, next, onward }: { s: Solve; next: Puzzle | null; onward: () => void }) {
  const p = s.puzzle;
  const more = table.at.value < p.line.length || !next;
  return (
    <PromptBar {...promptOf(s)} class="solving" above={<img src={portrait(settings.value.pieces, p.side)} alt="" />}>
      {s.state.value === 'shown' ? (
        <>
          <Steps s={s} />
          <Cell class="wide" onClick={() => (more ? s.again() : onward())}>
            {more ? L('自己来', 'Let me try') : L('接着做', 'Next')}
          </Cell>
        </>
      ) : (
        <>
          <Act icon="hint" name={L('指点', 'Hint')} letter="H" disabled={!s.canHint} onClick={() => s.hint()} />
          <Act icon="answer" name={L('看解法', 'Solution')} onClick={() => s.show()} />
        </>
      )}
    </PromptBar>
  );
}

function Solved({ s, day, late, next, onward }: { s: Solve; day: number | null; late: boolean; next: Puzzle | null; onward: () => void }) {
  const p = s.puzzle;
  const run = day === null || late ? 0 : runOn(day);
  return (
    <Plaque class="bar solving" data-done>
      <img src={portrait(settings.value.pieces, p.side)} alt="" />
      <div class="prompt" role="status">
        <div class="praise">
          <Big text={praise(s)} />
          {run > 1 && <Fresh n={run} />}
        </div>
        <span>{after(s)}</span>
      </div>
      <div class="acts">
        <Seal onClick={onward}>{next ? L('接着做', 'Next') : L('都做完了', 'All done')}</Seal>
        <Steps s={s} />
        {day !== null && <Act icon="share" name={L('拷给朋友', 'Copy')} onClick={() => void copy(report(day, solved.value[p.id], run, puzzleLink(p)))} />}
      </div>
    </Plaque>
  );
}

function More({ s }: { s: Solve }) {
  const { puzzle: p } = s;
  const link = puzzleLink(p);
  const run = (f: () => void) => () => {
    menu.value = false;
    f();
  };
  return (
    <Pop onAway={() => (menu.value = false)}>
      <p>
        <b>{ruleName(p.rule)}</b>
        <small>{size(ruleOf(p))}</small>
      </p>
      <Cell onClick={() => go('rules', p.rule)}>{L('看规矩', 'Rules of this game')}</Cell>
      <Cell onClick={() => go('settings')}>{L('设置', 'Settings')}</Cell>
      <Cell onClick={run(() => s.again())}>{L('从头再来', 'Start over')}</Cell>
      {link && <Cell onClick={run(() => void copy(link))}>{L('拷这道题的链接', 'Copy a link to this one')}</Cell>}
      <Cell onClick={() => up('puzzles')}>{L('回集子', 'All puzzles')}</Cell>
    </Pop>
  );
}
