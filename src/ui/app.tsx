import { effect } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { audio } from '../audio';
import { comeBack } from '../game/friend';
import { forgetful, settings } from '../game/store';
import { naming, setVolume, stage } from '../game/world';
import { chosenLang, dense, L, lang, rtl } from '../i18n';
import { languageOf } from '../languages';
import type { Reach } from '../scene/camera';
import type { View } from '../scene/stage';
import { title } from './card';
import { GamePage } from './game';
import { grown } from './grown';
import { HomePage } from './home';
import { Icon } from './icons';
import { byKey } from './keys';
import { Cell, Plaque } from './kit';
import { LayingPage } from './laying';
import { LearnPage } from './learn';
import { UPRIGHT } from './media';
import { MovingPage } from './moving';
import { OnlinePage } from './online';
import { PuzzlesPage } from './puzzles';
import { RecordsPage } from './records';
import { ReviewPage } from './review';
import { go, route, type Page, type Route } from './route';
import { RubbingPage } from './rubbing';
import { RulesPage } from './rules';
import { SceneryPage } from './scenery';
import { SettingsPage } from './settings';
import { SetupPage } from './setup';
import { StoryPage } from './tradition';
import { toast, Toasts } from './toast';
import { veil } from './veil';

const PAGES: Record<Page, (p: { id?: string }) => preact.JSX.Element | null> = {
  home: HomePage,
  setup: SetupPage,
  game: GamePage,
  rules: RulesPage,
  story: StoryPage,
  learn: LearnPage,
  puzzles: PuzzlesPage,
  position: LayingPage,
  records: RecordsPage,
  review: ReviewPage,
  rubbing: RubbingPage,
  settings: SettingsPage,
  scenery: SceneryPage,
  online: OnlinePage,
  moving: MovingPage,
};

/** Pages that lie beside the board as a sheet of paper, and sound like one when they come and go. */
const SHEETS: Page[] = ['setup', 'rules', 'story', 'learn', 'puzzles', 'records', 'settings', 'scenery', 'online', 'moving'];

// Before anything is drawn in another language, for what is measured depends on it.
effect(() => {
  const page = document.documentElement;
  page.lang = languageOf(lang.value).tag;
  page.dir = rtl() ? 'rtl' : 'ltr';
  // What an iPhone writes below the icon on its home screen.
  document.querySelector('meta[name=apple-mobile-web-app-title]')?.setAttribute('content', L('丢方', 'Diufang'));
});

/** Keeps the page that is leaving on screen while it fades. */
export function App() {
  const now = route.value;
  const [pages, setPages] = useState<{ key: number; route: Route; leaving: boolean }[]>([{ key: 0, route: now, leaving: false }]);
  const count = useRef(0);
  useEffect(() => {
    const top = pages[pages.length - 1];
    if (top.route.page === now.page) {
      if (top.route.id !== now.id) setPages((p) => p.map((x) => (x === top ? { ...x, route: now } : x)));
      return;
    }
    if (SHEETS.includes(now.page)) audio.play('open');
    else if (SHEETS.includes(top.route.page)) audio.play('close');
    // Whoever turns round at once finds the page anew. Its old copy goes first, or it would put the game to rest behind the new one.
    setPages((p) => [...p.filter((x) => x.route.page !== now.page).map((x) => ({ ...x, leaving: true })), { key: ++count.current, route: now, leaving: false }]);
  }, [now]);
  // What was pressed goes away with its page. The keyboard goes on from the start of the new one.
  useEffect(() => {
    if (pages.length > 1 && byKey()) document.querySelector<HTMLElement>('.page:not([data-leaving])')!.focus();
  }, [count.current]);
  useEffect(() => {
    if (!pages.some((x) => x.leaving)) return;
    const t = setTimeout(() => setPages((p) => p.filter((x) => !x.leaving)), 260);
    return () => clearTimeout(t);
  }, [pages]);
  useEffect(() => {
    // What all others write below the icon, and ask before they install it. The page came with the right one; Chrome only looks again if the link is a new one.
    const link = document.querySelector<HTMLLinkElement>('#manifest[data-own]');
    const own = chosenLang() ?? 'zh';
    const href = link?.dataset.own!.replace('.*', own === 'zh' ? '' : `.${own}`);
    if (!link || link.getAttribute('href') === href) return;
    const other = link.cloneNode() as HTMLLinkElement;
    other.href = href!;
    link.replaceWith(other);
  }, [lang.value]);
  useEffect(() => void (document.title = title.value), [title.value]);
  useEffect(sounds, []);
  useEffect(veil, []);
  useEffect(warn, []);
  useEffect(() => void comeBack(), []);
  return (
    <div class="ui" data-words={dense() ? 'dense' : 'spaced'} data-script={languageOf(lang.value).script}>
      {pages.map(({ key, route: r, leaving }) => {
        const P = PAGES[r.page];
        return (
          <main key={key} class="page" data-page={r.page} data-leaving={leaving || undefined} inert={leaving} tabIndex={-1}>
            <P id={r.id} />
          </main>
        );
      })}
      <Whole />
      <Toasts />
    </div>
  );
}

/** Whoever has come closer to a large board, if only by accident, finds the way back here on every page. */
function Whole() {
  if (!stage.partly.value) return null;
  return (
    <Plaque class="whole">
      <Cell onClick={() => stage.whole()}>
        <Icon name="whole" />
        {L('看全盘', 'Whole board')}
      </Cell>
    </Plaque>
  );
}

