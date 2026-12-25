import { effect } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { capital } from '../content/say';
import { ABOUT_PIECES, ABOUT_PLACES } from '../content/scenery';
import { placeFor } from '../game/season';
import { change, settings } from '../game/store';
import { follow, furnish, moveTo, still, take } from '../game/world';
import { dense, L, rtl, tr } from '../i18n';
import type { PieceId, SceneId } from '../scene/types';
import { useView } from './app';
import { byKey, useEscape } from './keys';
import { Cell, Group, IconCell, Pick, wordsOf, type Option } from './kit';
import { FLAT, useMedia } from './media';
import { photograph, portrait } from './portrait';
import { back, go, on, route, type Page } from './route';
import './scenery.css';
import { PIECES, SCENES } from './words';

const Photograph = ({ of }: { of: SceneId }) => <img src={photograph(of)} width="336" height="252" alt="" />;
const Pair = ({ of }: { of: PieceId }) => (
  <span class="pair">
    <img src={portrait(of, 0)} alt="" />
    <img src={portrait(of, 1)} alt="" />
  </span>
);
/** What the two sides play with. Where words stand without spaces, a long one goes on in a second line only before the second of them. */
function both(set: PieceId): string {
  const [a, b] = PIECES[set];
  const name = capital(L('{a}对{b}', '{a} and {b}', { a, b }));
  return dense() && name.length > 6 ? name.replace(tr(b), '\u200b$&') : name;
}

const pen = document.createElement('canvas').getContext('2d')!;
/** How wide a line is, in ems. */
function wide(line: string): number {
  pen.font = `100px ${getComputedStyle(document.documentElement).getPropertyValue('--display')}`;
  return (pen.measureText(line.trim()).width / 100) * (dense() ? 1.03 : 1);
}
/** The same for a name that goes on in a second line where that comes out best. */
function half(name: string): number {
  const parts = wordsOf(name);
  return Math.min(...parts.map((_, i) => Math.max(wide(parts.slice(0, i).join('')), wide(parts.slice(i).join('')))));
}
/** Whoever opens such a page first of all does not have our letters yet. When they have come, the names are measured again. */
function useLetters() {
  const sample = () => wide(tr(SCENES.wheat));
  const [, again] = useState(sample);
  useEffect(() => void document.fonts.ready.then(() => again(sample)), []);
}

/** Where people sit now, and where they will go from here in the months to come. */
function ahead(): SceneId[] {
  const now = new Date();
  const noons = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() + i, 15, 12));
  return [...new Set([now, ...noons].map(placeFor))].slice(0, 4);
}

/** Where one was when one went to choose: on which page, how far down it, and which of the two fields was pressed. */
let from: { page: Page; top: number; field: number } | null = null;

