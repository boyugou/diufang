import { effect } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Side } from '../engine/engine';
import { friend } from '../game/friend';
import { saved, type Setup } from '../game/store';
import { shown, stage, startIdle, startMatch } from '../game/world';
import { dense, L } from '../i18n';
import { offer } from '../pwa';
import { useView } from './app';
import { invite } from './invite';
import { useEscape, useFocus, walk } from './keys';
import { Cell, IconCell, Item, Plaque } from './kit';
import { Picture } from './records';
import { go, on, type Page } from './route';
import { Tongues } from './tongues';
import { isNamed, ruleName, seatName, seatNote, versus } from './words';

let greeted = false;

/** Which of two games to go on with, in the place of the menu. A press beside it brings the menu back. */
function Which({ onAway, children }: { onAway: () => void; children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  useEscape(onAway);
  useFocus(box, '.item');
  return (
    <div ref={box} onKeyDown={walk}>
      <header>
        <IconCell icon="back" label={L('返回', 'Back')} onClick={onAway} />
        <h1>{L('两盘没下完', 'Two unfinished games')}</h1>
      </header>
      {children}
    </div>
  );
}

export function HomePage() {
  useView('home', greeted ? 2 : 0);
  useEffect(() => void (on('home') && startIdle()), []);
  // The browser may take its time to say that it can install something.
  useEffect(() => effect(offer), []);
  useEffect(() => (shown.value && on('home') ? invite() : undefined), [shown.value]);
  // The title takes a while to work out, and the first picture does not wait for it.
  useEffect(() => {
    if (!shown.value) return;
    void stage.setTitle('Earth', greeted ? 0 : 2.6);
    greeted = true;
    return () => void stage.setTitle(null);
  }, [shown.value]);
  // A friend who is there is waiting. Without them, their game can wait as long as one that was put away.
  const f = friend.value?.playing || friend.value?.asks ? friend.value : null;
  const s = !f?.here.value && (saved.value?.actions.length || saved.value?.start) ? saved.value : null;
  const [choosing, setChoosing] = useState(false);
  const both = choosing && s !== null && f !== null;
  const items: { page: Page; label: string }[] = [
    { page: 'learn', label: L('学棋', 'Learn') },
    { page: 'puzzles', label: L('残局', 'Puzzles') },
    { page: 'rules', label: L('规矩', 'Rules') },
    { page: 'story', label: L('来历', 'Origins') },
    { page: 'records', label: L('棋谱', 'Game book') },
    { page: 'settings', label: L('设置', 'Settings') },
  ];
  const watched = !!s?.setup.seats.every((x) => x.kind === 'ai');
  /** Against whom, or who plays whom. */
  const whom = (seats: Setup['seats']) => {
    const foe = seats.findIndex((x) => x.kind !== 'human');
    if (foe < 0) return isNamed(seats) && versus(seats);
    return (watched ? seatNote : seatName)(seats, foe as Side);
  };
  const goOn = () => {
    startMatch(s!.setup, s);
    go('game');
  };
  return (
    <>
      {both && <div class="away" onClick={() => setChoosing(false)} />}
      <nav class="menu" aria-label={L('首页', 'Home')}>
        <Plaque class={both ? 'two-games' : 'stele'} data-inset="corner">
          {both ? (
            <Which onAway={() => setChoosing(false)}>
              <Item image={<Picture g={f.sofar} />} title={L('跟{who}', 'with {who}', { who: f.who })} sub={ruleName(f.sofar.setup.ruleId)} onClick={() => f.show()} />
              <Item image={<Picture g={s} />} title={whom(s.setup.seats) || L('两个人', 'Two players')} sub={ruleName(s.setup.ruleId)} onClick={goOn} />
            </Which>
          ) : (
            <>
              {/* Beside columns of characters there is no room for it, and it is written on the ground as well. */}
              <h1 class={dense() ? 'sr' : ''}>{L('丢方', 'Diufang')}</h1>
              {(s || f) && (
                <Cell class="first resume" data-sound="stamp" onClick={() => (s && f ? setChoosing(true) : f ? f.show() : goOn())}>
                  <b>{watched && !f ? L('接着看', 'Resume') : L('接着下', 'Resume')}</b>
                  <small>{s && f ? L('两盘没下完', 'two games') : f ? L('跟{who}', 'with {who}', { who: f.who }) : [ruleName(s!.setup.ruleId), whom(s!.setup.seats)].filter(Boolean).join(' · ')}</small>
                </Cell>
              )}
              <Cell class={s || f ? '' : 'first'} data-sound="stamp" onClick={() => go('setup')}>
                <b>{L('开局', 'Play')}</b>
              </Cell>
              {items.map((i) => (
                <Cell key={i.page} onClick={() => go(i.page)}>
                  <b>{i.label}</b>
                </Cell>
              ))}
              <p class="colophon">
                {L('关中地头棋\n四子围一格叫方\n成一方掐一子', 'A game from the fields of Guanzhong.\nFour stones around a box make a square,\nand every square takes a stone.')
                  .split('\n')
                  .map((line) => (
                    <span key={line}>{line}</span>
                  ))}
              </p>
            </>
          )}
        </Plaque>
      </nav>
      <Tongues />
    </>
  );
}
