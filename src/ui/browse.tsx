import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { keyOf, lotsOf, type Lot } from '../game/book';
import type { GameRecord } from '../game/store';
import { L, tr } from '../i18n';
import { useEscape } from './keys';
import { Choices, Item } from './kit';
import { LEVELS, ruleName } from './words';

/** Below this, a look at the list is quicker. */
const MANY = 10;
const only = signal<string | null>(null);
const listing = signal(false);

function nameOf(l: Lot): string {
  switch (l.t) {
    case 'kept':
      return L('留着的', 'Kept');
    case 'won':
      return L('赢了的', 'Won');
    case 'lost':
      return L('输了的', 'Lost');
    case 'open':
      return L('没下完的', 'Not finished');
    case 'two':
      return L('两个人在跟前下的', 'Two at one screen');
    case 'watched':
      return L('看过的', 'Watched');
    case 'foreign':
      return L('抄来的', 'Copied in');
    case 'level':
      return tr(LEVELS[l.level].name);
    case 'friend':
      return l.name || L('朋友', 'Friends');
    case 'set':
      return ruleName(l.id);
  }
}

/** The games that are to be shown, and how to choose others. */
export function useLot(all: GameRecord[]): { games: GameRecord[]; chooser: preact.JSX.Element | null } {
  const groups = all.length < MANY ? [] : lotsOf(all);
  const lot = groups.flat().find((l) => keyOf(l) === only.value);
  useEffect(() => () => void (listing.value = false), []);
  return { games: lot?.games ?? all, chooser: groups.some((g) => g.length) ? <Chooser groups={groups} lot={lot} all={all.length} /> : null };
}

function Chooser({ groups, lot, all }: { groups: Lot[][]; lot?: Lot; all: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEscape(() => (listing.value = false), listing.value);
  const pick = (key: string | null) => {
    only.value = key;
    listing.value = false;
    box.current!.closest('.scroll')!.scrollTop = 0;
  };
  const count = (n: number) => L('{n} 盘', '{n}', { n });
  return (
    <div class="chooser" ref={box}>
      <Item
        title={listing.value ? L('看哪些', 'Which games') : lot ? nameOf(lot) : L('全部', 'All games')}
        end={listing.value ? L('收起', 'Close') : [<span>{count(lot?.games.length ?? all)}</span>, L('挑着看', 'Choose')]}
        aria-expanded={listing.value}
        onClick={() => (listing.value = !listing.value)}
      />
      {listing.value && (
        <Choices label={L('看哪些', 'Which games')}>
          <Item role="option" aria-selected={!lot} title={L('全部', 'All games')} end={count(all)} onClick={() => pick(null)} />
          {groups.map((g) =>
            g.map((l, i) => <Item key={keyOf(l)} role="option" class={i ? undefined : 'next-lot'} aria-selected={l === lot} title={nameOf(l)} end={count(l.games.length)} onClick={() => pick(keyOf(l))} />),
          )}
        </Choices>
      )}
    </div>
  );
}
