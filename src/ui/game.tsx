import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import type { Level } from '../engine/ai';
import { Phase, type Side } from '../engine/engine';
import { presetById } from '../engine/rules';
import { comeBack, Friend, friend } from '../game/friend';
import type { Match } from '../game/match';
import { choice, records, saved, settings, type GameRecord, type Setup, type Speed } from '../game/store';
import { match, setSpeed, setupFrom, setVolume, showEnd, startMatch, table } from '../game/world';
import { L, tr } from '../i18n';
import { useView } from './app';
import { Called, FarBar, FarEnding, Said } from './far';
import { Announcer, BoardGrid } from './grid';
import { Big, Hud, PromptBar, Thread } from './hud';
import { useFocus, useWayOut } from './keys';
import { Act, Cell, IconCell, Plaque, Pop, Seal, Sure } from './kit';
import { portrait } from './portrait';
import { back, go, route } from './route';
import { consult } from './rules';
import { toast } from './toast';
import { called, endingText, goOn, LEVELS, outcome, promptFor, ruleName, seatName, seatNote, size, SPEEDS } from './words';

const menu = signal(false);

/** The other device, if this game is played with one. */
const friendIn = (m: Match) => (m.far instanceof Friend ? m.far : null);

/** The website leads here: #/game/<id> begins with that set of rules at once, #/game/new with the one played last. */
function begin(id: string) {
  const c = choice.value;
  choice.value = { ...c, ruleId: presetById(id) ? id : c.ruleId, opponent: c.opponent === 'human' ? 'human' : 'ai' };
  startMatch(setupFrom());
}

export function GamePage({ id }: { id?: string }) {
  const m = match.value;
  const ready = m && !m.idle;
  useEffect(() => {
    if (!ready) {
      // Reloading the page in the middle of a game brings the game back.
      void comeBack().then(() => {
        const now = match.value;
        if (route.value.page !== 'game' || (now && !now.idle)) return;
        if (friend.value?.met.value) friend.value.show();
        else if (saved.value && (!presetById(id ?? '') || saved.value.setup.ruleId === id)) startMatch(saved.value.setup, saved.value);
        else if (id) begin(id);
        else if (!showEnd()) return go('home', undefined, true);
        if (id) go('game', undefined, true);
      });
      return;
    }
    // Between two devices only the line decides whether the game goes on.
    if (!m.far) m.paused.value = false;
    table.frozen = false;
    table.refresh();
    return () => {
      if (!m.far) m.paused.value = true;
      table.frozen = true;
      menu.value = false;
    };
  }, [m]);
  return ready ? <Board m={m} /> : null;
}

function Board({ m }: { m: Match }) {
  useView('game');
  const f = friendIn(m);
  useWayOut(() => (menu.value = true));
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // A key that is held down would take back the whole game.
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 'u' || k === 'z') f ? f.askBack() : (m.canUndo || m.canReturn) && m.undo();
      else if (k === 'h') void m.hint();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [m]);
  const near = m.me;
  const far = (1 - near) as Side;
  return (
    <>
      <Hud
        top={
          <>
            <Tag m={m} side={far} />
            <Plaque class="corner">
              <IconCell icon="more" label={L('更多', 'More')} aria-expanded={menu.value} onClick={() => (menu.value = !menu.value)} />
            </Plaque>
            {menu.value && <More m={m} />}
            {f && <Said f={f} mine={false} />}
          </>
        }
      >
        <Tag m={m} side={near} />
        {f && <Said f={f} mine />}
        {m.result.value ? f ? <FarEnding m={m} f={f} /> : <Ending m={m} /> : f ? <FarBar m={m} f={f} /> : <Bar m={m} />}
      </Hud>
      <BoardGrid table={m.table} />
      <Announcer table={m.table} tip={m.advice?.action} />
    </>
  );
}

