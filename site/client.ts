// The little that moves or remembers. Every page is complete without it.
/** The languages in which there are pages, as the game calls them. */
declare const OURS: string[];
/** What a browser may ask for, by language and script, with the tag of the language that there is for it, the line that offers it, and its word for “close”. */
declare const OFFERS: Record<string, [tag: string, line: string, close: string]>;
/** The drawing of a cross. */
declare const CROSS: string;

const all = <E extends HTMLElement>(what: string, inside: ParentNode = document) => Array.from(inside.querySelectorAll<E>(what));
/** What the page says of itself: its language as the game calls it, and how that is written. */
const page = document.documentElement.dataset;

/** What the game keeps in this browser, if it may. */
const kept = (key: string) => {
  try {
    return localStorage.getItem(`diufang.${key}`);
  } catch {
    return null;
  }
};
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(`diufang.${key}`, value);
  } catch {
    // it is not allowed to remember anything
  }
};

// ---- languages ----

const tongues = document.querySelector<HTMLDetailsElement>('.tongues')!;
const summary = tongues.querySelector('summary')!;
document.addEventListener('pointerdown', (e) => {
  if (!tongues.contains(e.target as Node)) tongues.open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !tongues.open) return;
  tongues.open = false;
  summary.focus();
});
// Whoever goes on with the keyboard leaves it behind.
tongues.addEventListener('focusout', (e) => {
  if (e.relatedTarget && !tongues.contains(e.relatedTarget as Node)) tongues.open = false;
});
for (const a of all<HTMLAnchorElement>('a[hreflang]')) {
  a.addEventListener('click', () => {
    // The place on the page is called the same in every language. Whoever has chosen one is not asked again.
    a.hash = location.hash;
    remember('offer', 'no');
  });
}
/** The language that the browser asks for before all others that there are, unless the page is in it: said once, in that language, until somebody does not want to hear it. */
const wanted = kept('offer') !== 'no' && (navigator.languages ?? []).map((asked) => {
  try {
    const { language, script } = new Intl.Locale(asked).maximize();
    return OFFERS[`${language} ${script}`];
  } catch {
    return undefined;
  }
}).find((x) => x);
const there = wanted && !('lost' in page) && tongues.querySelector<HTMLAnchorElement>(`a[lang="${wanted[0]}"]`);
if (there) {
  const slip = document.createElement('div');
  slip.className = 'offer';
  slip.lang = there.lang;
  slip.dir = there.dir || 'ltr';
  // It is no part of what the page is about.
  slip.dataset.nosnippet = '';
  const a = slip.appendChild(document.createElement('a'));
  a.href = there.href;
  a.textContent = wanted[1];
  a.addEventListener('click', () => (a.hash = location.hash));
  const close = slip.appendChild(document.createElement('button'));
  close.type = 'button';
  close.setAttribute('aria-label', wanted[2]);
  close.innerHTML = CROSS;
  close.addEventListener('click', () => {
    remember('offer', 'no');
    slip.remove();
  });
  tongues.parentElement!.after(slip);
}

