import { effect } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { audio } from '../audio';
import { still, table } from '../game/world';
import { L } from '../i18n';
import { useWayOut } from './keys';
import { IconCell, Plaque, Written } from './kit';

/**
 * The frame of every page that happens on the board: plaques along the top, and the
 * prompt with whatever belongs to it at the bottom. The board is shown in the space between.
 */
export function Hud({ top, children }: { top: ComponentChildren; children: ComponentChildren }) {
  return (
    <>
      <div class="hud-top" data-inset="top">
        {top}
      </div>
      <div class="hud-bottom" data-inset="bottom">
        {children}
      </div>
    </>
  );
}

/** What this is and how to leave it, at the top left. `narrow`: a broad board leaves little room beside it. */
export function TitleTag({ onBack, narrow, ...rest }: Parameters<typeof Heading>[0] & { onBack: () => void; narrow?: boolean }) {
  useWayOut(onBack);
  return (
    <Plaque class="tag title-tag" data-inset="upper" data-side="far" data-narrow={narrow || undefined}>
      <IconCell icon="back" label={L('返回', 'Back')} onClick={onBack} />
      <Heading {...rest} />
    </Plaque>
  );
}
/** `written`: what the player has written about it, which stands there in red ink. */
export const Heading = ({ title, sub, written }: { title: string; sub?: ComponentChildren; written?: string }) => (
  <span class="two">
    <h1>{title}</h1>
    {sub && <small>{typeof sub === 'string' && sub.includes(DOT) ? <Parts of={sub.split(DOT)} /> : sub}</small>}
    {written && <Written text={written} />}
  </span>
);

/**
 * The big line. It gives way a little when there is no room, so that no single character lands on
 * a second line and the bar keeps its height; only what is far too long breaks in two.
 */
export function Big({ text }: { text: string }) {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const line = box.current!.firstElementChild as HTMLElement;
    const fit = () => {
      line.style.cssText = '';
      const room = box.current!.clientWidth / line.scrollWidth;
      if (room >= 1) return;
      const two = room < 0.7;
      line.style.cssText = `font-size: ${two ? Math.min(0.86, room * 1.86) : room * 0.995}em; ${two ? 'white-space: normal; text-wrap: balance' : ''}`;
    };
    fit();
    void document.fonts.ready.then(() => box.current && fit());
    const watch = new ResizeObserver(fit);
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <strong ref={box}>
      <b>{text}</b>
    </strong>
  );
}

const DOT = ' · ';

/** Short remarks with a dot between them. Each stays whole when the line has to break, and a dot is never left at an end. */
function Parts({ of }: { of: string[] }) {
  return (
    <span class="parts">
      <span>
        {of.map((s) => (
          <i>{s}</i>
        ))}
      </span>
    </span>
  );
}

/** Where the board waits for an answer, whoever presses it is shown where the answers are: they nod. */
export function useNod(on = true) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!on) return;
    let seen = table.vain.value;
    return effect(() => {
      if (table.vain.value === seen) return;
      seen = table.vain.value;
      audio.play('refuse');
      box.current?.animate(still() ? { opacity: [1, 0.35, 1] } : { transform: ['none', 'translateY(-6px)', 'none', 'translateY(-2px)', 'none'] }, { duration: 380, easing: 'ease-out' });
    });
  }, [on]);
  return box;
}

/** One big line that says what is going on, a small one that explains it, and room for actions. */
export function PromptBar({
  big,
  small,
  room,
  warn,
  waits,
  above,
  children,
  nods,
  class: c = '',
}: {
  big: string;
  small?: ComponentChildren;
  /** a line that is not shown, but has its place kept */
  room?: string;
  warn?: boolean;
  /** The words ask for another tap, and are as good a place for it as the board. */
  waits?: boolean;
  /** drawn on the upper edge, such as the balance thread */
  above?: ComponentChildren;
  children?: ComponentChildren;
  /** the actions are answers, and until there is one nothing can be done on the board */
  nods?: boolean;
  class?: string;
}) {
  const acts = useNod(!!nods);
  const line = (text: ComponentChildren) => (typeof text === 'string' && text.includes(DOT) ? <Parts of={text.split(DOT)} /> : <span>{text || ' '}</span>);
  return (
    <Plaque class={`bar ${c}`}>
      {above}
      <div class="prompt" data-warn={warn || undefined} data-waits={waits || undefined} role="status">
        <Big key={big} text={big} />
        <div class="small">
          {line(small)}
          {room && (
            <div class="room" aria-hidden="true">
              {line(room)}
            </div>
          )}
        </div>
        {waits && <button type="button" class="meant" aria-label={big} onClick={() => table.mean()} />}
      </div>
      {children && (
        <div class="acts" ref={acts}>
          {children}
        </div>
      )}
    </Plaque>
  );
}

/**
 * Who is ahead: a red knot on a thread between a piece of either side. It lies nearer to the one
 * that is doing better: the higher `share` (0 to 1, null unknown), the nearer to the second.
 */
export function Thread({ share, label, ends }: { share: number | null; label: string; ends: string[] }) {
  return (
    <div class="thread" role="img" aria-label={label} title={label} style={{ '--k': share ?? 0.5 }} data-unknown={share === null || undefined}>
      {ends.map((src) => (
        <img key={src} src={src} alt="" />
      ))}
      <i />
    </div>
  );
}
