// Positions that people lay out by hand: the board on the ground to lay them on, and the page where one that is
// complete can be played, weighed and passed on.
import { effect, signal, untracked } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { audio } from '../audio';
import type { Flaw, Side } from '../engine/engine';
import { presetById } from '../engine/rules';
import { appraise, begin, buries, change, clear, current, draftOf, hands, Laying, lifts, lying, play, spare, unplayed, type Tool } from '../game/laying';
import { suggestion } from '../game/match';
import { isUnplayed, NotationError, pack, unpack, type Game } from '../game/notation';
import { choice, settings, type Draft, type Setup } from '../game/store';
import { ai, desk, lay, stage, startMatch, still, table } from '../game/world';
import { joint, L, tr, type Text } from '../i18n';
import { canShare } from '../wechat';
import { useView } from './app';
import { MiniBoard } from './board';
import { copy } from './copy';
import { BoardGrid } from './grid';
import { Big, Heading, Hud, TitleTag, useNod } from './hud';
import { useWayOut } from './keys';
import { Act, Cell, IconCell, Pick, Plaque, Pop, Seal, Steps, together } from './kit';
import './laying.css';
import { FLAT, useMedia } from './media';
import { RuleList } from './own';
import { PlayOn } from './playon';
import { portrait } from './portrait';
import { copyText, gameLink, layOut, Notice, send, useGameCard } from './review';
import { back, go, on, route, up } from './route';
import { consult } from './rules';
import { Taken, useBoard } from './solving';
import { toast } from './toast';
import { advice, num, pointName, ruleName, seatName, sideOf, size, standing, whose, type Prompt } from './words';

const SIDES: Side[] = [0, 1];

/** What is being laid out, or a position that is complete and stands in the address. */
export function LayingPage({ id }: { id?: string }) {
  const ours = useBoard('position');
  if (ours === false)
    return (
      <Hud top={<TitleTag title={L('摆残局', 'Set up a position')} onBack={back} />}>
        <Plaque class="bar ending taken">
          <Taken small={L('下完这盘，再来慢慢摆', 'There is a game on the board. This can wait')} />
        </Plaque>
      </Hud>
    );
  return ours && (id ? <Laid key={id} id={id} /> : <Lay />);
}

interface Framed {
  title: string;
  sub: string;
  more: ComponentChildren;
  pop: ComponentChildren;
  class: string;
  children: ComponentChildren;
}
/** The title and what goes with it at the top, the plaque at the bottom. On a phone lying on its side all of it is one plaque beside the board. */
function Frame(p: Framed) {
  const flat = useMedia(FLAT);
  return flat ? <Beside key="flat" {...p} /> : <Around key="" {...p} />;
}
function Around({ title, sub, more, pop, class: c, children }: Framed) {
  useView('game');
  return (
    <Hud
      top={
        <>
          <TitleTag title={title} sub={sub} onBack={back} />
          <Plaque class="corner" data-inset="upper">{more}</Plaque>
          {pop}
        </>
      }
    >
      <Plaque class={`bar ${c}`}>{children}</Plaque>
    </Hud>
  );
}
function Beside({ title, sub, more, pop, class: c, children }: Framed) {
  useView('game');
  useWayOut(back);
  return (
    <Plaque class={`beside ${c}`} data-flat data-inset="right">
      <header>
        <IconCell icon="back" label={L('返回', 'Back')} onClick={back} />
        <Heading title={title} sub={sub} />
        {more}
      </header>
      {children}
      {pop}
    </Plaque>
  );
}

/** Where the words ask for another tap, `mean` is what pressing them does. */
const Words = ({ big, small, warn, waits, mean }: Prompt & { mean?: () => void }) => (
  <div class="prompt" data-warn={warn || undefined} data-waits={waits || undefined} role="status">
    <Big key={big} text={big} />
    <span>{small}</span>
    {waits && <button type="button" class="meant" aria-label={big} onClick={mean} />}
  </div>
);
const Piece = ({ side }: { side: Side }) => <img src={portrait(settings.value.pieces, side)} alt="" />;

// ---- laying out ----

/** the list of rule sets */
const listing = signal(false);
const isHere = () => on('position') && !route.value.id;

