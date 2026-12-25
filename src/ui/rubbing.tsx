import { useEffect, useRef, useState } from 'preact/hooks';
import { audio } from '../audio';
import { zhNumber } from '../content/say';
import { handheld } from '../device';
import type { Side } from '../engine/engine';
import { meIn } from '../game/book';
import { layout, replay, turnsOf } from '../game/notation';
import { records, settings, type GameRecord } from '../game/store';
import { desk, still } from '../game/world';
import { chinese, dateText, joint, L, lang, rtl, type Text } from '../i18n';
import { languageOf } from '../languages';
import { wechat } from '../wechat';
import { useView } from './app';
import { flat, HIGH, rub, WIDE, type Rubbing, type Subject } from './ink';
import { useEscape } from './keys';
import { Cell, IconCell, Plaque, Seal } from './kit';
import { download, fileName, setupOf, useGameCard } from './review';
import { back, up } from './route';
import './rubbing.css';
import { toast } from './toast';
import { called, ruleName } from './words';

// ---- what goes on the paper ----

/** In words on a Chinese stone, in figures everywhere else. */
const many = (n: number): Text => ({ zh: zhNumber(n), en: String(n), n, other: () => String(n) });

/** 丙午年十一月十五, the way an inscription is dated in China. Browsers know the old calendar; without it the usual one has to do. */
function dated(d: Date): string {
  if (lang.value !== 'zh') return dateText(d, { day: 'numeric', month: 'long', year: 'numeric' });
  const parts = new Intl.DateTimeFormat('zh-u-ca-chinese', { year: 'numeric', month: 'long', day: 'numeric' }).formatToParts(d);
  const part = (type: string) => parts.find((p) => (p.type as string) === type)?.value ?? '';
  const day = Number(part('day'));
  if (!/^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/.test(part('yearName')) || !day) return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  const tens = ['初', '十', '廿', '三'][Math.floor(day / 10)];
  const ones = '十一二三四五六七八九'[day % 10];
  return `${part('yearName')}年${part('month')}${day === 10 ? '初十' : day === 20 ? '二十' : tens + ones}`;
}

/** The last position as it lies on the ground, and what is written below it. */
function subject(g: GameRecord): Subject {
  const { rule } = g.setup;
  const turns = turnsOf(replay(desk, g)).length;
  const { actions } = layout(desk, g);
  let v = desk.view();
  const cells = Array.from(v.cells);
  for (const a of actions) {
    const { side } = v;
    if (!desk.apply(a)) break;
    v = desk.view();
    // The engine marks a dead stone, but not whose it was.
    v.cells.forEach((c, p) => (cells[p] = c !== 3 ? c : cells[p] > 2 ? cells[p] : 4 - side));
  }

  const { winner, how } = g.result;
  const { seats } = setupOf(g);
  const me = meIn(g);
  const [a, b] = me === null ? (winner === 1 ? [1, 0] : [0, 1]) : [me, 1 - me];
  // On a picture that stands alone, "this one" would point at nobody.
  const named = (s: number, nobody: string) => ({ ...called(seats, s as Side), ...(seats[s].kind === 'somebody' && { zh: nobody }) });
  const values = { who: named(a, '有人'), foe: named(b, '人') };
  const said =
    how === 'open'
      ? me === null
        ? L('{who}与{foe}对局，未终局', '{Who} and {foe}, unfinished', values)
        : L('与{foe}对局，未终局', 'Against {foe}, unfinished', values)
      : winner === 2
        ? me === null
          ? L('{who}与{foe}和一局', '{Who} and {foe}: a draw', values)
          : L('与{foe}和一局', 'A draw with {foe}', values)
        : winner !== a
          ? L('负{foe}一局', 'Lost to {foe}', values)
          : seats[b].kind === 'somebody'
            ? L('{who}胜一局', '{Who} won', values)
            : me === null
              ? L('{who}胜{foe}一局', '{Who} beat {foe}', values)
              : L('胜{foe}一局', 'Won against {foe}', values);
  const left = [v.stones[a], v.stones[b]];
  return {
    rule,
    cells,
    pieces: settings.value.pieces,
    seed: Math.floor(g.date / 1000) % 1e6,
    rtl: rtl(),
    high: Number(getComputedStyle(document.querySelector('.ui')!).getPropertyValue('--lines')) > 1.3,
    writing: [
      said,
      L('盘上剩{a}比{b}，走了{n}手', '{a, plural, one {# stone} other {# stones}} to {b} after {n, plural, one {# turn} other {# turns}}', { a: many(left[0]), b: many(left[1]), n: many(turns) }),
      // The heading is in Chinese, so that this is where others learn what the game is called.
      [!chinese() && (languageOf(lang.value).game ?? 'Diufang'), ruleName(g.setup.ruleId), dated(new Date(g.date))].filter(Boolean).join(' · '),
    ],
  };
}

