import { toChildArray, type ButtonHTMLAttributes, type ComponentChildren, type HTMLAttributes, type Ref, type VNode } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { dense, L, rtl } from '../i18n';
import { Icon, type IconName } from './icons';
import { arrow, useEscape, useFocus, walk } from './keys';
import { hush } from './toast';

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'icon' | 'class'> & { children?: ComponentChildren; class?: string };

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** How many letters of a text stand side by side. Marks above and below them take no room, nor do signs that nobody sees. */
export const across = (text: string) => text.replace(/[\p{Mn}\p{Cf}]/gu, '').length;

/** Thai has no spaces between its words. A browser knows them all the same, but the older ones do not tell. */
const thai = 'Segmenter' in Intl ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
function apiece(word: string): string[] {
  if (!thai || !/[\u0e00-\u0e7f]/.test(word)) return [word];
  // The sign that holds a name together does so here as well.
  const cuts = [...thai.segment(word)].map((s) => s.index).filter((i) => i && word[i] !== '\u2060' && word[i - 1] !== '\u2060');
  return [0, ...cuts].map((from, i) => word.slice(from, cuts[i]));
}
/**
 * The words of a label, each with what stands behind it: between two of them a line may end. A hyphen is where one ends,
 * unless the sign after it says that it goes on, as in Wi-Fi. Chinese and Japanese labels break only at the sign for a
 * space of no width.
 */
export const wordsOf = (label: string): string[] => (dense() ? label.split('\u200b') : (label.match(/(?:[^\s\u00ad-]|-\u2060)+(?:[\s\u00ad]|-(?!\u2060))*/g) ?? []).flatMap(apiece));

/**
 * How many letters of a label have to stay on one line. A word does not break, so in a narrow field this decides how
 * large the label can be: see `--long` in ui.css. Small print below the label does not count.
 */
export const together = (label: ComponentChildren): number => {
  if (typeof label === 'string') return Math.max(1, ...wordsOf(label).map((word) => across(word.replace(/[\s-]+$/, ''))));
  if (Array.isArray(label)) return Math.max(1, ...label.map(together));
  const { type, props } = (label || {}) as Partial<VNode<{ children?: ComponentChildren }>>;
  return props && type !== 'small' ? together(props.children) : 1;
};

/** The place of something on a line that is followed as one reads. */
export const fromStart = (at: string) => (rtl() ? { right: at } : { left: at });
/** Buttons that wind a game back and on. Time runs from left to right in every language, as in all players of films and on the thread of the review. */
export const InTime = ({ children }: { children: ComponentChildren }) => <>{rtl() ? toChildArray(children).reverse() : children}</>;

/** A sheet of black rubbing on its margin of paper. */
export function Plaque({ class: c, children, ...rest }: Omit<HTMLAttributes<HTMLDivElement>, 'class'> & { class?: string; children?: ComponentChildren }) {
  return (
    <div class={cx('plaque', c)} {...rest}>
      {children}
    </div>
  );
}

/** The one action that matters most on a page, printed in magenta. */
export function Seal({ class: c, children, ...rest }: ButtonProps) {
  return (
    <button type="button" class={cx('seal', c)} data-sound="stamp" style={{ '--long': together(children) }} {...rest}>
      <span>{children}</span>
    </button>
  );
}

/** The same where it leads out of the app. */
export const SealLink = ({ href, children }: { href: string; children: ComponentChildren }) => (
  <a class="seal" data-sound="stamp" style={{ '--long': together(children) }} href={href} target="_blank" rel="noopener">
    <span>{children}</span>
  </a>
);

/** A field of a rubbing that can be pressed. */
export function Cell({ class: c, children, ...rest }: ButtonProps) {
  return (
    <button type="button" class={cx('cell', c)} style={{ '--long': together(children) }} {...rest}>
      {children}
    </button>
  );
}

export function IconCell({ icon, label, class: c, size, ...rest }: ButtonProps & { icon: IconName; label: string; size?: number }) {
  return (
    <button type="button" class={cx('cell icon-cell', c)} aria-label={label} title={label} {...rest}>
      <Icon name={icon} size={size} />
    </button>
  );
}

/**
 * An action in a bar: an icon with its name below. `says` is what is read aloud, where the name alone
 * is too short, and `letter` the key that does the same.
 */
export function Act({ icon, name, says = name, letter, ...rest }: ButtonProps & { icon: IconName; name: string; says?: string; letter?: string }) {
  return (
    <button type="button" class="cell act" aria-label={says} title={letter ? `${says} (${letter})` : says} aria-keyshortcuts={letter} {...rest}>
      <Icon name={icon} />
      <span style={{ '--long': across(name) - 0.6 * (name.split(' ').length - 1) }}>{name}</span>
    </button>
  );
}

