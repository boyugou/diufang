import { effect } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { Side } from '../engine/engine';
import { friend } from '../game/friend';
import { saved, type Setup } from '../game/store';
import { shown, stage, startIdle, startMatch } from '../game/world';
import { L, lang, setLang } from '../i18n';
import { offer } from '../pwa';
import { useView } from './app';
import { invite } from './invite';
import { Cell, Plaque } from './kit';
import { go, on, type Page } from './route';
import { isNamed, ruleName, seatName, seatNote, versus } from './words';

let greeted = false;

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
  // A friend does not wait for ever, a game put away does.
  const f = friend.value?.playing || friend.value?.asks ? friend.value : null;
  const s = !f && (saved.value?.actions.length || saved.value?.start) ? saved.value : null;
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
  return (
    <>
      <nav class="menu" aria-label={L('首页', 'Home')}>
        <Plaque class="stele" data-inset="corner">
          <h1 class={lang.value === 'zh' ? 'sr' : ''}>{L('丢方', 'Diufang')}</h1>
          {s && (
            <Cell
              class="first resume"
              data-sound="stamp"
              onClick={() => {
                startMatch(s.setup, s);
                go('game');
              }}
            >
              <b>{watched ? L('接着看', 'Resume') : L('接着下', 'Resume')}</b>
              <small>{[ruleName(s.setup.ruleId), whom(s.setup.seats)].filter(Boolean).join(' · ')}</small>
            </Cell>
          )}
          {f && (
            <Cell class="first resume" data-sound="stamp" onClick={() => f.show()}>
              <b>{L('接着下', 'Resume')}</b>
              <small>{L('跟{who}', 'with {who}', { who: f.who })}</small>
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
          <p class="colophon">{L('关中地头棋\n四子围一格叫方\n成一方掐一子', 'A game from the fields of Guanzhong.\nFour stones around a box make a square,\nand every square takes a stone.')}</p>
        </Plaque>
      </nav>
      <button type="button" class="lang tag-button" lang={lang.value === 'zh' ? 'en' : 'zh-CN'} onClick={() => setLang(lang.value === 'zh' ? 'en' : 'zh')}>
        {lang.value === 'zh' ? 'English' : '中文'}
      </button>
    </>
  );
}