// The game speaks the language of the page that one comes from, or the one whose name was tapped. It has more of them than there are pages: whoever has chosen one of the others keeps it.
for (const a of all<HTMLAnchorElement>('a[href*="play/"]')) {
  const speak = () => {
    const { tongue } = a.dataset;
    const chosen = kept('lang');
    if (!tongue && chosen && !OURS.includes(chosen)) return;
    remember('lang', tongue ?? page.lang!);
  };
  // The middle button opens a link in a new tab without a click, and so does the menu of the browser.
  for (const pressed of ['click', 'auxclick', 'contextmenu']) a.addEventListener(pressed, speak);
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

// ---- what somebody remembers of the game, and how it gets back to us ----

const asks = document.querySelector<HTMLFormElement>('.asks');
if (asks) {
  const lines = all<HTMLTextAreaElement>('textarea[name]', asks);
  const title = asks.querySelector<HTMLInputElement>('[data-title]')!;
  const said = asks.querySelector<HTMLElement>('.said')!;
  const stone = said.querySelector<HTMLElement>('.plaque')!;
  const written = said.querySelector('dl')!;
  const whole = said.querySelector<HTMLTextAreaElement>('.whole')!;
  const told = said.querySelector<HTMLElement>('.told')!;
  const wipe = said.querySelector<HTMLElement>('.wipe')!;
  const how = Array.from(told.childNodes);
  const key = `yours.${page.lang}`;
  const nowhere = title.value;
  /** A web address carries about this much, and more when somebody has to sign in on the way. */
  const ROOM = 4500;

  /** What stands on the page, with spaces as somebody types them. */
  const plain = (e: Element) => e.textContent!.replace(/\u00a0/g, ' ');
  const ask = (l: HTMLElement) => plain(asks.querySelector(`label[for="${l.id}"]`)!);
  const answered = () => lines.filter((l) => l.value.trim());
  const COMMA = '[，、；,;،؛]';
  /** One of the answers offered, where it stands by itself between commas. */
  const stands = (answer: string) => new RegExp(`(^|${COMMA}\\s*)${answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|${COMMA}|[。.])`);
  /** What is copied: it has to make sense to somebody who sees it in a chat, and says where it belongs. */
  const text = () => [said.dataset.head, '', ...answered().map((l) => ask(l) + (page.words === 'dense' ? '' : ' ') + l.value.trim()), '', said.dataset.foot, `${asks.action}?template=local.yml`].join('\n');

  /** Says what has just happened, in the place of what can be done. */
  const tell = (words?: string) => {
    told.textContent = '';
    told.append(...(words ? [words] : how));
    told.classList.toggle('new', !!words);
  };
  const write = (latest?: EventTarget | null) => {
    written.textContent = '';
    for (const l of lines) {
      if (l.name !== 'more') l.value = l.value.replace(/\n+/g, ' ');
      l.style.height = 'auto';
      l.style.height = `${l.scrollHeight + 2}px`;
      for (const b of all('.pick', l.parentElement!)) b.setAttribute('aria-pressed', String(stands(plain(b)).test(l.value)));
    }
    for (const l of answered()) {
      const [dt, dd] = ['dt', 'dd'].map((name) => written.appendChild(document.createElement(name)));
      dt.textContent = ask(l);
      dd.textContent = l.value.trim();
      // Where the stone is lower than what stands on it, it shows the latest.
      if (l === latest) stone.scrollTop = dd.offsetTop + dd.offsetHeight / 2 - stone.clientHeight / 2;
    }
    const some = answered().length > 0;
    said.querySelector<HTMLElement>('.none')!.hidden = some;
    wipe.hidden = !some;
    const where = lines[0].value.trim().slice(0, 60);
    title.value = where ? title.dataset.title!.replace('{where}', () => where) : nowhere;
    delete asks.dataset.long;
    whole.hidden = true;
    tell();
  };
  const keep = (latest?: EventTarget | null) => {
    write(latest);
    try {
      if (answered().length) localStorage.setItem(`diufang.${key}`, JSON.stringify(Object.fromEntries(answered().map((l) => [l.name, l.value]))));
      else localStorage.removeItem(`diufang.${key}`);
    } catch {
      // it is not allowed to remember anything
    }
  };
  asks.addEventListener('input', (e) => keep(e.target));

  asks.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.pick');
    if (!b) return;
    const group = b.parentElement!;
    const line = group.nextElementSibling as HTMLTextAreaElement;
    const answer = plain(b);
    const either = Array.from(group.children, plain).slice(0, Number(group.dataset.one));
    const before = line.value.trim();
    const other = either.includes(answer) && either.find((a) => stands(a).test(before));
    if (stands(answer).test(before)) line.value = before.replace(stands(answer), '').replace(new RegExp(`^${COMMA}\\s*`), '');
    else if (other) line.value = before.replace(stands(other), (_, comma: string) => comma + answer);
    else line.value = (either.includes(answer) ? [answer, before] : [before, answer]).filter(Boolean).join(group.dataset.and);
    keep(line);
  });
  // One line to an answer: Enter goes on to the next one. While Chinese is being typed it belongs to the keyboard.
  asks.addEventListener('keydown', (e) => {
    const at = lines.indexOf(e.target as HTMLTextAreaElement);
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || at < 0 || at === lines.length - 1) return;
    e.preventDefault();
    lines[at + 1].focus();
  });

  const copy = async () => {
    whole.value = text();
    whole.hidden = false;
    whole.focus({ preventScroll: true });
    whole.select();
    whole.setSelectionRange(0, whole.value.length);
    // In WeChat the new way may do nothing and say that all is well.
    const wechat = /MicroMessenger/i.test(navigator.userAgent);
    const done = (!wechat && navigator.clipboard && (await navigator.clipboard.writeText(whole.value).then(() => true, () => false))) || document.execCommand('copy');
    whole.hidden = done;
    return done;
  };
  const button = said.querySelector<HTMLElement>('.copy')!;
  button.addEventListener('click', async () => {
    if (!answered().length) return lines[0].focus();
    const done = await copy();
    if (done) button.focus({ preventScroll: true });
    tell(done ? said.dataset.copied : said.dataset.hand);
  });

  asks.addEventListener('submit', async (e) => {
    const query = lines.map((l) => encodeURIComponent(l.value)).join('');
    if (query.length > ROOM && !('long' in asks.dataset)) {
      e.preventDefault();
      const done = await copy();
      tell(done ? said.dataset.long : said.dataset.hand);
      asks.dataset.long = '';
      return;
    }
    // What is empty does not have to travel, and what is too long has been copied.
    for (const l of lines) l.disabled = !l.value.trim() || 'long' in asks.dataset;
    setTimeout(() => lines.forEach((l) => (l.disabled = false)), 100);
  });

  let sure = 0;
  wipe.addEventListener('click', () => {
    const word = wipe.textContent!;
    if (!sure) {
      wipe.textContent = wipe.dataset.sure!;
      sure = window.setTimeout(() => ((sure = 0), (wipe.textContent = word)), 4000);
      wipe.dataset.word = word;
      return;
    }
    clearTimeout(sure);
    sure = 0;
    wipe.textContent = wipe.dataset.word!;
    for (const l of lines) l.value = '';
    keep();
    lines[0].focus();
  });

  try {
    const before = JSON.parse(kept(key) ?? '{}') as Record<string, string>;
    for (const l of lines) l.value = before[l.name] ?? '';
  } catch {
    // somebody else wrote there
  }
  write();
}
