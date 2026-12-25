import { useState } from 'preact/hooks';
import { L, lang, type Lang } from '../i18n';
import { languageOf } from '../languages';
import { coming, OFFERED, speak, theirs } from '../speak';
import { Cell, Choices, IconCell, Pick, Pop } from './kit';
import { toast } from './toast';

/** Says that a language could not be fetched. */
export const missed = (l: Lang) => toast(L('{language}没取下来，多半是网断了', '{language} did not arrive. The connection may be down', { language: languageOf(l).name }));
const pick = async (l: Lang) => {
  if (!(await speak(l))) missed(l);
};

/** Its own name for itself, which a screen reader then says the right way. */
const nameOf = (l: Lang) => <span lang={languageOf(l).tag}>{languageOf(l).name}</span>;

/** On the title page: one tap to the language that a visitor most likely wants, and a list of all. */
export function Tongues() {
  const [open, setOpen] = useState(false);
  // Whoever is there already gets the way back.
  const likely = [theirs(navigator.languages ?? []), 'zh' as const, 'en' as const].find((l) => l && l !== lang.value)!;
  const next = coming.value;
  return (
    <div class="tongues" data-cols={Math.ceil(OFFERED.length / 7)}>
      <button type="button" class="tag-button" data-busy={next === likely || undefined} onClick={() => void pick(likely)}>
        {nameOf(likely)}
      </button>
      {OFFERED.length > 2 && <IconCell icon="tongues" label={L('语言', 'Language')} aria-expanded={open} data-busy={(next && next !== likely) || undefined} onClick={() => setOpen(true)} />}
      {open && (
        <Pop class="speech" onAway={() => setOpen(false)}>
          <Choices label={L('语言', 'Language')}>
            {OFFERED.map((l) => (
              <Cell
                key={l}
                role="option"
                aria-selected={l === (next ?? lang.value)}
                onClick={() => {
                  setOpen(false);
                  void pick(l);
                }}
              >
                {nameOf(l)}
              </Cell>
            ))}
          </Choices>
        </Pop>
      )}
    </div>
  );
}

/** The same in the settings. */
export const TonguePick = () => (
  <Pick class="speech" label={L('语言', 'Language')} value={coming.value ?? lang.value} cols={OFFERED.length > 4 ? 3 : OFFERED.length} options={OFFERED.map((l) => ({ value: l, label: nameOf(l) }))} onPick={(l) => void pick(l)} />
);