const clockText = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Who sits here, with which stones, and how many are left. */
function Tag({ m, side }: { m: Match; side: Side }) {
  const v = m.table.view.value;
  const board = m.table.board;
  const active = v.side === side && !m.result.value;
  const placing = v.phase === Phase.Place;
  const dead = Array.from(board.cells).filter((c) => c === 4 - side).length;
  const taken = board.lost[1 - side] + dead;
  const { clock, seats } = m.setup;
  const left = m.left.value[side];
  const turn = active && clock?.turn ? m.turnLeft.value : null;
  // Some rule sets only tally shapes while placing, and pay them out together.
  const owed = placing ? v.owed[side] : 0;
  const f = side === m.me ? null : friendIn(m);
  return (
    <Plaque class="tag" data-on={active || undefined} data-side={side === m.me ? 'near' : 'far'} data-timed={!!clock || undefined} data-away={(f && !f.here.value) || undefined}>
      <img src={portrait(settings.value.pieces, side)} alt="" />
      <span class="two">
        {f ? <Called f={f} /> : <b>{seatName(seats, side)}</b>}
        <small>
          {owed > 0 ? L(`记下 ${owed} 子`, `${owed} to take later`) : taken > 0 ? L(`掐了 ${taken} 子`, `took ${taken}`) : seatNote(seats, side)}
          {m.thinking.value === side && <i class="dots" />}
        </small>
      </span>
      <span class="count">
        <b key={placing ? 'h' : 's'}>{placing ? v.hand[side] : v.stones[side]}</b>
        <small>{placing ? L('手里', 'in hand') : L('盘上', 'on board')}</small>
      </span>
      {clock && (
        <span class="clock" data-low={left < 30_000 || (turn !== null && turn < 10_000) || undefined}>
          {clockText(left)}
          {turn !== null && <small>{Math.ceil(turn / 1000)}</small>}
        </span>
      )}
    </Plaque>
  );
}

function Bar({ m }: { m: Match }) {
  return (
    <PromptBar {...promptFor(m)} above={(settings.value.balance || m.watching) && <Balance m={m} />}>
      {m.watching ? (
        <>
          <Act icon={m.paused.value ? 'play' : 'pause'} name={m.paused.value ? goOn(m.setup.seats) : L('停一下', 'Pause')} onClick={() => (m.paused.value = !m.paused.value)} />
          <Pace />
        </>
      ) : (
        <>
          <Act icon="undo" name={L('悔棋', 'Undo')} letter="U" disabled={!m.canUndo} onClick={() => m.undo()} />
          <Act icon="hint" name={L('支招', 'Hint')} letter="H" disabled={!m.canAsk && !m.wondering.value} data-busy={m.wondering.value || undefined} onClick={() => void m.hint()} />
        </>
      )}
    </PromptBar>
  );
}

/** How fast the two that one looks on at play: every press is a step faster, and after the fastest comes the slowest. */
function Pace() {
  const all = Object.keys(SPEEDS) as Speed[];
  const { speed } = choice.value;
  const name = tr(SPEEDS[speed]);
  return <Act icon={speed} name={name} says={L(`快慢：${name}`, `Pace: ${name}`)} onClick={() => setSpeed(all[(all.indexOf(speed) + 1) % all.length])} />;
}

function Balance({ m }: { m: Match }) {
  const first = m.balance.value;
  const near = m.me;
  const mine = first === null ? null : near === 0 ? first : 1 - first;
  const percent = mine !== null && Math.round(mine * 100);
  const { seats } = m.setup;
  const label =
    mine === null
      ? L('还看不出高低', 'Too early to say')
      : m.alone
        ? L(`你的赢面 ${percent}%`, `Your chance of winning: ${percent}%`)
        : L(`${seatName(seats, near)}的赢面 ${percent}%`, `${called(seats, near)}: ${percent}% to win`);
  return <Thread share={mine} label={label} ends={[(1 - near) as Side, near].map((s) => portrait(settings.value.pieces, s as Side))} />;
}

