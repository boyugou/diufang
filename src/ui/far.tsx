// What a game with someone on another device has around the board beyond any other game:
// whether they are there, what they say, and everything that takes two to decide.
import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { capital } from '../content/say';
import { wish, type Friend } from '../game/friend';
import type { Match } from '../game/match';
import { records } from '../game/store';
import { netFor } from '../engine/rules';
import { joint, L, tr } from '../i18n';
import { PHRASES, type Ask, type Clock, type Terms } from '../net/protocol';
import { TROUBLES } from '../net/trouble';
import { Big, PromptBar } from './hud';
import { useEscape, useFocus, walk } from './keys';
import { Act, Cell, IconCell, Plaque, Seal } from './kit';
import './online.css';
import { go } from './route';
import { endingText, FRIEND, outcome, promptFor, ruleName, size, type Prompt } from './words';

const talking = signal(false);
/** ms that a phrase stays */
const ECHO = 4200;

const clockText = (c: Clock | null) => {
  if (!c) return L('不计时', 'no clock');
  const min = Math.round(c.game / 60_000);
  const turn = Math.round(c.turn / 1000);
  return turn ? L('每人 {min} 分钟，一步 {turn} 秒', '{min} min + {turn} s a move', { min, turn }) : L('每人 {min} 分钟', '{min} min each', { min });
};
/** The terms of a game as the other side of whoever proposes them sees it: which rules, and how. */
export const termsText = ({ rule, clock, side }: Terms): [string, string] => {
  const net = netFor(rule);
  return [`${ruleName(net?.exact ? net.id : null)} · ${size(rule)}`, `${side ? L('你先丢', 'You begin') : L('你后丢', 'They begin')} · ${clockText(clock)}`];
};

const asking = (ask: Ask) =>
  ask.what === 'undo' ? L('答应了，就退到他那步以前', 'Yes undoes their last move') : ask.what === 'draw' ? L('答应了，这盘就算平手', 'Yes makes it a draw') : termsText(ask.terms).join(' · ');

function situation(m: Match, f: Friend): Prompt {
  const stuck = f.session.trouble.value;
  if (stuck) return { big: L('接不下去了', 'This game is stuck'), small: tr(TROUBLES[stuck]), warn: true };
  if (!f.here.value) {
    const long = f.trouble.value === 'unreachable' || f.trouble.value === 'apart';
    // Some browsers forget who they were when the page is loaded again.
    const lost = f.link.state.value === 'idle';
    return {
      big: L('{who}掉线了', '{Who} is away', { who: f.who }),
      small: lost
        ? L('要接着下，就按“重新接”，再换一回帖子', 'To go on, press “Rejoin” and exchange new codes')
        : long
          ? L('两边都开着这一页，还是找不着，就按“重新接”', 'If this page is open on both sides, press “Rejoin” and exchange new codes')
          : tr(TROUBLES[f.trouble.value ?? 'silent']),
      warn: true,
    };
  }
  const asked = f.session.asked.value;
  if (asked && !asked.mine) return { big: wish(f, asked.ask), small: asking(asked.ask) };
  const p = promptFor(m);
  return asked ? { ...p, small: L('问过他了，等回话', 'You asked. Waiting for an answer') } : p;
}

export function FarBar({ m, f }: { m: Match; f: Friend }) {
  useEffect(() => () => void (talking.value = false), []);
  const here = f.here.value;
  const asked = f.session.asked.value;
  const theirs = here && asked && !asked.mine;
  return (
    <PromptBar {...situation(m, f)} class={theirs ? 'far asked' : 'far'} nods={!!theirs} above={talking.value && here && <Phrases f={f} />}>
      {theirs ? (
        <>
          <Cell onClick={() => f.session.answer(true)}>{L('行', 'Yes')}</Cell>
          <Cell onClick={() => f.session.answer(false)}>{L('不行', 'No')}</Cell>
        </>
      ) : here ? (
        <>
          <Act icon="undo" name={L('悔棋', 'Undo')} says={L('想悔棋，问他答应不', 'Ask for an undo')} letter="U" disabled={m.undoTo < 0 || !!asked} onClick={() => f.askBack()} />
          <Act icon="say" name={L('说句话', 'Talk')} aria-expanded={talking.value} onClick={() => (talking.value = !talking.value)} />
        </>
      ) : (
        <Act icon="link" name={L('重新接', 'Rejoin')} says={L('换帖子重新接', 'Rejoin with new codes')} onClick={() => go('online')} />
      )}
    </PromptBar>
  );
}