function Lay() {
  const [l] = useState(() => new Laying(stage));
  const d = current.value;
  /** what was wrong with a position that somebody wanted to go on from */
  const [found, setFound] = useState<{ d: Draft; flaw: Flaw } | null>(null);
  useEffect(() => {
    stage.input = l;
    let gone = false;
    return effect(() => {
      if (gone) return;
      if (!isHere()) {
        gone = true;
        l.letGo();
        // Whoever has the board next has it from here on.
        stage.input = table;
        listing.value = false;
        return;
      }
      const { rule } = current.value;
      untracked(() => {
        if (l.stands) return;
        lay(rule, 1.1);
        l.draw(still() ? 0 : 0.6);
      });
    });
  }, []);

  const cells = lying(d);
  const count = (s: Side) => cells.filter((c) => c === s + 1).length;
  const undone = (undo: (() => void) | null, text: string) => undo && toast(text, { label: L('摆回去', 'Put them back'), run: undo });
  const finish = () => {
    // What hangs over the board is seen there, and so it belongs to the position.
    l.mean();
    const d = current.value;
    const flaw = begin(desk, d);
    if (!flaw) return go('position', pack(desk, unplayed(d, desk.save())));
    audio.play('refuse');
    setFound({ d, flaw });
  };
  const tools: { value: Tool; label: ComponentChildren; name?: string }[] = [
    ...SIDES.map((s) => ({
      value: s,
      label: (
        <>
          <Piece side={s} />
          <b>{count(s)}</b>
        </>
      ),
      name: L('{pieces}，盘上 {n} 子', '{Pieces}, {n} on the board', { pieces: sideOf(s), n: count(s) }),
    })),
    ...(buries(d) ? [{ value: 'dead' as const, label: L('死子', 'Dead') }] : []),
    { value: 'away', label: L('拿掉', 'Take off') },
  ];
  // Beside a long word there is no room for a picture of the board.
  const rules = L('规矩', 'Rules');
  const clearing = L('清空', 'Clear');
  const words = [...tools.map((t) => t.label), clearing].filter((w) => typeof w === 'string');
  const asked = L('该谁了', 'To play');
  const held = L('手里', 'In hand');
  const off = spare(d);
  return (
    <>
      <Frame
        class={lifts(d) ? 'laying lifting' : 'laying'}
        title={L('摆残局', 'Set up a position')}
        sub={`${ruleName(d.ruleId)} · ${size(d.rule)}`}
        more={
          <Cell class="which" aria-expanded={listing.value} onClick={() => (listing.value = !listing.value)}>
            {rules.length < 8 && <MiniBoard rule={d.rule} size={30} />}
            {rules}
          </Cell>
        }
        pop={
          listing.value && (
            <Pop class="form sets" onAway={() => (listing.value = false)}>
              <RuleList
                now={d.ruleId ?? 'own'}
                onPick={(id) => {
                  listing.value = false;
                  const set = presetById(id);
                  undone(play(set ? id : null, set?.engine ?? choice.value.own), L('棋盘不一样大，子先收了', 'The board is a different size, so the stones came off'));
                }}
              />
            </Pop>
          )
        }
      >
        <Words {...say(l, d, found?.d === d ? found.flaw : null)} mean={() => l.mean()} />
        <Seal onClick={finish}>{L('摆好了', 'Done')}</Seal>
        <div class="kinds" data-hundreds={Math.max(...d.rule.hand) > 99 || undefined} style={{ '--long': words.join('').length }}>
          <Pick label={L('往盘上放啥', 'What a tap does')} value={l.tool.value} options={tools} onPick={(t) => l.pick(t)} />
          <Cell disabled={!cells.some(Boolean)} onClick={() => undone(clear(), L('盘上清空了', 'The board is empty now'))}>
            {clearing}
          </Cell>
        </div>
        <div class="turns">
          <span aria-hidden="true" style={{ '--long': together(asked) }}>
            {asked}
          </span>
          <Pick label={asked} class="who" value={d.side} onPick={(s) => l.turn(s)} options={SIDES.map((s) => ({ value: s, label: <Piece side={s} />, name: tr(sideOf(s)) }))} />
          <Pick
            class="phase"
            label={L('子丢完了没有', 'Whether placing is over')}
            value={+d.placing}
            onPick={(v) => change({ placing: !!v })}
            options={[
              { value: 0, label: L('子丢完了', 'All placed') },
              { value: 1, label: L('还没丢完', 'Still placing') },
            ]}
          />
        </div>
        {lifts(d) && (
          <div class="holding">
            <span style={{ '--long': together(held) }}>{held}</span>
            {SIDES.map((s) => {
              const n = hands(d)[s];
              return (
                <span key={s} role="group" aria-label={L('{pieces}手里还有', '{Pieces} in hand', { pieces: sideOf(s) })}>
                  <Piece side={s} />
                  <Steps can={(by) => n + by >= 0 && n + by <= off[s]} onStep={(by) => l.hold(s, hands(current.value)[s] + by)}>
                    {n}
                  </Steps>
                </span>
              );
            })}
          </div>
        )}
      </Frame>
      <BoardGrid table={l} />
      <Heard l={l} />
    </>
  );
}

