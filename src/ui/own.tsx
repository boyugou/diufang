import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { audio } from '../audio';
import { familiar, fieldsOf, isOwn, LEAST, MOST, paired, parted, tidy, type Field, type Part } from '../content/own';
import { describeRule } from '../content/rules';
import { encodeRule, netFor, PRESETS, type RuleSpec } from '../engine/rules';
import type { Chapter as Scene } from '../game/demo';
import { challenge } from '../game/friend';
import { choice } from '../game/store';
import { setupFrom, startMatch } from '../game/world';
import { L, tr } from '../i18n';
import { useView } from './app';
import { MiniBoard, ShapeBoard } from './board';
import { Chapter, Chapters, useReading } from './book';
import { useEscape } from './keys';
import { Choices, IconCell, Item, Pick, Scroll, Seal, Switch, Track } from './kit';
import { back, go, later } from './route';
import { hush, show } from './show';
import { toast } from './toast';
import { presetText, ruleName, size } from './words';

const PARTS: Part[] = ['board', 'place', 'form', 'take', 'press', 'move', 'end'];

/** What the editor starts from, as long as nothing has been changed. */
let from: RuleSpec | null = null;
export function edit(rule: RuleSpec) {
  from = rule;
  go('rules', 'edit');
}

export const equal = (a: RuleSpec, b: RuleSpec) => encodeRule(a).join() === encodeRule(b).join();

/** Makes a set the player's own. If there was another one, it can be had back; then `restored` is called. */
export function adopt(own: RuleSpec, restored?: (own: RuleSpec) => void) {
  const before = choice.value;
  choice.value = { ...before, ruleId: 'own', own };
  if (!isOwn(before.own) || equal(before.own, own)) return;
  toast(L('你原先定的那一套换掉了', 'Your earlier rules were replaced'), {
    label: L('拿回来', 'Bring them back'),
    run: () => {
      choice.value = { ...choice.value, own: before.own };
      restored?.(before.own);
    },
  });
}

/** Every set there is, with the player's own at the end. */
export function RuleList({ now, onPick }: { now: string; onPick: (id: string) => void }) {
  const { own } = choice.value;
  const mine = isOwn(own);
  return (
    <Choices label={L('规矩', 'Rules')}>
      {PRESETS.map((p) => (
        <Item
          key={p.id}
          role="option"
          aria-selected={p.id === now}
          image={<MiniBoard rule={p.engine} />}
          title={ruleName(p.id)}
          sub={presetText(p, 'brief')}
          onClick={() => onPick(p.id)}
        />
      ))}
      <Item
        role="option"
        aria-selected={now === 'own'}
        image={<MiniBoard rule={own} />}
        title={ruleName('own')}
        sub={mine ? size(own) : L('照你们那搭的下法，自己定一套', 'Set down the way you play at home')}
        onClick={() => (mine ? onPick('own') : edit(own))}
      />
    </Choices>
  );
}