/** Something that cannot be taken back: it asks once more in its own place. A nervous double tap counts as one press. */
export function Sure({ ask, onSure, children, ...rest }: Omit<ButtonProps, 'onClick'> & { ask: string; onSure: () => void }) {
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (!asked) return;
    const t = setTimeout(() => setAsked(0), 6000);
    return () => clearTimeout(t);
  }, [asked]);
  const press = () => {
    if (!asked) setAsked(performance.now());
    else if (performance.now() - asked > 450) onSure();
  };
  return (
    <Cell {...rest} data-warn={!!asked || undefined} onClick={press}>
      {asked ? ask : children}
    </Cell>
  );
}

/** A short list of things to do. A press beside it puts it away and does nothing else. */
export function Pop({ onAway, class: c, children }: { onAway: () => void; class?: string; children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(hush, []);
  useEscape(onAway);
  useFocus(box);
  return (
    <>
      <div class="away" onClick={onAway} />
      <div class={cx('plaque menu-pop', c)} ref={box} onKeyDown={walk}>
        {children}
      </div>
    </>
  );
}

/** A list to choose one from, open below what it changes. */
export function Choices({ label, class: c, style, children }: { label: string; class?: string; style?: Record<string, number>; children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  useFocus(box, '[aria-selected=true]');
  return (
    <div class={cx('items', c)} style={style} ref={box} role="listbox" aria-label={label} onKeyDown={walk}>
      {children}
    </div>
  );
}

export interface Option<T> {
  value: T;
  label: ComponentChildren;
  /** read aloud instead of the label */
  name?: string;
  class?: string;
}

/** Pick one of several: the chosen field is the one the ink left white. */
export function Pick<T extends string | number>({
  label,
  value,
  options,
  onPick,
  cols,
  class: c,
}: {
  label: string;
  value: T;
  options: Option<T>[];
  onPick: (v: T) => void;
  cols?: number;
  class?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const step = (e: KeyboardEvent) => {
    const by = arrow(e.key, cols ?? 1);
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    const n = options.length;
    const i = (((options.findIndex((o) => o.value === value) + by) % n) + n) % n;
    onPick(options[i].value);
    (box.current?.children[i] as HTMLElement).focus();
  };
  return (
    <div ref={box} class={cx('pick', c)} role="radiogroup" aria-label={label} style={{ '--cols': cols ?? options.length, '--long': together(options.map((o) => o.label)) }} onKeyDown={step}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          class={cx('cell', o.class)}
          aria-checked={o.value === value}
          aria-label={o.name}
          tabIndex={o.value === value ? 0 : -1}
          onClick={() => onPick(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** On or off: a pebble in a groove. */
export function Switch({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" class="row switch" role="switch" aria-checked={value} onClick={() => onChange(!value)}>
      <span class="row-text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <span class="groove">
        <i class="pebble" />
      </span>
    </button>
  );
}

/** Goes up and down one by one. Holding a button down runs on, and faster and faster. */
export function Steps({ can, onStep, children }: { can: (by: 1 | -1) => boolean; onStep: (by: 1 | -1) => void; children: ComponentChildren }) {
  const latest = useRef({ can, onStep });
  latest.current = { can, onStep };
  const timer = useRef(0);
  const ran = useRef(false);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  const step = (by: 1 | -1) => {
    const on = latest.current.can(by);
    if (on) latest.current.onStep(by);
    return on;
  };
  const hold = (by: 1 | -1, wait: number) => {
    stop();
    timer.current = window.setTimeout(() => {
      ran.current = true;
      if (step(by)) hold(by, Math.max(30, Math.min(90, wait - 2)));
    }, wait);
  };
  const button = (by: 1 | -1) => (
    <IconCell
      icon={by > 0 ? 'plus' : 'minus'}
      size={18}
      label={by > 0 ? L('加', 'More') : L('减', 'Less')}
      disabled={!can(by)}
      // Letting go after a long press is no further step. Keys and screen readers click without a press (detail 0).
      onClick={(e) => (!e.detail || !ran.current) && step(by)}
      onPointerDown={() => {
        ran.current = false;
        hold(by, 420);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
    />
  );
  return (
    <span class="steps">
      {button(-1)}
      <output>{children}</output>
      {button(1)}
    </span>
  );
}

/** A groove along which a pebble can be pushed, from 0 to 1. */
export function Track({ label, value, step = 0.05, onChange, onDone }: { label?: string; value: number; step?: number; onChange: (v: number) => void; onDone?: () => void }) {
  /** what it stood at before a finger came down, and whether that finger only wanted to scroll */
  const held = useRef({ value, scrolls: false });
  return (
    <span class="track" style={{ '--k': value }}>
      <input
        type="range"
        aria-label={label}
        min="0"
        max="1"
        step={step}
        value={value}
        onPointerDown={() => (held.current = { value, scrolls: false })}
        onPointerCancel={() => {
          held.current.scrolls = true;
          onChange(held.current.value);
        }}
        onInput={(e) => onChange(+e.currentTarget.value)}
        onChange={() => held.current.scrolls || onDone?.()}
      />
      <i class="pebble" />
    </span>
  );
}

export function Slider({ label, ...track }: { label: string; value: number; onChange: (v: number) => void; onDone?: () => void }) {
  return (
    <label class="row slider">
      <span class="row-text">{label}</span>
      <Track {...track} />
    </label>
  );
}

/** What the player has written about something, in red ink. Between two lines, phrases of up to ten characters stay whole. */
export const Written = ({ text }: { text: string }) => <q dir="auto" data-short={!/[^\s\p{P}]{11}/u.test(text) || undefined}>{text}</q>;

/** Something to write on: a line carved under the text. With `lines` it is a sheet for longer text. */
export function Field({
  label,
  value,
  onChange,
  onEnter,
  lines,
  placeholder,
  maxLength,
  readOnly,
}: {
  label: string;
  value: string;
  onChange?: (v: string) => void;
  onEnter?: () => void;
  lines?: number;
  placeholder?: string;
  maxLength?: number;
  readOnly?: boolean;
}) {
  return (
    <label class="field">
      <span>{label}</span>
      {lines ? (
        <textarea rows={lines} dir={value ? 'auto' : undefined} value={value} spellcheck={false} placeholder={placeholder} readOnly={readOnly} onInput={(e) => onChange?.(e.currentTarget.value)} />
      ) : (
        <input
          type="text"
          // In whatever direction somebody writes. As long as nothing stands there, in that of the page.
          dir={value ? 'auto' : undefined}
          value={value}
          spellcheck={false}
          autocomplete="off"
          placeholder={placeholder}
          maxLength={maxLength}
          readOnly={readOnly}
          onInput={(e) => onChange?.(e.currentTarget.value)}
          // While a Chinese word is being spelled, the key only ends the spelling. Safari says so by the number of the key alone.
          onKeyDown={(e) => {
            if (!onEnter || e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
            // Or else it would also press whatever the focus goes to.
            e.preventDefault();
            onEnter();
          }}
        />
      )}
    </label>
  );
}

/** A full-width field in a list: a picture, a title with a line below, and something at the end. */
export function Item({ image, title, sub, end, class: c, ...rest }: Omit<ButtonProps, 'title'> & { image?: ComponentChildren; title: ComponentChildren; sub?: ComponentChildren; end?: ComponentChildren }) {
  return (
    <button type="button" class={cx('cell item', c)} {...rest}>
      {image}
      <span class="two">
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </span>
      {end !== undefined && <span class="end">{end}</span>}
    </button>
  );
}

/** What can be scrolled on a page. As long as it goes on below its lower edge, it fades out there over a small arrow. */
export function Scroll({ class: c, children, ...rest }: { class?: string; ref?: Ref<HTMLDivElement> } & Omit<HTMLAttributes<HTMLDivElement>, 'class'>) {
  const end = useRef<HTMLElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => setMore(!e.isIntersecting), { root: end.current!.parentElement });
    watch.observe(end.current!);
    return () => watch.disconnect();
  }, []);
  return (
    <>
      <div class={cx('scroll', c)} tabIndex={-1} {...rest}>
        {children}
        <i class="lowest" ref={end} />
      </div>
      <div class="below" data-on={more || undefined} aria-hidden="true">
        <Icon name="down" size={18} />
      </div>
    </>
  );
}

/** A page of the app: a tall rubbing at the side of the scene, or a sheet from below on a phone. */
export function Panel({
  title,
  onClose,
  back,
  children,
  foot,
  class: c,
  'data-inset': inset,
}: {
  title: string;
  onClose: () => void;
  back?: boolean;
  children: ComponentChildren;
  foot?: ComponentChildren;
  class?: string;
  'data-inset'?: string;
}) {
  useEscape(onClose);
  return (
    <section class={cx('panel plaque', c)} aria-label={title} data-inset={inset}>
      <header>
        <h1>{title}</h1>
        <IconCell icon={back ? 'back' : 'close'} label={back ? L('返回', 'Back') : L('关上', 'Close')} onClick={onClose} />
      </header>
      <Scroll>{children}</Scroll>
      {foot && <footer>{foot}</footer>}
    </section>
  );
}

export function Group({ title, children, class: c, box }: { title: string; children: ComponentChildren; class?: string; box?: Ref<HTMLElement> }) {
  return (
    <section class={cx('group', c)} ref={box}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
