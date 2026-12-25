import { effect } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { audio } from '../audio';
import { isPlan, LESSONS, REMARKS } from '../content/lessons';
import { LAST_ACTION, Phase } from '../engine/engine';
import { presetById } from '../engine/rules';
import { version } from '../../package.json';
import { type Card, Coach, Lesson, type Line, type Place, type Plan, readBoard, readMoves, readPoints } from '../game/lesson';
import { Match } from '../game/match';
import { choice, kept, learned, settings, type Setup } from '../game/store';
import { ai, desk, lay, stage, table } from '../game/world';
import { apart, joint, L, tr } from '../i18n';
import { list, orNull, record, string, whole } from '../readers';
import { useView } from './app';
import { MiniBoard } from './board';
import { Announcer, BoardGrid } from './grid';
import { Big, Hud, PromptBar, TitleTag, useNod } from './hud';
import { Icon } from './icons';
import { Act, Cell, fromStart, Group, Panel, Plaque, Seal, together } from './kit';
import './learn.css';
import { awaited, Invitation } from './newcomer';
import { portrait } from './portrait';
import { back, go, later, on } from './route';
import { useBoard } from './solving';
import { endingText, promptFor, refusal, ruleName, type Prompt } from './words';

/** The lesson opened last, and the moves of a first game that was left half-way. */
const begun = kept('lesson', '', string);
const moves = list(whole(0, LAST_ACTION), 0, Infinity);
const played = kept<number[]>('first-game', [], moves);
/** How far one had come in a lesson that was left half-way. In another version it may ask for other things. */
const halfway = kept<(Place & { id: string; app: string }) | null>(
  'halfway',
  null,
  orNull(
    record<Place & { id: string; app: string }>({
      id: string,
      app: string,
      at: whole(1, 99),
      before: list(record<Place['before'][number]>({ start: orNull(list(whole(0, 255), 0, 999)), actions: moves, lost: orNull(list<number, [number, number]>(whole(0, 99), 2)) }), 0, 99),
    }),
  ),
);

const ruleOf = (c: Card) => presetById(c.rule)!.engine;
const passed = (id: string) => (learned.value = { ...learned.value, [id]: true });

/** Where to go on: the lesson that was left half-way, or the first that is still to come. */
function nextUp(): Card | undefined {
  const open = LESSONS.filter((l) => !learned.value[l.id]);
  return open.find((l) => l.id === begun.value) ?? open[0];
}

export function LearnPage({ id }: { id?: string }) {
  const card = LESSONS.find((l) => l.id === id);
  if (!card) return <Contents />;
  return isPlan(card) ? <Play key={id} plan={card} /> : <FirstGame key={id} card={card} />;
}

// ---- the list ----

/** The board of a lesson in small, with the thread around what has been made and the way of a stone. */
function Picture({ card }: { card: Card }) {
  const rule = ruleOf(card);
  const at = (p: number) => [p % rule.cols, Math.floor(p / rule.cols)];
  const cells = [...card.picture.replaceAll('/', '')].map((c) => '.ab'.indexOf(c));
  const [way] = readMoves(card.way ?? '', rule);
  const [from, to] = way === undefined ? [] : readPoints(card.way!.replace('-', ' '), rule).map(at);
  return (
    <span class="picture">
      <MiniBoard rule={rule} cells={cells} size={88} />
      <svg viewBox={`-0.55 -0.55 ${rule.cols + 0.1} ${rule.rows + 0.1}`} aria-hidden="true">
        {card.ties.map((t) => {
          const points = readPoints(t, rule).map(at);
          const [x, y] = [0, 1].map((k) => Math.min(...points.map((q) => q[k])));
          const [w, h] = [0, 1].map((k) => Math.max(...points.map((q) => q[k])) - [x, y][k]);
          return <rect key={t} x={x - 0.49} y={y - 0.49} width={w + 0.98} height={h + 0.98} rx="0.46" />;
        })}
        {to && <path d={`M${from} L${to}M${to[0] - 0.28} ${to[1] + Math.sign(from[1] - to[1]) * 0.36}L${to}L${to[0] + 0.28} ${to[1] + Math.sign(from[1] - to[1]) * 0.36}`} />}
      </svg>
    </span>
  );
}