/** Rules to make one's own: the same chapters as the written ones, with everything in them within reach. */
export function Editor({ ours }: { ours: boolean }) {
  useView('game');
  useEscape(back);
  const [wish, setWish] = useState(from ?? choice.value.own);
  const [changed, setChanged] = useState(false);
  const rule = useMemo(() => tidy(wish), [wish]);
  const fields = fieldsOf(wish);
  const sections = describeRule(rule);
  const { at, jump, page } = useReading<Part>('board');

  // The ground shows the chapter that is being read, or what the last change is about.
  const [scene, setScene] = useState<{ chapter: Scene; one?: number }>({ chapter: 'fresh' });
  useEffect(() => setScene({ chapter: at === 'board' ? 'fresh' : at }), [at]);
  useEffect(() => {
    if (!ours) return;
    return later('rules', () => void show(rule, scene.chapter, scene.one), 320);
  }, [ours, rule, scene]);

  const change = (f: Field, v: number) => {
    if (v === f.value) return;
    const next = f.set(v);
    const own = tidy(next);
    setWish(next);
    setChanged(true);
    if (from && !equal(from, choice.value.own)) adopt(own, setWish);
    else choice.value = { ...choice.value, ruleId: 'own', own };
    from = null;
    if (!f.shape) return setScene({ chapter: f.part === 'board' ? 'fresh' : f.part });
    const shapes = describeRule(own).find((s) => s.id === 'form')!.shapes!;
    const same = shapes.findIndex((s) => s.cells.join() === f.shape!.cells.join());
    const like = shapes.findIndex((s) => s.kind === f.shape!.kind);
    setScene({ chapter: 'form', one: Math.max(0, same < 0 ? like : same) });
  };

  const play = () => {
    hush();
    choice.value = { ...choice.value, own: rule, ruleId: isOwn(rule) ? 'own' : netFor(rule)!.id };
    if (choice.value.opponent === 'friend') return challenge();
    startMatch(setupFrom());
    go('game', undefined, true);
  };

  const names: Record<Part, string> = {
    board: L('棋盘', 'Board'),
    place: L('丢子', 'Place'),
    form: L('成形', 'Shapes'),
    take: L('掐子', 'Pinch'),
    press: L('逼子', 'Exchange'),
    move: L('走子', 'Move'),
    end: L('输赢', 'End'),
  };
  const name = ruleName('own');
  return (
    <section class="panel plaque rules own" aria-label={name} data-inset="right" data-changed={changed || undefined}>
      <header>
        <h1>{name}</h1>
        <IconCell icon="back" label={L('返回', 'Back')} onClick={back} />
      </header>
      <Chapters parts={PARTS.map((p) => [p, names[p]])} at={at} onJump={jump} />
      <Scroll class="book" {...page} tabIndex={0} role="region" aria-label={name}>
        {PARTS.map((part) => {
          const section = sections.find((s) => s.id === part);
          return (
            <Chapter key={part} part={part} title={section ? tr(section.title) : L('棋盘', 'The board')}>
              {fields
                .filter((f) => f.part === part)
                .map((f) => (
                  <Control key={f.id} f={f} rule={rule} onSet={(v) => change(f, v)} />
                ))}
              {section && (
                <div class="written">
                  {section.lines.map((l) => (
                    <p key={tr(l)}>{tr(l)}</p>
                  ))}
                </div>
              )}
            </Chapter>
          );
        })}
      </Scroll>
      <footer>
        <p class="about">{tr(familiar(rule))}</p>
        <Seal onClick={play}>{L('就这么下', 'Play these rules')}</Seal>
      </footer>
    </section>
  );
}

function Control({ f, rule, onSet }: { f: Field; rule: RuleSpec; onSet: (v: number) => void }) {
  const label = tr(f.label);
  const hint = f.hint && tr(f.hint);
  switch (f.kind) {
    case 'size':
      return <Lattice f={f} rule={rule} onSet={onSet} />;
    case 'switch':
      return <Switch label={label} hint={hint} value={!!f.value} onChange={(v) => onSet(+v)} />;
    case 'count':
      return <Counter label={label} hint={hint} f={f} onSet={onSet} image={f.shape && <ShapeBoard rule={rule} size={46} points={f.shape.cells} />} />;
    case 'pick':
      return (
        <div class="ask">
          <p>{label}</p>
          <Pick label={label} value={f.value} cols={f.values.length > 3 ? 2 : undefined} onPick={onSet} options={f.values.map((v) => ({ value: v, label: tr(f.text(v)) }))} />
          {f.note && <p class="about">{tr(f.note(f.value))}</p>}
        </div>
      );
  }
}

/** More values than anybody wants to step through. */
const MANY = 40;