// ---- the making of it ----

const SMALL = 0.7;

/** The pad goes over the paper row by row and the ink comes up under it; then the writing, then the seal. */
async function make(canvas: HTMLCanvasElement, { paper, ink, seal, rtl }: Rubbing, alive: () => boolean) {
  const [w, h] = [Math.round(WIDE * SMALL), Math.round(HIGH * SMALL)];
  /** how far from the left something is, by how far from where a line begins */
  const from = (x: number) => (rtl ? w - x : x);
  const [sheet, black, red] = await Promise.all([paper, ink, seal].map((c) => createImageBitmap(c)));
  const c = canvas.getContext('2d')!;
  const wet = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const inked = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const m = wet.getContext('2d')!;
  const k = inked.getContext('2d')!;
  const [cols, rows] = [5, 6];
  const foot = h * 0.812;
  const dabs = Array.from({ length: cols * rows }, (_, i) => {
    const row = Math.floor(i / cols);
    const along = row % 2 ? cols - 1 - (i % cols) : i % cols;
    return { x: (w * (along + 0.5)) / cols + (Math.random() - 0.5) * 34, y: (foot * (row + 0.5)) / rows + (Math.random() - 0.5) * 34 };
  });
  const r = w * 0.2;
  const GAP = 0.043;
  const DRY = dabs.length * GAP + 0.12;
  const WRITE = 0.55;
  let done = 0;
  let stamped = false;
  // Chrome sets up a canvas at the first thing drawn on it and would hang for a quarter of a second at the first dab.
  m.fillStyle = 'rgb(0 0 0 / 0.01)';
  m.fillRect(0, 0, 18, 18);
  const began = performance.now() + 380;
  c.drawImage(sheet, 0, 0, w, h);
  await new Promise<void>((finish) => {
    const frame = () => {
      if (!alive()) return finish();
      const t = (performance.now() - began) / 1000;
      for (; done < dabs.length && t > done * GAP; done++) {
        const { x, y } = dabs[done];
        const g = m.createRadialGradient(x, y, r * 0.55, x, y, r);
        g.addColorStop(0, '#000');
        g.addColorStop(1, 'transparent');
        m.fillStyle = g;
        m.fillRect(x - r, y - r, r * 2, r * 2);
        if (done % 2 === 0) audio.play('pat', { pan: (x / w) * 0.8 - 0.4 });
      }
      if (t > DRY - 0.12) {
        // Going over it once more evens it out.
        m.fillStyle = 'rgb(0 0 0 / 0.25)';
        m.fillRect(0, 0, w, foot);
      }
      if (t > DRY) {
        const x = Math.min(1.2, (t - DRY) / WRITE) * w;
        const g = m.createLinearGradient(from(x - 70), 0, from(x), 0);
        g.addColorStop(0, '#000');
        g.addColorStop(1, 'transparent');
        m.fillStyle = g;
        m.fillRect(0, foot, w, h - foot);
      }
      k.globalCompositeOperation = 'copy';
      k.drawImage(wet, 0, 0);
      k.globalCompositeOperation = 'source-in';
      k.drawImage(black, 0, 0, w, h);
      c.drawImage(sheet, 0, 0, w, h);
      c.drawImage(inked, 0, 0);
      const s = (t - DRY - WRITE - 0.15) / 0.09;
      if (s > 0) {
        if (!stamped) audio.play('stamp');
        stamped = true;
        const big = 1 + 0.12 * Math.max(0, 1 - s);
        c.save();
        c.globalCompositeOperation = 'multiply';
        c.globalAlpha = Math.min(1, s);
        c.translate(from(w * 0.881), h * 0.889);
        c.scale(big, big);
        c.drawImage(red, -from(w * 0.881), -h * 0.889, w, h);
        c.restore();
      }
      if (s > 1.2) finish();
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  for (const b of [sheet, black, red]) b.close();
}

// ---- the page ----

const blobOf = (c: HTMLCanvasElement, type: string) => new Promise<Blob>((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error('no picture'))), type, 0.92));

export function RubbingPage({ id = '' }: { id?: string }) {
  const g = records.value.find((r) => r.id === id);
  const canvas = useRef<HTMLCanvasElement>(null);
  const print = useRef<HTMLCanvasElement | null>(null);
  const [url, setUrl] = useState('');
  const says = useRef('');
  useView('game');
  useGameCard('rubbing', id, g);
  useEscape(back);
  useEffect(() => {
    if (!g) return up('records');
    let alive = true;
    setUrl('');
    void (async () => {
      const s = subject(g);
      says.current = s.writing.join(joint('。', '. '));
      const r = await rub(s);
      print.current = flat(r);
      const picture = print.current.toDataURL('image/jpeg', 0.92);
      if (alive && !still()) await make(canvas.current!, r, () => alive);
      if (alive) setUrl(picture);
    })();
    return () => void (alive = false);
  }, [id, lang.value]);
  if (!g) return null;

  const name = `${fileName(g)}.jpg`;
  const file = async () => new File([await blobOf(print.current!, 'image/jpeg')], name, { type: 'image/jpeg' });
  const keep = () => void download(url!, name);
  const send = async () => navigator.share({ files: [await file()] }).catch(() => {});
  const copy = async () => {
    // Safari wants the promise, not the finished picture.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobOf(print.current!, 'image/png') })]);
    toast(L('拷好了，去聊天里粘贴就行', 'Copied. Paste it into a chat'));
  };
  const canSend = handheld() && 'canShare' in navigator && navigator.canShare({ files: [new File([''], name, { type: 'image/jpeg' })] });
  return (
    <>
      <div class="print">
        {url ? <img src={url} alt={L('这盘棋的拓片：{says}', 'A rubbing of this game: {says}', { says: says.current })} /> : <canvas ref={canvas} width={Math.round(WIDE * SMALL)} height={Math.round(HIGH * SMALL)} />}
      </div>
      <Plaque class="under" data-inset="bottom">
        <IconCell icon="back" label={L('返回', 'Back')} onClick={back} />
        {wechat ? (
          // It can neither save nor share anything, but it has a menu for pictures.
          <p>{handheld() ? L('长按拓片，存下或发给人', 'Hold the picture to save or send it') : L('在拓片上点右键，存下或拷走', 'Right-click the picture to save or copy it')}</p>
        ) : canSend ? (
          <>
            <Seal disabled={!url} onClick={() => void send()}>
              {L('发给朋友', 'Send')}
            </Seal>
            <Cell disabled={!url} onClick={keep}>
              {L('存下来', 'Save')}
            </Cell>
          </>
        ) : (
          <>
            <Seal disabled={!url} onClick={keep}>
              {L('存下来', 'Save')}
            </Seal>
            {'ClipboardItem' in window && (
              <Cell disabled={!url} onClick={() => void copy().catch(() => toast(L('这个浏览器不让拷图', 'This browser does not copy pictures')))}>
                {L('拷下来', 'Copy')}
              </Cell>
            )}
          </>
        )}
      </Plaque>
    </>
  );
}