/** The same with real stones and real thread. */
function display(card: Card) {
  const rule = ruleOf(card);
  stage.loud = 0;
  lay(rule, 1.1);
  table.open(rule, { ...readBoard(card.picture, rule, Phase.Place), seconds: 0.7 });
}
function tie(card: Card) {
  const shapes = card.ties.map((t) => readPoints(t, ruleOf(card)));
  void stage.play(shapes.map((cells) => ({ t: 'form', cells, by: cells[0], big: false })));
}

function Contents() {
  useView('game');
  const ours = useBoard('learn');
  const next = nextUp();
  const [shown, show] = useState<Card>(next ?? LESSONS[0]);
  useEffect(() => {
    if (!ours) return;
    const stops = [later('learn', () => display(shown), 160), later('learn', () => tie(shown), 1100)];
    return () => stops.forEach((stop) => stop());
  }, [ours, shown]);
  return (
    <Panel
      title={L('学棋', 'Learn')}
      onClose={back}
      data-inset="right"
      class={awaited() ? 'learn fork' : 'learn'}
      foot={
        ours === false ? (
          <Taken />
        ) : next ? (
          <>
            <Seal onClick={() => go('learn', next.id)}>{next === LESSONS[0] ? L('从头学起', 'Begin') : L('接着学', 'Go on')}</Seal>
            <Invitation />
          </>
        ) : (
          <Onward ruleId={choice.value.ruleId} />
        )
      }
    >
      {['wufang', 'qifang'].map((rule) => (
        <Group key={rule} title={ruleName(rule)}>
          <div class="lessons" style={{ '--title': together(LESSONS.map((l) => tr(l.title))), '--below': together(LESSONS.map((l) => tr(l.about))) }}>
            {LESSONS.filter((l) => l.rule === rule).map((l) => (
              <Cell key={l.id} aria-current={l === next ? 'step' : undefined} onClick={() => go('learn', l.id)} onPointerEnter={() => show(l)} onFocus={() => show(l)}>
                <Picture card={l} />
                <b>
                  {learned.value[l.id] && (
                    <span class="done" role="img" aria-label={L('学过了', 'Done')}>
                      <Icon name="check" size={17} />
                    </span>
                  )}
                  {tr(l.title)}
                </b>
                <small>{tr(l.about)}</small>
              </Cell>
            ))}
          </div>
        </Group>
      ))}
    </Panel>
  );
}

/** What there is to say while a game with somebody far away is on the board. */
function Taken() {
  return (
    <>
      <div class="prompt">
        <Big text={L('盘上正跟朋友下着哩', 'Your friend is waiting')} />
        <span>{L('下完这盘，再来学', 'There is a game on the board. The lessons can wait')}</span>
      </div>
      <Seal onClick={() => go('game')}>{L('回去接着下', 'Back to the game')}</Seal>
    </>
  );
}

/** Hands over to a game of one's own, against the child to begin with. */
function setUp(ruleId: string) {
  choice.value = { ...choice.value, ruleId, opponent: 'ai', level: 1, first: 'me' };
  go('setup');
}
/** After the lessons: to the friend who waits for an answer, or to a game of one's own. */
const Onward = ({ ruleId }: { ruleId: string }) =>
  awaited() ? <Seal onClick={() => go('online')}>{L('看请帖', 'Invitation')}</Seal> : <Seal onClick={() => setUp(ruleId)}>{L('自己开局', 'Set up a game')}</Seal>;

// ---- at the board ----

/**
 * Calls `begin` when the board is free, and what it returns the moment another page is called
 * for: this one stays on screen a little longer, but the table is no longer its own.
 */
function useTable(id: string, begin: () => () => void, round = 0) {
  const ours = useBoard('learn');
  useEffect(() => {
    if (!ours || !on('learn', id)) return;
    begun.value = id;
    table.help.value = table.aim.value = true;
    const end = begin();
    let gone = false;
    const leave = () => {
      if (gone) return;
      gone = true;
      end();
      table.hands.value = 'none';
      table.help.value = settings.value.help;
      table.aim.value = settings.value.aim;
    };
    const watch = effect(() => {
      if (!on('learn', id)) leave();
    });
    return () => {
      watch();
      leave();
    };
  }, [ours, round]);
  return ours;
}

/** The letters do the same here as in a game. */
function useKeys(keys: Record<string, (() => void) | false>) {
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const act = !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat && keys[e.key.toLowerCase()];
      if (!act) return;
      e.preventDefault();
      act();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });
}