/** Steps through the values that make sense. Holding a button down runs on, and where there are many of them a pebble goes all the way in one move. */
function Counter({ f, label, hint, image, onSet }: { f: Field; label: string; hint?: string; image?: ComponentChildren; onSet: (v: number) => void }) {
  const i = f.values.indexOf(f.value);
  const next = useRef<(by: number) => boolean>(() => false);
  next.current = (by) => {
    const on = i + by in f.values;
    if (on) onSet(f.values[i + by]);
    return on;
  };
  const timer = useRef(0);
  const ran = useRef(false);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  const hold = (by: number, wait: number) => {
    stop();
    timer.current = window.setTimeout(() => {
      ran.current = true;
      if (next.current(by)) hold(by, 90);
    }, wait);
  };
  const button = (by: 1 | -1) => (
    <IconCell
      icon={by > 0 ? 'plus' : 'minus'}
      size={18}
      label={by > 0 ? L('加', 'More') : L('减', 'Less')}
      disabled={!(i + by in f.values)}
      // Letting go after a long press is no further step. Keys and screen readers click without a press (detail 0).
      onClick={(e) => (!e.detail || !ran.current) && next.current(by)}
      onPointerDown={() => {
        ran.current = false;
        hold(by, 420);
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
    />
  );
  const last = f.values.length - 1;
  return (
    <div class="row stepper" role="group" aria-label={label} data-long={last >= MANY || undefined}>
      {image}
      <span class="row-text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <span class="steps">
        {button(-1)}
        <output>{tr(f.text(f.value))}</output>
        {button(1)}
      </span>
      {last >= MANY && <Track label={label} value={i / last} step={1 / last} onChange={(k) => onSet(f.values[Math.round(k * last)])} />}
    </div>
  );
}

/** The size of the board, chosen by dragging its corner over the largest one there is. */
function Lattice({ f, rule, onSet }: { f: Field; rule: RuleSpec; onSet: (v: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [cols, rows] = parted(f.value);
  const within = (n: number) => Math.max(LEAST, Math.min(MOST, n));
  /** how far from its middle the stone was taken up */
  const grip = useRef([0, 0]);
  const reach = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const line = (d: number, whole: number) => within(Math.round((d / whole) * (MOST - 1)) + 1);
    const v = paired(line(e.clientX - grip.current[0] - r.left, r.width), line(e.clientY - grip.current[1] - r.top, r.height));
    if (v === f.value) return;
    audio.play('hover');
    onSet(v);
  };
  const step = (e: KeyboardEvent) => {
    const by = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (!by) return;
    e.preventDefault();
    const v = paired(within(cols + by[0]), within(rows + by[1]));
    onSet(v);
    box.current!.querySelector<HTMLElement>(`[data-v="${v}"]`)!.focus();
  };
  const grid = (w: number, h: number) => [...Array.from({ length: w }, (_, x) => `M${x} 0V${h - 1}`), ...Array.from({ length: h }, (_, y) => `M0 ${y}H${w - 1}`)].join('');
  const [x, y] = [(cols - 1) / 2, (rows - 1) / 2];
  /** how far along the whole lattice a line is */
  const along = (line: number) => (line - 1) / (MOST - 1);
  return (
    <div class="size">
      <div
        ref={box}
        class="lattice"
        role="radiogroup"
        aria-label={tr(f.label)}
        style={{ '--c': along(cols), '--r': along(rows), '--gaps': MOST - 1 }}
        onKeyDown={step}
        onPointerDown={(e) => {
          const stone = (e.target as Element).closest('.pebble');
          // A finger beside the stone may only want to scroll. If not, it presses the crossing under it like a button.
          if (e.pointerType !== 'mouse' && !stone) return;
          const s = stone?.getBoundingClientRect();
          grip.current = s ? [e.clientX - s.left - s.width / 2, e.clientY - s.top - s.height / 2] : [0, 0];
          box.current!.setPointerCapture(e.pointerId);
          reach(e);
        }}
        onPointerMove={(e) => box.current!.hasPointerCapture(e.pointerId) && reach(e)}
      >
        <svg viewBox={`0 0 ${MOST - 1} ${MOST - 1}`} aria-hidden="true">
          <path d={grid(MOST, MOST)} />
        </svg>
        <span class="sheet">
          <svg viewBox={`0 0 ${cols - 1} ${rows - 1}`} aria-hidden="true">
            <path d={grid(cols, rows) + (rule.palace ? `M${x - 1} ${y - 1}l2 2m0 -2l-2 2` : '')} />
          </svg>
        </span>
        {f.values.map((v) => {
          const [c, r] = parted(v);
          return (
            <button
              key={v}
              type="button"
              role="radio"
              data-v={v}
              aria-checked={v === f.value}
              aria-label={tr(f.text(v))}
              tabIndex={v === f.value ? 0 : -1}
              style={{ '--x': along(c), '--y': along(r) }}
              onClick={() => onSet(v)}
            />
          );
        })}
        <i class="pebble" />
      </div>
      <p>
        <b>{`${cols} × ${rows}`}</b>
        <span>{L('横{n}道', '{n} across', { n: rows })}</span>
        <span>{L('竖{n}道', '{n} down', { n: cols })}</span>
        <span>{L('{n}个点', '{n} points', { n: cols * rows })}</span>
      </p>
    </div>
  );
}