/** Says that nothing stays here any more, if that is so. Once a visit is enough. */
function warn() {
  let timer = 0;
  let told = false;
  return effect(() => {
    clearTimeout(timer);
    if (!forgetful.value || told) return;
    // An archive that does not fit is taken out again at once, and then all is well.
    timer = window.setTimeout(() => {
      told = true;
      const action = { label: L('搬出去', 'Take them along'), run: () => go('moving') };
      toast(L('这搭存不住东西了。往后下的棋、改的设置，关了这一页就没了', 'Nothing more can be stored here. New games and settings are gone when you close this page'), action, 9000);
    }, 1000);
  });
}

/** Everything that can be pressed makes a sound, in one place. */
function sounds() {
  const target = (e: Event) => (e.target as Element | null)?.closest?.<HTMLElement>('button, [role=button], a[href], summary');
  let over: Element | null = null;
  const down = (e: Event) => {
    const t = target(e);
    if (t && !(t as HTMLButtonElement).disabled) audio.play(t.dataset.sound === 'stamp' ? 'stamp' : 'press');
  };
  const up = (e: Event) => {
    const t = target(e);
    if (t && t.dataset.sound !== 'stamp') audio.play('release');
  };
  const move = (e: PointerEvent) => {
    const t = e.pointerType === 'mouse' ? (target(e) ?? null) : null;
    if (t && t !== over) audio.play('hover');
    over = t;
  };
  const mute = (e: KeyboardEvent) => {
    if (e.key.toLowerCase() !== 'm' || e.metaKey || e.ctrlKey || e.altKey || e.repeat || (e.target as Element).closest?.('input, textarea')) return;
    const quiet = !settings.value.mute;
    setVolume({ mute: quiet });
    toast(quiet ? L('静音了', 'Muted') : L('开声了', 'Sound on'));
  };
  document.addEventListener('keydown', mute);
  document.addEventListener('pointerdown', down);
  document.addEventListener('click', up);
  document.addEventListener('pointerover', move);
  return () => {
    document.removeEventListener('keydown', mute);
    document.removeEventListener('pointerdown', down);
    document.removeEventListener('click', up);
    document.removeEventListener('pointerover', move);
  };
}

/** Position in the window as laid out, in its pixels, ignoring transforms of a page that is sliding in. */
function box(el: HTMLElement) {
  let [x, y] = [0, 0];
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) {
    x += e.offsetLeft;
    y += e.offsetTop;
  }
  return { left: x * grown, top: y * grown, right: innerWidth - (x + el.offsetWidth) * grown, bottom: innerHeight - (y + el.offsetHeight) * grown };
}

/** Then the style sheets put side panels at the bottom. */
const upright = matchMedia(UPRIGHT);

/**
 * Points the camera so that what this page is about stays clear of its panels. Any
 * element with data-inset="top|right|bottom|left" is counted as covering that side; "corner"
 * is the lower left. Left and right are those of a page that is written from left to right, and
 * change places on any other. On an upright screen the last three are all at the bottom, and so is
 * the corner wherever there is more room above it than beside it. "upper" lies in one of the
 * upper corners: the board stays beside it, and on an upright screen below, like below all of the top.
 */
export function useView(view: View, seconds = 1.5) {
  const turned = rtl();
  useLayoutEffect(() => {
    const [start, end] = turned ? (['right', 'left'] as const) : (['left', 'right'] as const);
    let first = true;
    const page = document.querySelector<HTMLElement>('.page:not([data-leaving])');
    const parts = [...(page?.querySelectorAll<HTMLElement>('[data-inset]') ?? [])];
    const measure = () => {
      const gap = innerWidth < 700 ? 8 : 20 * grown;
      const i = { top: gap, right: gap, bottom: gap, left: gap };
      const corners: [Reach, Reach] = [{ w: 0, h: 0 }, { w: 0, h: 0 }];
      for (const el of parts) {
        const b = box(el);
        const { inset } = el.dataset;
        if (inset === 'upper') {
          const k = b.left < b.right ? 0 : 1;
          // In steps, so that the board does not move with every figure that is counted there.
          if (!upright.matches) corners[k] = { w: Math.ceil((innerWidth - (k ? b.left : b.right) + gap / 2) / 16) * 16, h: innerHeight - b.bottom + gap / 2 };
          continue;
        }
        const narrow = upright.matches || (inset === 'corner' && b[end] < innerWidth * 0.42 && b.top > innerHeight * 0.42);
        const side = inset === 'top' ? 'top' : narrow || inset === 'bottom' ? 'bottom' : inset === 'right' ? end : start;
        const far = { top: innerHeight - b.bottom, bottom: innerHeight - b.top, left: innerWidth - b.right, right: innerWidth - b.left }[side];
        i[side] = Math.max(i[side], far + gap);
      }
      const tell = (name: string, px: number) => document.documentElement.style.setProperty(`--in-${name}`, `${Math.round(px / grown)}px`);
      tell('gap', gap);
      for (const [side, px] of Object.entries(i)) tell(side[0], px);
      if (first) stage.whole();
      stage.setView(view, { ...i, corners }, first ? seconds : 0.5);
      first = false;
    };
    const ro = new ResizeObserver(measure);
    parts.forEach((p) => ro.observe(p));
    window.addEventListener('resize', measure);
    measure();
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [view, turned]);
}

/** For pages that speak of points by their names: these are then written at the edge of the board. */
export function useNames() {
  useLayoutEffect(() => {
    naming.value++;
    return () => void naming.value--;
  }, []);
}