/** What the next press does, or why the last one did nothing. */
function say(l: Laying, d: Draft, flaw: Flaw | null): Prompt {
  const warn = (big: string, small: string) => ({ big, small, warn: true });
  const out = l.out.value;
  if (out !== null) return warn(L('{who}用完了', 'No {who} left', { who: sideOf(out) }), L('照这套规矩，一家 {n} 子', 'These rules give this side {n}', { n: d.rule.hand[out] }));
  const other = L('想换一个，就点别的', 'Or tap another one');
  switch (l.wish.value) {
    case 'put':
      return { big: L('再点一下，就丢下了', 'Tap once more to place it'), small: L('想换地方，就点别处', 'Or tap where you would rather have it'), waits: true };
    case 'away':
      return { big: L('再点一下，就拿掉了', 'Tap once more to take it off'), small: other, waits: true };
    case 'bury':
    case 'wake':
      return { big: L('再点一下，就改过来了', 'Tap once more to change it'), small: other, waits: true };
  }
  if (flaw) {
    const who = sideOf(flaw.side);
    const n = num(d.rule.loseBelow);
    switch (flaw.why) {
      case 'bare':
        return warn(L('盘上还空着哩', 'The board is empty'), L('先摆几个子', 'Put some stones on it first'));
      case 'many':
        return warn(L('{who}太多了', 'Too many {who}', { who }), L('照这套规矩，一家 {n} 子', 'These rules give this side {n}', { n: d.rule.hand[flaw.side] }));
      case 'few':
        return warn(
          L('{who}太少了', 'Too few {who}', { who }),
          d.placing ? L('剩下不到{n}子，这盘就输了', 'With fewer than {n} the game is lost', { n }) : L('不到{n}子就输了。要是还在丢子，点“还没丢完”', 'Fewer than {n} is a loss. Still placing? Say so below', { n }),
        );
      case 'stuck':
        return warn(L('{who}没路走', '{Who} cannot move', { who }), L('照这套规矩，这就输了。留个空，或者叫对家先走', 'By these rules that loses. Leave a gap, or let the other side begin'));
    }
  }
  const { value: tool } = l.tool;
  if (tool === 'away') return { big: L('点哪个，拿掉哪个', 'Tap a stone to take it off'), small: L('拿掉了还能再摆', 'You can always put it back') };
  if (tool === 'dead') return { big: L('点哪个，哪个是死子', 'Tap the stones that are dead'), small: L('丢子时叫人掐了、还没拿走的', 'Taken during placing, and still lying there') };
  return { big: L('点哪搭，子落哪搭', 'Tap to put one down'), small: L('再点一下就拿掉', 'Tap it again to take it off') };
}

/** Says what lies on the point where something has just changed. */
function Heard({ l }: { l: Laying }) {
  const p = l.last.value;
  const c = p === null ? 0 : lying(current.value)[p];
  const what = !c ? L('空了', 'empty') : c > 2 ? L('死子', 'a dead stone') : tr(sideOf((c - 1) as Side));
  return (
    <div class="sr" aria-live="polite">
      {p !== null && `${pointName(p, l.rule)} ${what}`}
    </div>
  );
}

// ---- a position that is complete ----

const menu = signal(false);
/** who plays, while that is being asked */
const asking = signal(false);

/** The position in the address, or what is wrong with it. */
function find(id: string): Game | Text {
  try {
    return unpack(desk, id);
  } catch (e) {
    return (e as NotationError).text;
  }
}

function Laid({ id }: { id: string }) {
  const g = useMemo(() => find(id), [id]);
  const whole = 'setup' in g;
  useEffect(() => {
    // A game with moves in it, or one without anything
    if (whole && !isUnplayed(g)) g.actions.length ? go('review', id, true) : go('position', undefined, true);
  }, []);
  if (!whole) return <Notice big={L('寻不见这个残局', 'No position here')} small={tr(g)} label={L('自己摆一个', 'Set up your own')} run={() => up('position')} />;
  return isUnplayed(g) ? <Position id={id} g={g} /> : null;
}