/** Where one plays and with what, for a page with other things on it. Each field leads to where one can choose. */
export function Scenery() {
  const { scene, season, pieces } = settings.value;
  const box = useRef<HTMLDivElement>(null);
  const page = () => box.current!.closest('.scroll')!;
  useLetters();
  useLayoutEffect(() => {
    if (from && on(from.page)) {
      page().scrollTop = from.top;
      const field = box.current!.querySelectorAll('button')[from.field];
      // After the page has taken the focus, which it does as soon as it is there.
      if (byKey()) requestAnimationFrame(() => field.focus({ preventScroll: true }));
    }
    from = null;
  }, []);
  // Names of two lines at most, and both of one size. Where they would get too small, one field stands below the other.
  const most = Math.max(half(tr(SCENES[scene])), half(both(pieces)));
  const [size, setSize] = useState(0);
  useLayoutEffect(() => {
    const fit = () => setSize(((box.current!.clientWidth - 14) / 2 - 17) / most);
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, [most]);
  const below = size < 13;
  const leave = (field: number, id?: string) => {
    from = { page: route.value.page, top: page().scrollTop, field };
    go('scenery', id);
  };
  return (
    <div class="now" ref={box} data-below={below || undefined} style={{ '--size': `${below ? 18 : Math.min(19, size)}px` }}>
      <Group title={L('在哪搭下', 'Where')}>
        <Cell onClick={() => leave(0)}>
          <Photograph of={scene} />
          <b>{tr(SCENES[scene])}</b>
          {season && <small>{L('跟着时令换', 'Follow the season')}</small>}
        </Cell>
      </Group>
      <Group title={L('拿啥当子', 'Pieces')}>
        <Cell onClick={() => leave(1, 'pieces')}>
          <Pair of={pieces} />
          <b>{both(pieces)}</b>
        </Cell>
      </Group>
    </div>
  );
}

/** The page where one chooses. Whatever is picked is there at once, behind the page and around it. */
export function SceneryPage({ id }: { id?: string }) {
  const second = id === 'pieces';
  useView(second ? 'game' : 'place', 1.2);
  useEscape(back);
  useEffect(furnish, []);
  useLetters();
  // Whoever goes on to some other page than the one he came from begins at the top of it.
  useEffect(() => effect(() => void (!on('scenery') && from && !on(from.page) && (from = null))), []);
  const flat = useMedia(FLAT);
  const parts = [L('在哪搭下', 'Where'), L('拿啥当子', 'Pieces')];
  return (
    <section class="plaque scenery" aria-label={parts[+second]} data-inset={flat ? 'right' : 'bottom'}>
      <nav style={{ '--ems': wide(parts[0]) + wide(parts[1]) }}>
        {parts.map((part, i) => (
          <Cell key={i} aria-current={i === +second || undefined} onClick={() => go('scenery', i ? 'pieces' : undefined, true)}>
            {part}
          </Cell>
        ))}
      </nav>
      <IconCell icon="close" label={L('关上', 'Close')} onClick={back} />
      {second ? <Sets key="sets" /> : <Places key="places" />}
    </section>
  );
}

const SEASON = 'season';

function Places() {
  const { scene, season } = settings.value;
  const [now, ...later] = ahead();
  const follows = L('跟着时令换', 'Follow the season');
  const told = L('六月上麦场，冬天在雪地，天黑了点灯。这会儿是“{place}”。', 'The threshing floor in June, snow in winter, a lamp after dark. Right now: {place}.', { place: SCENES[now] });
  return (
    <Film<SceneId | typeof SEASON>
      label={L('在哪搭下', 'Where')}
      // The season has twice the room.
      most={Math.max(wide(follows) / 2, ...Object.values(SCENES).map((name) => wide(tr(name))))}
      value={season ? SEASON : scene}
      onPick={(v) => {
        change({ season: v === SEASON });
        if (v === SEASON) follow();
        else void moveTo(v);
      }}
      options={[
        {
          value: SEASON,
          class: 'season',
          label: (
            <>
              <span class="year">
                {[now, ...later].map((p) => (
                  <Photograph key={p} of={p} />
                ))}
              </span>
              <b>{follows}</b>
            </>
          ),
          about: told,
        },
        ...(Object.keys(SCENES) as SceneId[]).map((p) => ({
          value: p,
          label: (
            <>
              <Photograph of={p} />
              <b>{tr(SCENES[p])}</b>
            </>
          ),
          about: tr(ABOUT_PLACES[p]),
        })),
      ]}
    />
  );
}

function Sets() {
  return (
    <Film
      label={L('拿啥当子', 'Pieces')}
      class="sets"
      most={Math.max(...(Object.keys(PIECES) as PieceId[]).map((set) => half(both(set))))}
      value={settings.value.pieces}
      onPick={(pieces) => void take(pieces)}
      options={(Object.keys(PIECES) as PieceId[]).map((set) => ({
        value: set,
        label: (
          <>
            <Pair of={set} />
            <b>{both(set)}</b>
          </>
        ),
        about: tr(ABOUT_PIECES[set]),
      }))}
    />
  );
}

/** Pictures side by side, of which one is chosen, and what there is to tell about that one. */
function Film<T extends string>({
  label,
  most,
  value,
  options,
  onPick,
  class: c = '',
}: {
  label: string;
  /** how wide the widest name is */
  most: number;
  value: T;
  options: (Option<T> & { about: string })[];
  onPick: (v: T) => void;
  class?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState('');
  // They lie in a row, or in several where the page is narrow and high. While they still move the page may have gone.
  const look = () => {
    const b = box.current;
    if (!b) return;
    const [at, seen, all] = b.scrollHeight > b.clientHeight + 4 ? [b.scrollTop, b.clientHeight, b.scrollHeight] : [Math.abs(b.scrollLeft), b.clientWidth, b.scrollWidth];
    setMore((at > 4 ? 'before ' : '') + (at + seen < all - 4 ? 'after' : ''));
  };
  // The chosen one comes to the middle, so that its neighbours can be seen on both sides.
  const centre = (behavior: ScrollBehavior) => {
    const b = box.current!;
    const field = b.querySelector<HTMLElement>('[aria-checked=true]')!;
    b.scrollTo({ left: field.offsetLeft - (b.clientWidth - field.offsetWidth) / 2, top: field.offsetTop - (b.clientHeight - field.offsetHeight) / 2, behavior });
  };
  const there = useRef(false);
  useLayoutEffect(() => {
    centre(there.current && !still() ? 'smooth' : 'auto');
    there.current = true;
  }, [value]);
  // Not `useEffect`, which only leaves off some time after the page has gone.
  useLayoutEffect(() => {
    const watch = new ResizeObserver(() => {
      centre('auto');
      look();
    });
    for (const part of [box.current!, box.current!.firstElementChild!]) watch.observe(part);
    return () => watch.disconnect();
  }, []);
  const about = options.find((o) => o.value === value)!.about;
  return (
    <>
      <p class="small tale" aria-live="polite">
        {options.map((o) => (
          <span key={o.value} class="room" aria-hidden="true">
            {o.about}
          </span>
        ))}
        <span key={about}>{about}</span>
      </p>
      <div
        class={`film ${c}`}
        style={{ '--ems': most }}
        ref={box}
        data-more={more || undefined}
        onScroll={look}
        // A wheel that only turns up and down moves them as well.
        onWheel={(e) => {
          const b = box.current!;
          if (e.deltaX || b.scrollWidth <= b.clientWidth) return;
          e.preventDefault();
          b.scrollLeft += rtl() ? -e.deltaY : e.deltaY;
        }}
      >
        <Pick label={label} value={value} options={options} onPick={onPick} />
      </div>
    </>
  );
}