const spoken = ({ big, small }: Line): Prompt => ({ big: tr(big), small: tr(small) });

function Frame({ card, children }: { card: Card; children: ComponentChildren }) {
  useView('game');
  const set = LESSONS.filter((l) => l.rule === card.rule);
  return (
    <>
      <Hud top={<TitleTag title={tr(card.title)} sub={`${ruleName(card.rule)} · ${apart(`${set.indexOf(card) + 1} / ${set.length}`)}`} onBack={back} />}>{children}</Hud>
      <BoardGrid table={table} />
      <Announcer table={table} />
    </>
  );
}

/** Which stones are yours. */
const Mine = () => <img src={portrait(settings.value.pieces, 0)} alt="" />;

/** The board is taken: there is only this to say. */
const Elsewhere = () => (
  <div class="hud-bottom">
    <Plaque class="bar ending">
      <Taken />
    </Plaque>
  </div>
);

/** What he leaves you with, and the way on. */
function End({ line: { big, small }, children }: { line: Prompt; children: ComponentChildren }) {
  const next = useNod();
  return (
    <Plaque class="bar ending">
      <div class="prompt" role="status">
        <Big key={big} text={big} />
        <span>{small}</span>
      </div>
      <div class="next" ref={next}>
        {children}
      </div>
    </Plaque>
  );
}

function Play({ plan }: { plan: Plan }) {
  const [lesson, set] = useState<Lesson | null>(null);
  const ours = useTable(plan.id, () => {
    const l = new Lesson(table, plan, desk);
    lay(l.rule, 1.1);
    const at = halfway.peek();
    if (at?.id === plan.id && at.app === version && at.at < plan.tasks.length) void l.resume(at);
    else void l.go();
    const keep = effect(() => {
      const there = l.at.value > 0 && !l.done.value;
      if (there) halfway.value = { id: plan.id, app: version, ...l.place };
      else if (halfway.peek()?.id === plan.id) halfway.value = null;
    });
    set(l);
    return () => {
      keep();
      l.stop();
    };
  });
  return ours === false ? <Elsewhere /> : lesson && <Sitting lesson={lesson} />;
}

/** What he says: about what you have just tried, if there is anything to say about it. */
function words(l: Lesson): Prompt {
  const note = table.note.value;
  const why = note?.t === 'refused' ? note.why : note?.t === 'missed' ? note.t : null;
  const own = why && l.task?.why?.[why];
  if (own) return { ...spoken(own), warn: true };
  if (note?.t === 'refused' && l.task) {
    const no = refusal(note.why, table);
    return { ...no, small: no.small || tr(l.task.big) };
  }
  return spoken(l.word.value ?? l.said.value);
}

function Sitting({ lesson: l }: { lesson: Lesson }) {
  const { plan } = l;
  const { length } = plan.tasks;
  const [at, done, asking, on] = [l.at.value, l.done.value, l.asking.value, l.onward.value];
  const next = LESSONS[LESSONS.indexOf(plan) + 1];
  const onward = () => (next ? go('learn', next.id, true) : setUp(plan.rule));
  const undo = at > 0 && (() => l.back());
  useKeys({ h: () => l.show(), u: undo, z: undo, n: done ? onward : on ?? false });
  useEffect(() => {
    if (done) passed(plan.id);
  }, [done]);
  return (
    <Frame card={plan}>
      {/* The same cord as in the puzzles; its look is in puzzles.css. */}
      <div class="cord" role="img" aria-label={L('走到第 {n} 步，共 {all} 步', 'Step {n} of {all}', { n: Math.min(at + 1, length), all: length })} style={{ '--k': at / length }}>
        {plan.tasks.map((_, i) => (
          <i key={i} data-tied={i < at || undefined} style={fromStart(`${((i + 1) / length) * 100}%`)} />
        ))}
      </div>
      {done ? (
        <End line={spoken(plan.done)}>
          <Seal onClick={onward}>{!next ? L('开局下七方', 'Play on seven lines') : isPlan(next) ? L('往下学', 'Next lesson') : L('跟碎娃下', 'Play the Kid')}</Seal>
          <Cell onClick={() => void l.go()}>{L('再来', 'Again')}</Cell>
          <Invitation />
        </End>
      ) : (
        <PromptBar {...words(l)} above={<Mine />} nods={!!on}>
          {on ? (
            <Seal onClick={on}>{L('接着看', 'Go on')}</Seal>
          ) : (
            <>
              <Act icon="undo" name={L('退一步', 'Back')} says={L('退一步', 'One step back')} letter="U" disabled={!at} onClick={() => l.back()} />
              <Act icon="hint" name={L('指给我看', 'Show me')} letter="H" disabled={!asking} onClick={() => l.show()} />
            </>
          )}
        </PromptBar>
      )}
    </Frame>
  );
}