function Ending({ m }: { m: Match }) {
  const r = m.result.value!;
  const record: Pick<GameRecord, 'result' | 'setup'> = { result: r, setup: m.setup };
  // A game of a few moves is not worth a page in the book.
  const page = records.value.find((x) => x.id === m.id);
  const { seats } = m.setup;
  const foe = seats[1 - m.me];
  const box = useRef<HTMLDivElement>(null);
  useFocus(box, '.seal');
  // Whoever beats a level is shown to the next one.
  const up = m.alone && r.winner === m.me && foe.kind === 'ai' && foe.level < 6 ? ((foe.level + 1) as Level) : null;
  return (
    <div class="plaque bar ending over" ref={box}>
      <div class="prompt" role="status">
        <Big text={outcome(record)} />
        <span>{endingText(r, m.setup)}</span>
      </div>
      <div class="next">
        <Seal onClick={() => startMatch({ ...m.setup, seats: m.alone ? [seats[1], seats[0]] : seats })}>{L('再来', 'Again')}</Seal>
        {up && (
          <Cell
            onClick={() => {
              choice.value = { ...choice.value, level: up };
              startMatch({ ...m.setup, seats: seats.map((s) => (s.kind === 'ai' ? { ...s, level: up } : s)) as Setup['seats'] });
            }}
          >
            {L(`会会${tr(LEVELS[up].name)}`, `Meet the ${tr(LEVELS[up].name)}`)}
          </Cell>
        )}
        {m.canReturn && <Cell onClick={() => m.undo()}>{L('悔棋', 'Undo')}</Cell>}
        {page && <Cell onClick={() => go('review', page.id)}>{L('复盘', 'Review')}</Cell>}
        {page && <Cell onClick={() => go('rubbing', page.id)}>{L('拓一张', 'Rubbing')}</Cell>}
      </div>
      <IconCell class="shut" icon="close" label={L('回去', 'Home')} onClick={() => go('home')} />
    </div>
  );
}

/** Asks the machine for a draw, and passes on what it says. */
async function offerDraw(m: Match) {
  menu.value = false;
  const name = seatName(m.setup.seats, (1 - m.me) as Side);
  const answer = await m.offer();
  if (answer === 'early') toast(L(`${name}说，子还没丢完哩`, `The ${name} says it is too early: there are stones left to place`));
  if (answer === 'no') toast(L(`${name}不干，还想赢哩`, `The ${name} says no, and still hopes to win`));
}

const toggleSound = () => setVolume({ mute: !settings.value.mute });

function More({ m }: { m: Match }) {
  const over = !!m.result.value;
  const f = friendIn(m);
  const leave = () => {
    f!.leave();
    go('home');
  };
  return (
    <Pop onAway={() => (menu.value = false)}>
      <p>
        <b>{ruleName(m.setup.ruleId)}</b>
        <small>{size(m.setup.rule)}</small>
      </p>
      <Cell onClick={() => consult(m.setup)}>{L('看规矩', 'Rules of this game')}</Cell>
      <Cell onClick={() => go('settings')}>{L('设置', 'Settings')}</Cell>
      <Cell onClick={toggleSound}>{settings.value.mute ? L('开声', 'Sound on') : L('静音', 'Mute')}</Cell>
      {!over && f?.here.value && (
        <Cell
          onClick={() => {
            menu.value = false;
            f.session.ask({ what: 'draw' });
          }}
        >
          {L('说和', 'Agree a draw')}
        </Cell>
      )}
      {!over && m.alone && !f && (
        <Cell disabled={!m.canAsk} onClick={() => void offerDraw(m)}>
          {L('说和', 'Offer a draw')}
        </Cell>
      )}
      {!over && !m.watching && !m.alone && !f && (
        <Sure
          ask={L('两家都愿意？再按一下', 'Both of you? Press again')}
          onSure={() => {
            menu.value = false;
            m.agree();
          }}
        >
          {L('说和', 'Agree a draw')}
        </Sure>
      )}
      {!over && !m.watching && (
        <Sure
          ask={L('真认输？再按一下', 'Sure? Press again')}
          onSure={() => {
            menu.value = false;
            m.resign();
          }}
        >
          {L('认输', 'Resign')}
        </Sure>
      )}
      {f ? (
        over ? (
          <Cell onClick={leave}>{L('不下了，走人', 'Leave')}</Cell>
        ) : (
          <Sure ask={L('真走？这盘就断了', 'Sure? This ends the game')} onSure={leave}>
            {L('不下了，走人', 'Leave')}
          </Sure>
        )
      ) : (
        <Cell onClick={() => (over ? go('home') : back())}>{over ? L('回去', 'Leave') : m.watching ? L('存下，回头再看', 'Save and leave') : L('存下，回头再下', 'Save and leave')}</Cell>
      )}
    </Pop>
  );
}
