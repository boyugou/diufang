import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { L } from '../i18n';
import { Cell, Field, Plaque } from './kit';

interface Message {
  text: string;
  action?: { label: ComponentChildren; run: () => void };
  /** what the player has to copy by hand */
  copy?: string;
}
const shown = signal<(Message & { id: number }) | null>(null);
let timer = 0;

/** Says something in passing: what was copied, or what was deleted and can be brought back. Returns how to take it back. */
export function toast(text: string, action?: Message['action'], ms = action ? 6000 : 2600) {
  clearTimeout(timer);
  const mine = { text, action, id: Date.now() };
  const gone = () => void (shown.value === mine && (shown.value = null));
  shown.value = mine;
  timer = window.setTimeout(gone, ms);
  return gone;
}

/** Whether something is being said, so that what can wait does. */
export const speaking = () => !!shown.value;

/** For a browser that lets no page copy anything: the text lies there selected until the player is done with it. */
export function byHand(copy: string) {
  clearTimeout(timer);
  const text = L('这搭不让直接拷。按住下面的字，全选，再拷走', 'Copying is not allowed here. Hold the text below, select all of it, and copy it');
  shown.value = { text, copy, action: { label: L('拷好了', 'Done'), run: () => {} }, id: Date.now() };
}

function Selected({ text, label }: { text: string; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sheet = box.current!.querySelector('textarea')!;
    sheet.focus();
    sheet.setSelectionRange(0, text.length);
  }, []);
  return (
    <div ref={box}>
      <Field label={label} lines={3} value={text} readOnly />
    </div>
  );
}

/** Makes room for something that opens in the same place. What can still be undone stays. */
export function hush() {
  if (!shown.value?.action) shown.value = null;
}

export function Toasts() {
  const m = shown.value;
  return (
    <div class="toasts" aria-live="polite">
      {m && (
        <Plaque key={m.id} class={m.copy ? 'toast by-hand' : 'toast'}>
          {m.copy ? <Selected text={m.copy} label={m.text} /> : <span>{m.text}</span>}
          {m.action && (
            <Cell
              onClick={() => {
                m.action!.run();
                shown.value = null;
              }}
            >
              {m.action.label}
            </Cell>
          )}
        </Plaque>
      )}
    </div>
  );
}