function Position({ id, g }: { id: string; g: Game }) {
  const { rule, ruleId, seats } = g.setup;
  useGameCard('position', id, g);
  const [laid, setLaid] = useState(false);
  const [told, setTold] = useState<Awaited<ReturnType<typeof appraise>> | null>(null);
  const [busy, setBusy] = useState(false);
  const question = useRef<AbortController | null>(null);
  useEffect(() => {
    lay(rule, 1.1);
    table.open(rule, { start: g.start, lost: true, seconds: still() ? 0 : 0.6 });
    setLaid(true);
    let gone = false;
    return effect(() => {
      if (gone || on('position', id)) return;
      gone = true;
      question.current?.abort();
      menu.value = asking.value = false;
    });
  }, []);

  const v = table.view.value;
  const acts = useNod();
  const ask = async () => {
    if (busy) return;
    question.current = new AbortController();
    setBusy(true);
    try {
      const t = await appraise(desk, ai, g, { ms: 1400, signal: question.current.signal });
      setTold(t);
      table.extra.value = suggestion(t.action);
      table.refresh();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') throw e;
    }
    setBusy(false);
  };
  const latest = useRef(ask);
  latest.current = ask;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.key.toLowerCase() !== 'h') return;
      e.preventDefault();
      void latest.current();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const start = (seats: Setup['seats']) => {
    const setup: Setup = { ruleId, rule, seats, clock: null };
    startMatch(setup, { setup, start: g.start, actions: [], left: [0, 0], hints: 0, undos: 0 });
    go('game');
  };
  const edit = () => {
    // One's own is still there as it was. What a friend has sent takes its place.
    if (begin(desk, current.value) || pack(desk, unplayed(current.value, desk.save())) !== id) layOut(draftOf(g.setup, Uint8Array.from(g.start!), table.board));
    up('position');
  };
  const pass = () => {
    const link = gameLink(g);
    return void (canShare() ? send(g) : link ? copy(link) : copyText(g));
  };
  const [a, b] = v.stones;
  const left = v.hand[0] + v.hand[1];
  const tip = told && advice({ action: told.action, why: table.why(told.action) }, rule);
  const Way = asking.value ? Cell : Seal;
  if (!laid) return null;
  return (
    <>
      <Frame
        class="solving laid"
        title={L('残局', 'Position')}
        sub={`${ruleName(ruleId)} · ${size(rule)}`}
        more={<IconCell icon="more" label={L('更多', 'More')} aria-expanded={menu.value} onClick={() => ((menu.value = !menu.value), (asking.value = false))} />}
        pop={menu.value && <More g={g} />}
      >
        <Piece side={v.side} />
        <Words
          {...(told
            ? { big: standing(seats, told.first), small: [tip!.big, tip!.small].filter(Boolean).join(joint('，', '. ')) }
            : { big: whose(v), small: [L('盘上 {a} 子对 {b} 子', '{a} against {b} on the board', { a, b }), left > 0 && L('手里还有 {n} 子', '{n} still in hand', { n: left })].filter(Boolean).join(joint('，', ', ')) })}
        />
        <div class="acts" ref={acts}>
          <Way class="onward" aria-expanded={asking.value} onClick={() => ((asking.value = !asking.value), (menu.value = false))}>
            {L('下这盘', 'Play it')}
          </Way>
          <Act icon="hint" name={L('问机器', 'Ask')} says={L('问问机器', 'Ask the computer')} letter="H" data-busy={busy || undefined} onClick={() => void ask()} />
          <Act icon="edit" name={L('改一改', 'Change')} onClick={edit} />
          <Act icon="share" name={L('发给朋友', 'Send')} says={L('发给朋友', 'Send to a friend')} onClick={pass} />
        </div>
        {asking.value && <PlayOn title={L('谁来下？', 'Who plays?')} names={[seatName(seats, 0), seatName(seats, 1)]} me={v.side} level={choice.value.level} onStart={start} onAway={() => (asking.value = false)} />}
      </Frame>
      <BoardGrid table={table} />
    </>
  );
}

function More({ g }: { g: Game }) {
  const link = gameLink(g);
  const run = (f: () => void) => () => {
    menu.value = false;
    f();
  };
  return (
    <Pop onAway={() => (menu.value = false)}>
      <Cell onClick={() => consult(g.setup)}>{L('看规矩', 'Rules of this game')}</Cell>
      <Cell onClick={() => go('settings')}>{L('设置', 'Settings')}</Cell>
      {link && <Cell onClick={run(() => void copy(link))}>{L('拷个链接', 'Copy a link')}</Cell>}
      <Cell onClick={run(() => void copyText(g))}>{L('拷成文字', 'Copy as text')}</Cell>
    </Pop>
  );
}
