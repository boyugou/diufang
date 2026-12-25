import { useEffect, useState } from 'preact/hooks';
import { still } from '../game/world';
import { chosenLang, L, lang, type Lang } from '../i18n';
import { isSource, languageOf } from '../languages';
import { coming, inOrder, OFFERED, speak, theirs } from '../speak';
import { Icon } from './icons';
import { useEscape } from './keys';
import { Cell, Choices, IconCell, Item, Pop, Scroll } from './kit';
import { route } from './route';
import { toast } from './toast';

/** Says that a language could not be fetched. */
export const missed = (l: Lang) => toast(L('{language}没取下来，多半是网断了', '{language} did not arrive. The connection may be down', { language: languageOf(l).name }));
const pick = async (l: Lang) => {
  if (!(await speak(l))) missed(l);
};

/** Its own name for itself, in its own letters, and a screen reader says it the right way. */
const nameOf = (l: Lang) => (
  <span lang={languageOf(l).tag} class={isSource(l) ? undefined : 'own-name'}>
    {languageOf(l).name}
  </span>
);

/** How many of them stand below each other in two, three or five columns. The page takes what it has room for. */
const BELOW = Object.fromEntries(Object.entries({ '--two': 2, '--three': 3, '--five': 5 }).map(([name, columns]) => [name, Math.ceil(OFFERED.length / columns)]));

/** All of them, one column after the other. A line ends those that the browser asks for. */
function All({ onPick }: { onPick: (l: Lang) => void }) {
  const { first, others } = inOrder(navigator.languages ?? []);
  return (
    <Choices label={L('语言', 'Language')} class="speech" style={BELOW}>
      {[...first, ...others].map((l, i) => (
        <Cell key={l} class={i === first.length - 1 ? 'asked' : ''} role="option" aria-selected={l === (coming.value ?? lang.value)} onClick={() => (onPick(l), void pick(l))}>
          {nameOf(l)}
        </Cell>
      ))}
    </Choices>
  );
}

/** On the title page: one tap to the language that a visitor most likely wants, and a list of all. */
export function Tongues() {
  const [open, setOpen] = useState(false);
  // Whoever is there already gets the way back.
  const likely = [theirs(navigator.languages ?? []), 'zh' as const, 'en' as const].find((l) => l && l !== lang.value)!;
  const next = coming.value;
  const shut = () => setOpen(false);
  return (
    <div class="tongues">
      <button type="button" class="tag-button" data-busy={next === likely || undefined} onClick={() => void pick(likely)}>
        {nameOf(likely)}
      </button>
      <IconCell icon="tongues" label={L('语言', 'Language')} aria-expanded={open} data-busy={(next && next !== likely) || undefined} onClick={() => setOpen(true)} />
      {open && (
        <Pop class="form" onAway={shut}>
          <Scroll>
            <All onPick={shut} />
          </Scroll>
        </Pop>
      )}
    </div>
  );
}

/** Whoever comes through a link does not see the title page, and may read neither the page they get nor the way out of it. */
export function ask() {
  const likely = theirs(navigator.languages ?? []) ?? 'en';
  if (chosenLang() || likely === lang.value || route.value.page === 'home') return;
  // In both ways to write it, because nobody knows yet which one they read.
  toast('丢方 Diufang', { label: nameOf(likely), run: () => void pick(likely) }, 20_000);
}

/** In the settings: the one that is on, and all of them below it when asked for. */
export function TonguePick() {
  const [open, setOpen] = useState(false);
  const shut = () => setOpen(false);
  useEscape(shut, open);
  // On a small screen the list would open below the edge.
  useEffect(() => void document.querySelector('.group .speech')?.scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' }), [open]);
  const now = coming.value ?? lang.value;
  return (
    <>
      <Item
        class="tongue"
        title={
          <>
            <span class="sr">{L('语言', 'Language')} </span>
            {nameOf(now)}
          </>
        }
        end={<Icon name="tongues" size={24} />}
        aria-expanded={open}
        data-busy={now !== lang.value || undefined}
        onClick={() => setOpen(!open)}
      />
      {open && <All onPick={shut} />}
    </>
  );
}
