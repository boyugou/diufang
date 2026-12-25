import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { still } from '../game/world';
import { L } from '../i18n';
import { grown } from './grown';
import { across, Cell } from './kit';

/** A chapter is being read once its title is this close to the top; none is shorter. */
const LINE = 110;

/**
 * Knows which chapter of a long page is being read, and turns to another one. Where the pieces are short, the eye
 * follows them down the page: `share` says how far down it rests.
 */
export function useReading<P extends string>(first: P, share = 0) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(first);
  // The last chapters may be too short to reach the top, so one that was asked for counts
  // as read until somebody scrolls by hand.
  const asked = useRef(false);
  const byHand = () => void (asked.current = false);
  const parts = () => [...ref.current!.querySelectorAll<HTMLElement>('[data-part]')];

  const onScroll = () => {
    const box = ref.current;
    // A text that is still rolling when its page goes away reports once more.
    if (asked.current || !box) return;
    const line = box.getBoundingClientRect().top + Math.max(LINE, box.clientHeight * share) * grown;
    const end = box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
    const reached = box.scrollTop < 8 ? [] : parts().filter((p) => end || p.getBoundingClientRect().top <= line);
    setAt(reached.length ? (reached[reached.length - 1].dataset.part as P) : first);
  };
  const jump = (part: P) => {
    const box = ref.current!;
    const by = parts().find((p) => p.dataset.part === part)!.getBoundingClientRect().top - box.getBoundingClientRect().top;
    asked.current = true;
    setAt(part);
    // One pixel more hides the rule above the title, which would double the one above the page.
    box.scrollTo({ top: Math.ceil(box.scrollTop + by / grown) + 1, behavior: still() ? 'auto' : 'smooth' });
  };
  return { at, jump, page: { ref, onScroll, onWheel: byHand, onTouchMove: byHand, onPointerDown: byHand, onKeyDown: byHand } };
}

export function Chapters<P extends string>({ parts, at, onJump }: { parts: [part: P, label: string][]; at: P; onJump: (part: P) => void }) {
  return (
    <nav class="chapters" aria-label={L('章节', 'Chapters')} style={{ '--long': parts.reduce((n, [, label]) => n + across(label), 0) }}>
      {parts.map(([part, label]) => (
        <Cell key={part} aria-current={part === at || undefined} onClick={() => onJump(part)}>
          {label}
        </Cell>
      ))}
    </nav>
  );
}

export function Chapter({ part, title, aside, children }: { part: string; title: string; aside?: ComponentChildren; children: ComponentChildren }) {
  return (
    <section class="chapter" data-part={part}>
      <h2>{title}</h2>
      {aside}
      <div class="text">{children}</div>
    </section>
  );
}