/** Ready-made phrases, which reach the other side in their own language. */
function Phrases({ f }: { f: Friend }) {
  const box = useRef<HTMLDivElement>(null);
  useEscape(() => (talking.value = false));
  useFocus(box);
  return (
    <>
      <div class="away" onClick={() => (talking.value = false)} />
      <div class="plaque phrases" ref={box} role="group" aria-label={L('说句话', 'Talk')} onKeyDown={walk}>
        {PHRASES.map((p, i) => (
          <Cell
            key={i}
            onClick={() => {
              f.say(i);
              talking.value = false;
            }}
          >
            {tr(p)}
          </Cell>
        ))}
      </div>
    </>
  );
}

/** The last phrase, next to whoever said it, for a moment. */
export function Said({ f, mine }: { f: Friend; mine: boolean }) {
  const s = f.said.value;
  const [, refresh] = useState(0);
  const left = s ? s.id + ECHO - Date.now() : 0;
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => refresh(s!.id), left);
    return () => clearTimeout(t);
  }, [s]);
  return (
    <div class="said" data-side={mine ? 'near' : 'far'} aria-live="polite">
      {s && s.mine === mine && left > 0 && <Plaque key={s.id}>{tr(s.text)}</Plaque>}
    </div>
  );
}

/** What they are called, and whether they are there, in a mark that is full or hollow. */
export function Called({ f }: { f: Friend }) {
  const here = f.here.value;
  const state = here ? L('连着', 'connected') : L('掉线了', 'away');
  return (
    <b class="called" title={f.name.value || capital(tr(FRIEND))}>
      <span>{f.name.value || L('朋友', 'Friend')}</span>
      <i class="presence" data-away={!here || undefined} role="img" aria-label={state} title={state} />
    </b>
  );
}

export function FarEnding({ m, f }: { m: Match; f: Friend }) {
  const r = m.result.value!;
  const record = records.value.find((x) => x.id === f.id);
  const asked = f.session.asked.value;
  const left = f.gone;
  const here = f.here.value;
  const theirs = here && asked && !asked.mine;
  const why = r.how !== 'open' && endingText(r, m.setup);
  const news = left ? L('{who}走了', '{Who} has left', { who: f.who }) : !here && L('{who}掉线了，正在找', '{Who} is away. Looking for them', { who: f.who });
  const small = theirs ? `${wish(f, asked.ask)} · ${asking(asked.ask)}` : asked ? L('问过他了，等回话', 'You asked. Waiting for an answer') : [why, news].filter(Boolean).join(joint('。', '. '));
  return (
    <Plaque class={`bar ending over far ${theirs ? 'asked' : ''}`}>
      <div class="prompt" role="status">
        <Big text={outcome({ result: r, setup: m.setup })} />
        <span>{small}</span>
      </div>
      {theirs ? (
        <div class="next">
          <Seal onClick={() => f.session.answer(true)}>{L('来', 'Play')}</Seal>
          <Cell onClick={() => f.session.answer(false)}>{L('不了', 'No thanks')}</Cell>
        </div>
      ) : (
        <div class="next">
          {left ? (
            <Seal onClick={() => go('setup', undefined, true)}>{L('再开局', 'New game')}</Seal>
          ) : (
            <Seal disabled={!here || !!asked} onClick={() => f.askAgain()}>
              {L('再来', 'Again')}
            </Seal>
          )}
          {record && <Cell onClick={() => go('review', record.id)}>{L('复盘', 'Review')}</Cell>}
          {record && <Cell onClick={() => go('rubbing', record.id)}>{L('拓一张', 'Rubbing')}</Cell>}
        </div>
      )}
      {/* The friend stays on the line: finding each other again would cost more than the game. */}
      {!theirs && <IconCell class="shut" icon="close" label={L('回去', 'Home')} onClick={() => go('home')} />}
    </Plaque>
  );
}
