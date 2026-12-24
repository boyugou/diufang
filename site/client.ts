// The little that moves or remembers. Every page is complete without it.
const all = <E extends HTMLElement>(what: string, inside: ParentNode = document) => Array.from(inside.querySelectorAll<E>(what));
const english = document.documentElement.dataset.lang === 'en';

/** What the game keeps in this browser, if it may. */
const kept = (key: string) => {
  try {
    return localStorage.getItem(`diufang.${key}`);
  } catch {
    return null;
  }
};

// Whoever comes from the English pages finds the game in English.
for (const a of all<HTMLAnchorElement>('a[href*="play/"]')) {
  a.addEventListener('click', () => {
    try {
      localStorage.setItem('diufang.lang', english ? 'en' : 'zh');
    } catch {
      // it is not allowed to remember anything, and starts in Chinese
    }
  });
}
// A game that was left halfway goes on.
if (/^\{/.test(kept('1.game') ?? '')) for (const a of all('[data-resume]')) a.firstElementChild!.textContent = a.dataset.resume!;

// ---- the stones that fall while the page opens ----

const hero = document.querySelector<HTMLElement>('.hero');
if (hero) {
  const picture = hero.querySelector('img')!;
  const sheet = new Image();
  sheet.src = getComputedStyle(hero.querySelector('.thing')!).backgroundImage.slice(5, -2);
  const there = (img: HTMLImageElement) => img.decode().catch(() => undefined);
  void Promise.all([there(picture), there(sheet)]).then(() => (hero.dataset.go = ''));
}

// ---- the board to be touched ----

const board = document.querySelector<HTMLElement>('.try');
if (board) {
  const corner = board.querySelector<HTMLElement>('.corner')!;
  const twigs = all('.spot[data-twig]', board);
  const says = board.querySelector<HTMLElement>('.says')!;
  const again = board.querySelector<HTMLElement>('.again')!;
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const thing = (name: string) => board.querySelector<HTMLElement>(`.${name}`)!;
  /** What there is to do: put the stone down, pinch a twig, or begin again. */
  const step = (n: number, focus?: HTMLElement) => {
    board.dataset.step = String(n);
    corner.hidden = n !== 0;
    for (const t of twigs) t.hidden = n !== 1;
    again.hidden = n !== 2;
    for (const s of all('[data-say]', says)) s.classList.toggle('on', s.dataset.say === String(n));
    if (focus && document.activeElement !== document.body) focus.focus({ preventScroll: true });
  };
  corner.addEventListener('click', () => {
    board.dataset.step = 'closing';
    corner.hidden = true;
    setTimeout(() => step(1, twigs[0]), quiet.matches ? 0 : 1550);
  });
  for (const t of twigs) {
    t.addEventListener('click', () => {
      const p = t.dataset.twig!;
      thing(`twig-${p}`).dataset.gone = 'up';
      thing(`twig-${p}-shadow`).dataset.gone = 'under';
      step(2, again);
    });
  }
  again.addEventListener('click', () => {
    for (const g of all('[data-gone]', board)) delete g.dataset.gone;
    step(0, corner);
  });
  says.hidden = false;
  step(0);
}