// ---- the first game ----

const KID: Setup = { ruleId: 'wufang', rule: presetById('wufang')!.engine, seats: [{ kind: 'human' }, { kind: 'ai', level: 1 }], clock: null };

function FirstGame({ card }: { card: Card }) {
  const [coach, set] = useState<Coach | null>(null);
  const [round, setRound] = useState(0);
  const ours = useTable(
    card.id,
    () => {
      const m = new Match(table, KID, ai, { setup: KID, actions: played.value, left: [0, 0], hints: 0, undos: 0 }, true);
      lay(KID.rule, 1.1);
      m.begin();
      const c = new Coach(m, desk);
      const keep = effect(() => void (played.value = m.result.value ? [] : table.actions));
      set(c);
      return () => {
        keep();
        c.stop();
        m.close();
      };
    },
    round,
  );
  return ours === false ? <Elsewhere /> : coach && <Beside card={card} coach={coach} again={() => setRound(round + 1)} />;
}

function Beside({ card, coach: c, again }: { card: Card; coach: Coach; again: () => void }) {
  const { match: m } = c;
  const [r, said] = [m.result.value, c.said.value];
  const stopped = c.asking.value;
  const shown = useRef<Prompt | null>(null);
  useKeys({ h: () => !stopped && void m.hint(), u: () => (stopped ? c.undo() : m.canUndo && m.undo()), z: () => (stopped ? c.undo() : m.canUndo && m.undo()) });
  useEffect(() => {
    if (!r) return;
    passed(card.id);
    stage.hop(Array.from(table.board.cells).flatMap((x, p) => (x === r.winner + 1 ? [p] : [])));
    audio.play((['win', 'lose', 'draw'] as const)[r.winner]);
  }, [r]);
  if (r) {
    const last = spoken(REMARKS[(['won', 'lost', 'drawn'] as const)[r.winner]]);
    return (
      <Frame card={card}>
        <End line={{ ...last, small: endingText(r, KID) + joint('。', '. ') + last.small }}>
          {r.winner === 1 && !awaited() ? (
            <>
              <Seal onClick={again}>{L('再来', 'Again')}</Seal>
              <Cell onClick={() => setUp(card.rule)}>{L('自己开局', 'Set up a game')}</Cell>
            </>
          ) : (
            <>
              <Onward ruleId={card.rule} />
              <Cell onClick={again}>{L('再来', 'Again')}</Cell>
            </>
          )}
          <Cell onClick={() => go('learn', LESSONS[LESSONS.indexOf(card) + 1].id, true)}>{L('学七方', 'Learn 7 × 7')}</Cell>
        </End>
      </Frame>
    );
  }
  const refused = table.note.value && table.note.value.t !== 'missed';
  // What the Kid has done is spoken of when everybody can see it. Until then the last words stand.
  const falling = table.moving.value && table.last.value?.side === 1;
  if (!falling || !shown.current) shown.current = said && !refused ? spoken(REMARKS[said]) : promptFor(m);
  return (
    <Frame card={card}>
      <PromptBar {...shown.current} above={<Mine />} nods={stopped}>
        {stopped ? (
          <>
            <Seal onClick={() => c.undo()}>{L('悔棋', 'Take it back')}</Seal>
            <Cell onClick={() => c.leave()}>{L('就这么下', 'Leave it')}</Cell>
          </>
        ) : (
          <>
            <Act icon="undo" name={L('悔棋', 'Undo')} letter="U" disabled={!m.canUndo} onClick={() => m.undo()} />
            <Act icon="hint" name={L('支招', 'Hint')} letter="H" disabled={table.view.value.side !== 0} data-busy={m.wondering.value || undefined} onClick={() => void m.hint()} />
          </>
        )}
      </PromptBar>
    </Frame>
  );
}
