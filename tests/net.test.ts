import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Engine, Phase, type Side } from '../src/engine/engine';
import { presetById, PRESETS, RULE_RANGES, type RuleSpec } from '../src/engine/rules';
import { findCode, fits, fromCode, markOf, noteIn, toCode } from '../src/net/code';
import { fingerprint } from '../src/net/fingerprint';
import { codec, hasBoard, merge, PROTOCOL, type Ask, type Log, type Message, type Note, type State, type Terms } from '../src/net/protocol';
import { qr } from '../src/net/qr';
import { leadsOut, readSdp, writeSdp, type Peer } from '../src/net/sdp';
import { Session } from '../src/net/session';
import { LinkError, type Trouble } from '../src/net/trouble';

const module = new WebAssembly.Module(readFileSync(new URL('../src/engine/diufang.wasm', import.meta.url)));

/** Random numbers that can be repeated. */
function dice(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return { chance: (p: number) => next() < p, below: (n: number) => Math.floor(next() * n), pick: <T>(a: readonly T[]) => a[Math.floor(next() * a.length)] };
}
type Dice = ReturnType<typeof dice>;

// What the three engines wrote on a Mac in December 2026, without the lines nobody needs.
const SDP = {
  chrome: `a=candidate:4283027436 1 udp 2113937151 2739cc7e-f4f3-4b57-8f84-96332339bfb8.local 61271 typ host generation 0 network-cost 999
a=candidate:2307022341 1 udp 2113939711 6e66812c-826a-400a-bb3a-40e7d1d912fd.local 65385 typ host generation 0 network-cost 999
a=ice-ufrag:6SJ2
a=ice-pwd:IjT+RKLM9xENQ1AGR2JvB6yA
a=fingerprint:sha-256 32:A5:B3:0A:00:3B:3B:2F:B7:87:4B:2A:E0:33:EC:71:17:0A:5B:60:46:3B:B8:4A:47:C4:69:55:4F:B4:B4:90`,
  firefox: `a=fingerprint:sha-256 BB:F4:76:69:9F:D8:91:E0:BD:A6:D9:2C:6A:14:BF:22:63:B0:33:BE:24:9E:DD:5B:EB:D5:3C:DB:5D:63:EC:11
a=candidate:0 1 UDP 2122187007 daf0733a-5b20-4a4a-8dd8-d55a8d48d720.local 51015 typ host
a=candidate:1 1 UDP 2122252543 9861c2d5-b1d9-433c-8698-4832aabd0e34.local 60130 typ host
a=candidate:2 1 TCP 2105458943 daf0733a-5b20-4a4a-8dd8-d55a8d48d720.local 9 typ host tcptype active
a=ice-pwd:ad345014acf122a5f5127738b00fa348
a=ice-ufrag:e7241035`,
  // with the camera allowed, a browser shows real addresses
  webkit: `a=candidate:1 1 udp 2113939711 127.0.0.1 61916 typ host
a=candidate:2 1 udp 2113937151 192.168.1.20 60046 typ host
a=candidate:3 1 udp 2113937151 169.254.3.4 60047 typ host
a=candidate:4 1 udp 2113932031 fe80::1 60048 typ host
a=candidate:5 1 udp 2113932031 2001:db8::7:a 60049 typ host
a=candidate:6 1 udp 1677729535 203.0.113.9 41000 typ srflx raddr 0.0.0.0 rport 0
a=ice-ufrag:J0FP
a=ice-pwd:czHRpK7B6rMZsEG3XL73Y2SZ
a=fingerprint:sha-256 3D:CB:FC:F5:CF:17:E0:9E:03:CD:E6:C1:78:39:8D:F6:F8:BE:B9:B2:9A:27:26:6B:98:8C:0A:4B:EB:2E:59:47`,
};
const peers = Object.values(SDP).map(readSdp);
const [chrome, firefox, webkit] = peers;

const troubleOf = (run: () => unknown): Trouble | null => {
  try {
    run();
    return null;
  } catch (e) {
    if (e instanceof LinkError) return e.trouble;
    throw e;
  }
};

describe('codes', () => {
  test('carry a description there and back', () => {
    for (const p of peers) {
      const invite = toCode(p);
      expect(invite).toMatch(/^D[0-9A-Za-z]+$/);
      expect(invite.length).toBeLessThanOrEqual(130);
      expect(fromCode(invite, 'invite')).toEqual({ ...p, routes: p.routes.map((r) => ({ ...r, address: r.address.replace('2001:db8::7:a', '2001:0db8:0000:0000:0000:0000:0007:000a') })) });
      const reply = toCode(chrome, invite);
      expect(reply[0]).toBe('F');
      expect(fromCode(reply, 'reply', invite)).toEqual(chrome);
    }
  });

  test('tell the guest who invites, and to which game', () => {
    const notes: Note[] = [
      { name: '老王', terms: { rule: PRESETS[0].engine, clock: null, side: 1 } },
      { name: '', terms: { rule: PRESETS[3].engine, clock: { game: 1_800_000, turn: 60_000, byStones: true }, side: 0 } },
      { name: '𠮷𠮷𠮷𠮷𠮷𠮷𠮷𠮷𠮷𠮷𠮷𠮷𠮷𠮷𠮷𠮷', terms: { rule: PRESETS[1].engine, clock: { game: 86_400_000, turn: 0, byStones: false }, side: 0 } },
    ];
    for (const end of [0, 1] as const) {
      const rule = Object.fromEntries(Object.entries(RULE_RANGES).map(([k, r]) => [k, r[2] ? Array<number>(r[2]).fill(r[end]) : r[end]]));
      notes.push({ name: 'Ann', terms: { rule: rule as unknown as RuleSpec, clock: null, side: 1 } });
    }
    for (const note of notes) expect(noteIn(toCode(chrome, undefined, note))).toEqual(note);
    expect(toCode(chrome, undefined, notes[0]).length).toBeLessThanOrEqual(155);
    expect(noteIn(toCode(chrome))).toBeNull();
    expect(noteIn(toCode(chrome, undefined, { ...notes[0], name: ' a\u0000\u202eb\n ' }))?.name).toBe('a b');
  });

  test('to a small board read alike in every version', () => {
    // Written by version 1.0, which knew no board larger than eight lines by eight.
    const old = 'D9r29V5hYaiReOjUsLfPmLVmA8mX8hbRe8iYxbEElU5EDrQ9ltiaNfPdTJ9T7COSnafiCjnDnW4T3r47oW3OzqskBKVDxvWpdCQedY7tDDR6GSvZIpWgaoUcnf6vTKCwuYVmKz8KtA6dqjQhgFiy3ik1TF0RjF';
    const terms: Terms = { rule: presetById('ningxia')!.engine, clock: { game: 1_800_000, turn: 60_000, byStones: true }, side: 1 };
    expect(noteIn(old)).toEqual({ name: '老王', terms });
    expect(toCode(chrome, undefined, { name: '老王', terms })).toBe(old);
  });

  test('to a large board have a letter that old versions do not know', () => {
    const rule = { ...PRESETS[1].engine, cols: 15, rows: 15, hand: [113, 112] as [number, number] };
    for (const r of [rule, { ...rule, cols: 9, rows: 7 }, { ...PRESETS[1].engine, hand: [33, 12] as [number, number] }]) {
      const note: Note = { name: '老王', terms: { rule: r, clock: null, side: 0 } };
      const invite = toCode(chrome, undefined, note);
      expect(invite[0]).toBe('E');
      expect(noteIn(invite)).toEqual(note);
      expect(findCode(`来下一盘：${invite} 等你`)).toBe(invite);
      expect(fromCode(toCode(firefox, invite), 'reply', invite)).toEqual(firefox);
    }
  });

  test('fit an invitation however its note is worded', () => {
    const terms = { rule: PRESETS[0].engine, clock: null, side: 0 as Side };
    const [plain, signed] = [toCode(chrome), toCode(chrome, undefined, { name: '老王', terms })];
    expect(plain).not.toBe(signed);
    expect(fromCode(toCode(firefox, plain), 'reply', signed)).toEqual(firefox);
  });

  test('know an invitation again, and the reply to it', () => {
    const terms = { rule: PRESETS[0].engine, clock: null, side: 0 as Side };
    const [mine, theirs] = [toCode(chrome), toCode(firefox)];
    expect(markOf(toCode(chrome, undefined, { name: '老王', terms }))).toBe(markOf(mine));
    expect(markOf(theirs)).not.toBe(markOf(mine));
    const reply = toCode(webkit, mine);
    expect([fits(reply, markOf(mine)), fits(reply, markOf(theirs))]).toEqual([true, false]);
  });

  test('take only the routes that another device can use', () => {
    expect(webkit.routes.map((r) => r.address)).toEqual(['192.168.1.20', '2001:db8::7:a', '203.0.113.9']);
    expect(webkit.routes.map((r) => r.outer)).toEqual([false, false, true]);
    expect(firefox.routes).toHaveLength(2);
  });

  test('know which routes lead out of a network', () => {
    const own = ['10.0.0.7', '192.168.1.20', '172.16.0.9', '172.31.255.1', '100.64.3.2', '100.127.0.1', '3f1c.local'];
    const global = ['203.0.113.9', '172.32.0.1', '100.128.0.1', '2001:db8::7:a'];
    const at = (address: string, outer = false) => leadsOut({ address, port: 1, outer });
    expect(own.filter((a) => at(a))).toEqual([]);
    expect(global.filter((a) => !at(a))).toEqual([]);
    expect(at('100.64.3.2', true)).toBe(true);
  });

  test('become a description a browser can take', () => {
    const sdp = writeSdp(chrome, 'active');
    expect(sdp.split('\r\n')).toEqual(expect.arrayContaining(['v=0', 'a=ice-ufrag:6SJ2', 'a=ice-pwd:IjT+RKLM9xENQ1AGR2JvB6yA', 'a=setup:active']));
    expect(readSdp(sdp)).toEqual({ ...chrome, routes: [] });
  });

  test('show every small damage', () => {
    const code = toCode(chrome);
    for (let i = 0; i < code.length; i++) {
      const wrong = code[i] === 'a' ? 'b' : 'a';
      expect(troubleOf(() => fromCode(code.slice(0, i) + wrong + code.slice(i + 1), 'invite')), `at ${i}`).toBe('damaged');
      expect(troubleOf(() => fromCode(code.slice(0, i) + code.slice(i + 1), 'invite')), `without ${i}`).toBe('damaged');
    }
    for (const text of ['', 'D', '丢方', ' '.repeat(80), 'D'.repeat(2000)]) expect(troubleOf(() => fromCode(text, 'invite'))).toBe('damaged');
  });

  test('that mean something else say so', () => {
    const [first, second] = [toCode(chrome), toCode(firefox)];
    expect(troubleOf(() => fromCode(first, 'reply', first))).toBe('needsReply');
    expect(troubleOf(() => fromCode(toCode(webkit, first), 'invite'))).toBe('needsInvite');
    expect(troubleOf(() => fromCode(toCode(webkit, first), 'reply', second))).toBe('stale');
  });

  test('made up by someone else get no further than here', () => {
    const forge = (p: Partial<Peer>) => troubleOf(() => fromCode(toCode({ ...chrome, ...p }), 'invite'));
    expect(forge({})).toBeNull();
    expect(forge({ user: 'abc' })).toBe('damaged');
    expect(forge({ pass: 'tooShort' })).toBe('damaged');
    expect(forge({ routes: [{ address: '10.0.0.1', port: 0, outer: false }] })).toBe('damaged');
  });

  test('are found in links and messages', () => {
    const code = toCode(chrome);
    for (const text of [code, `  ${code}\n`, `https://example.org/diufang/#/online/${code}`, `来下一盘：https://example.org/#/online/${code} 等你`, `请帖${code}请帖`, code.replace(/(.{40})/g, '$1\n'), code.replace(/(.{30})/g, '$1\u200b')]) {
      expect(findCode(text)).toBe(code);
    }
    for (const text of ['', 'hello', 'https://example.org/#/online/', code.slice(0, -1), 'x'.repeat(500)]) expect(findCode(text)).toBeNull();
  });
});

describe('QR codes', () => {
  // From libqrencode 4.1: how much a version holds, and a fingerprint of a code that fills it.
  // Where several masks are allowed the text was chosen so that both programs take the same.
  const REFERENCE: [salt: number, bytes: number, print: number][] = [
    [4, 14, 1459989987], [0, 26, 1878176299], [4, 42, 3663546976], [0, 62, 1013981783], [0, 84, 561659007],
    [0, 106, 930735648], [3, 122, 860706225], [0, 152, 4053611166], [0, 180, 1355071141], [0, 213, 3635218167],
    [1, 251, 4000220430], [0, 287, 1640257970], [1, 331, 1915780504], [0, 362, 2505479746], [0, 412, 2246506758],
    [0, 450, 755153139], [0, 504, 2477467819], [0, 560, 1730249793], [0, 624, 3190009374], [0, 666, 3157202655],
  ];
  const line = '四子一方，吃一子。Four around one box make a square, and every new square takes a stone. ';

  test('match another encoder in every version', () => {
    REFERENCE.forEach(([salt, bytes, print], i) => {
      let text = `${salt} ${line.repeat(20)}`;
      while (new TextEncoder().encode(text).length > bytes) text = text.slice(0, -1);
      const code = qr(text);
      expect(code).toHaveLength(21 + 4 * i);
      expect(fingerprint(code.flat().map(Number)), `version ${i + 1}`).toBe(print);
    });
  });

  test('refuse what does not fit', () => {
    expect(qr('x'.repeat(666))).toHaveLength(97);
    expect(() => qr('x'.repeat(667))).toThrow(RangeError);
  });
});

describe('messages', () => {
  const rule = PRESETS[0].engine;
  const log: Log = { match: 'abcdefgh0123', game: 1, cuts: 0, rule, clock: null, left: [0, 0], actions: [24, 25], over: null };
  const samples: Message[] = [
    { t: 'hello', v: PROTOCOL, name: '阿方', lang: 'zh', app: '1.0.0', state: { side: 1, log, hash: 7 } },
    { t: 'hello', v: PROTOCOL, name: '', lang: 'en', app: 'dev', state: null },
    { t: 'state', side: 0, hash: 1, log: { ...log, clock: { game: 300000, turn: 0, byStones: false }, over: { how: 'time', by: 1 } } },
    { t: 'act', at: [1, 0, 2], a: 65535, hash: 4294967295, left: 1000 },
    { t: 'ask', at: [1, 0, 2], ended: false, id: 1, ask: { what: 'undo', to: 0 } },
    { t: 'ask', at: [1, 0, 2], ended: true, id: 2, ask: { what: 'again', terms: { rule, clock: null, side: 1 } } },
    { t: 'no', id: 2 },
    { t: 'say', i: 0 },
    { t: 'stuck' },
  ];
  const read = (x: unknown) => codec.decode(typeof x === 'string' ? x : JSON.stringify(x));

  test('arrive as they were sent', () => {
    for (const m of samples) expect(read(codec.encode(m))).toEqual(m);
    for (const p of PRESETS) expect(read({ t: 'state', side: 0, hash: 0, log: { ...log, rule: p.engine } }), p.id).not.toBeNull();
  });

  test('are dropped if anything about them is wrong', () => {
    const state = (change: object) => ({ t: 'state', side: 0, hash: 1, log: { ...log, ...change } });
    const bad: unknown[] = [
      '', 'null', '[]', '"act"', '{', '{"t":"act"}', { t: 'toString' }, { t: '__proto__' }, { t: 'constructor' }, { t: ['act'] }, { t: 'stranger', v: 2 },
      { t: 'act', at: [1, 0, 2], a: 0x40000, hash: 1, left: 0 }, { t: 'act', at: [1, 0, 2], a: 1.5, hash: 1, left: 0 }, { t: 'act', at: [1, 0], a: 1, hash: 1, left: 0 },
      { t: 'act', at: [1, 0, -1], a: 1, hash: 1, left: 0 }, { t: 'act', at: [1, 0, 2], a: '1', hash: 1, left: 0 }, { t: 'say', i: 99 }, { t: 'say', i: -1 },
      { t: 'ask', at: [1, 0, 2], ended: false, id: 1, ask: { what: 'everything' } }, { t: 'ask', at: [1, 0, 2], ended: false, id: 1, ask: { what: 'again', terms: { rule: {}, clock: null, side: 0 } } },
      state({ match: '<img src=x>' }), state({ game: 0 }), state({ actions: Array(5001).fill(1) }), state({ actions: [1, null] }), state({ left: [0] }), state({ over: { how: 'magic', by: 0 } }),
      state({ over: undefined }), state({ rule: { ...rule, diag: [1] } }), state({ clock: { game: 1, turn: 1 } }), { ...state({}), side: 2 },
      state({ over: { how: 'time', by: 1 } }), state({ over: { how: 'slow', by: 0 } }), state({ clock: { game: 0, turn: 0, byStones: true } }),
    ];
    for (const key of Object.keys(rule) as (keyof RuleSpec)[]) {
      for (const value of [-1, 101, 0.5, '1', null, undefined]) bad.push(state({ rule: { ...rule, [key]: value } }));
    }
    for (const x of bad) expect(read(x), JSON.stringify(x)?.slice(0, 200)).toBeNull();
    expect(read(`{"t":"say","i":0,"x":"${'x'.repeat(60_000)}"}`)).toBeNull();
  });

  test('lose what they should not carry', () => {
    const m = read('{"t":"say","i":1,"html":"<b>","__proto__":{"admin":true}}');
    expect(m).toEqual({ t: 'say', i: 1 });
    expect(Object.keys(m!)).toEqual(['t', 'i']);
    const name = (s: string) => (read({ t: 'hello', v: PROTOCOL, name: s, lang: 'zh', app: '1', state: null }) as { name: string }).name;
    expect(name('  阿\u202e方\n\u0000 ')).toBe('阿 方');
    expect(name('方'.repeat(500))).toBe('方'.repeat(16));
    expect(name('👨‍👩‍👧 a')).toBe('👨‍👩‍👧 a');
    expect(name('a\u0301\u0301\u0301\u0301\u0301\u0301')).toBe('á\u0301\u0301');
    expect(name('<b>x</b>')).toBe('<b>x</b>');
  });

  test('of another version are told apart', () => {
    expect(read({ t: 'hello', v: PROTOCOL + 1, anything: [] })).toEqual({ t: 'stranger', v: PROTOCOL + 1 });
    expect(read({ t: 'hello', v: PROTOCOL, name: 5, lang: 'zh', app: '1', state: null })).toEqual({ t: 'stranger', v: PROTOCOL });
    expect(read({ t: 'hello', v: PROTOCOL, name: 'a', lang: 'fr', app: '2', state: null })).toMatchObject({ t: 'hello', name: 'a', lang: 'en' });
  });

  test('say who can play on a large board', () => {
    const [small, large] = ['qifang', 'shiwufang'].map((id) => presetById(id)!.engine);
    const can = (app: string, rule: RuleSpec) => hasBoard({ name: '', lang: 'zh', app }, rule);
    expect(can('1.0.1', small)).toBe(true);
    expect(can('1.0.1', large)).toBe(false);
    for (const app of ['1.1.0', '1.10.0', '2.0.0']) expect(can(app, large)).toBe(true);
  });

  test('cannot be sent malformed', () => {
    expect(() => codec.encode({ t: 'act', at: [1, 0, 0], a: 1, hash: 1, left: 0.5 })).toThrow();
  });
});

/** Two ends of a line, without browsers. Everything goes through the real codec, and the line can be cut. */
class End {
  hosting = false;
  up = false;
  coming: string[] = [];
  other!: End;
  onOpen = () => {};
  onMessage: (m: Message) => void = () => {};
  send(m: Message) {
    if (this.up) this.other.coming.push(codec.encode(m));
    return this.up;
  }
  /** Takes in the next message, if there is one. */
  hear() {
    const text = this.coming.shift();
    if (text === undefined) return false;
    const m = codec.decode(text);
    expect(m, text).not.toBeNull();
    this.onMessage(m!);
    return true;
  }
}

/** One player: a session, and a table that knows only what the session reports. */
class Seat {
  session!: Session;
  table: { actions: number[]; side: Side; over: string | null } | null = null;
  begun = 0;
  constructor(
    readonly end: End,
    readonly name: string,
    public app = '1.1.0',
  ) {
    this.sit();
  }
  sit(kept?: unknown) {
    const s = (this.session = new Session(this.end, new Engine(module), { name: this.name, lang: 'zh', app: this.app }));
    this.table = null;
    s.onBegin = () => {
      const { side, log } = s.state.value!;
      this.begun++;
      this.table = { side, actions: [...log.actions], over: log.over?.how ?? null };
    };
    s.onAct = (a) => this.table!.actions.push(a);
    s.onCut = (n) => {
      this.table!.actions.length = n;
      this.table!.over = null;
    };
    s.onEnd = (over) => (this.table!.over = over.how);
    if (kept !== undefined) expect(s.restore(JSON.parse(JSON.stringify(kept)))).toBe(true);
  }
  get log() {
    return this.session.state.value!.log;
  }
  get engine(): Engine {
    return this.session['engine'];
  }
  play(a: number, left = 0) {
    const done = this.session.play(a, left);
    if (done) this.table?.actions.push(a);
    return done;
  }
  resign() {
    if (this.session['isOver']) return;
    this.session.resign();
    if (this.table) this.table.over = 'resign';
  }
}

function pair() {
  const ends = [new End(), new End()];
  [ends[0].other, ends[1].other] = [ends[1], ends[0]];
  ends[0].hosting = true;
  const [host, guest] = [new Seat(ends[0], '阿方'), new Seat(ends[1], 'Bo')];
  const cut = () => ends.forEach((e) => ((e.up = false), (e.coming.length = 0)));
  const join = () => {
    ends.forEach((e) => (e.up = true));
    ends.forEach((e) => e.onOpen());
  };
  const settle = () => {
    let n = 0;
    while (ends.some((e) => e.hear())) expect(++n).toBeLessThan(500);
  };
  return { ends, host, guest, seats: [host, guest], cut, join, settle };
}

/** Both have the same game, know it, and show it. */
function expectTogether(host: Seat, guest: Seat) {
  const [a, b] = [host.session.state.value!, guest.session.state.value!];
  expect(a.log).toEqual(b.log);
  expect(a.hash).toBe(b.hash);
  expect(a.side).toBe(1 - b.side);
  for (const s of [host, guest]) {
    expect(s.session.trouble.value).toBeNull();
    expect(s.table!.side).toBe(s.session.state.value!.side);
    expect(s.table!.over).toBe(s.log.over?.how ?? null);
    expect(s.table!.actions).toEqual(s.log.actions);
  }
}

describe('a match between two devices', () => {
  const rule = PRESETS[0].engine;
  /** Its time runs down in the tests as it does in life. */
  const hour = { game: 3600_000, turn: 0, byStones: true };
  /** Two players who have met, the host with the first move, and `n` actions played. */
  function table(n = 0, terms: Partial<Terms> = {}) {
    const p = pair();
    p.host.session.start({ rule, clock: null, side: 0, ...terms });
    p.join();
    p.settle();
    const d = dice(7);
    while (p.host.log.actions.length < n) {
      for (const s of p.seats) if (s.log.actions.length < n) s.play(d.pick(s.engine.actions()), terms.clock ? hour.game / 2 : 0);
      p.settle();
    }
    return p;
  }

  test('begins on both sides with the terms of the host', () => {
    const { host, guest } = table();
    expectTogether(host, guest);
    expect([host.begun, guest.begun]).toEqual([1, 1]);
    expect(guest.session.state.value!.side).toBe(1);
    expect(guest.log.rule).toEqual(rule);
    expect(guest.session.opponent.value).toEqual({ name: '阿方', lang: 'zh', app: '1.1.0' });
    expect(host.session.opponent.value!.name).toBe('Bo');
  });

  test('says so when the other side has no such board, and goes on with a smaller one', () => {
    const { host, guest, join, settle, ends } = pair();
    guest.app = '1.0.1';
    guest.sit();
    const isLarge = (m: Message) => ('log' in m ? m.log : m.t === 'hello' ? m.state?.log : null)?.rule.cols === 15;
    // To version 1.0 a greeting with such a board in it is not readable, and other messages about it do not exist.
    const { onMessage } = ends[1];
    ends[1].onMessage = (m) => (!isLarge(m) ? onMessage(m) : m.t === 'hello' && onMessage({ t: 'stranger', v: PROTOCOL }));
    host.session.start({ rule: presetById('shiwufang')!.engine, clock: null, side: 0 });
    join();
    settle();
    expect([host.session.trouble.value, guest.session.trouble.value]).toEqual(['theyMustUpdate', 'mismatch']);
    expect(host.play(host.engine.actions()[0])).toBe(false);
    host.session.ask({ what: 'again', terms: { rule, clock: null, side: 0 } });
    settle();
    expectTogether(host, guest);
    expect(host.play(host.engine.actions()[0])).toBe(true);
    settle();
    expectTogether(host, guest);
  });

  test('takes only actions that are legal and in turn', () => {
    const { host, guest, settle, ends } = table(6);
    const mover = host.engine.view().side === 0 ? host : guest;
    const waiter = mover === host ? guest : host;
    const [a, b] = [mover.engine.actions()[0], mover.engine.actions()[1]];
    expect(waiter.play(a)).toBe(false);
    expect(mover.play(host.log.actions[0])).toBe(false);
    // A changed app sends what it likes. Nothing comes of it, and the game goes on.
    const place = [1, 0, 6] as [number, number, number];
    for (const m of [
      { t: 'act', at: place, a, hash: 1, left: 0 },
      { t: 'act', at: [1, 0, 3], a: b, hash: 1, left: 0 },
      { t: 'act', at: [1, 0, 9], a, hash: 1, left: 0 },
    ] as Message[]) {
      waiter.end.other.coming.push(codec.encode(m));
      settle();
    }
    expect(host.log.actions).toHaveLength(6);
    expect(mover.play(a)).toBe(true);
    settle();
    expectTogether(host, guest);
    expect(ends[0].up).toBe(true);
  });

  test('knows whose turn it is, until the game is over', () => {
    const { host, guest, settle, seats } = table();
    const d = dice(11);
    while (!host.session.isOver) {
      const mover = seats.filter((s) => s.session.isMyTurn);
      expect(mover).toHaveLength(1);
      expect(mover[0].play(d.pick(mover[0].engine.actions()))).toBe(true);
      settle();
    }
    expectTogether(host, guest);
    expect(guest.session.isOver).toBe(true);
    expect(seats.map((s) => s.session.isMyTurn)).toEqual([false, false]);
  });

  test('notices when the two apps do not play by the same rules', () => {
    const { host, guest, settle, seats } = table(4);
    const mover = seats.find((s) => s.engine.view().side === s.session.state.value!.side)!;
    const waiter = mover === host ? guest : host;
    waiter.engine.save = () => new Uint8Array(1);
    mover.play(mover.engine.actions()[0]);
    settle();
    expect(host.session.trouble.value).toBe('mismatch');
    expect(guest.session.trouble.value).toBe('mismatch');
  });

  test('says which of the two is out of date', () => {
    const { host, guest, settle } = table();
    guest.end.coming.push(JSON.stringify({ t: 'hello', v: PROTOCOL + 1 }));
    host.end.coming.push(JSON.stringify({ t: 'hello', v: PROTOCOL - 1 }));
    settle();
    expect(guest.session.trouble.value).toBe('weMustUpdate');
    expect(host.session.trouble.value).toBe('theyMustUpdate');
  });

  test('goes back only when the other agrees', () => {
    const { host, guest, settle } = table(10);
    expect([host.session.undoTo, guest.session.undoTo]).toEqual([8, 9]);
    host.session.ask({ what: 'undo', to: 8 });
    settle();
    expect(guest.session.asked.value).toMatchObject({ mine: false, ask: { what: 'undo', to: 8 } });
    guest.session.answer(false);
    settle();
    expect(host.session.asked.value).toBeNull();
    expect(host.log.actions).toHaveLength(10);
    host.session.ask({ what: 'undo', to: 8 });
    settle();
    guest.session.answer(true);
    settle();
    expect(host.log.actions).toHaveLength(8);
    expectTogether(host, guest);
  });

  test('says when the other side had already played', () => {
    const { host, guest, settle } = table(9);
    let lapsed = 0;
    host.session.onLapse = () => lapsed++;
    host.session.ask({ what: 'undo', to: host.session.undoTo });
    // The two cross on their way.
    guest.play(guest.engine.actions()[0]);
    settle();
    expect([lapsed, host.session.asked.value, guest.session.asked.value]).toEqual([1, null, null]);
    host.play(host.engine.actions()[0]);
    guest.play(guest.engine.actions()[0]);
    settle();
    expect(lapsed).toBe(1);
    expectTogether(host, guest);
  });

  test('goes back no further than the last turn of whoever asks', () => {
    const { host, guest, settle } = table(10);
    // A changed app asks for more, and the words on the screen would not say so.
    for (const to of [0, 6, 7, 9]) {
      guest.end.coming.push(codec.encode({ t: 'ask', at: [1, 0, 10], ended: false, id: 1, ask: { what: 'undo', to } }));
      settle();
      expect(guest.session.asked.value).toBeNull();
    }
    expect(guest.log.actions).toHaveLength(10);
    expectTogether(host, guest);
  });

  test('takes a move back together with the stones it earned', () => {
    for (let seed = 1; seed < 40; seed++) {
      const { host, guest, settle, seats } = table();
      const d = dice(seed);
      let before = -1;
      for (let i = 0; i < 120 && !host.session.isOver; i++) {
        const mover = seats.find((s) => s.session.isMyTurn)!;
        const fresh = !host.engine.view().pending;
        if (fresh && mover === host) before = host.log.actions.length;
        mover.play(d.pick(mover.engine.actions()));
        settle();
        if (host.engine.view().phase !== Phase.Press) expect(host.session.undoTo).toBe(before);
        else break;
      }
      expectTogether(host, guest);
    }
  });

  describe('leaves to each side what is for it to decide', () => {
    const other = (s: Side) => (1 - s) as Side;
    /** A changed app says something else about the game than what it has played. */
    function claim(honest: Seat, liar: Seat, change: (s: State, e: Engine) => void) {
      const s: State = JSON.parse(JSON.stringify(liar.session.state.value));
      const e = new Engine(module);
      const replay = () => {
        e.setRule(s.log.rule);
        e.reset();
        // Whatever the rules forbid gets nowhere anyway.
        for (const a of s.log.actions) expect(e.apply(a)).toBeTruthy();
      };
      replay();
      change(s, e);
      replay();
      honest.end.coming.push(codec.encode({ t: 'state', ...s, hash: fingerprint(e.save()) }));
      while (honest.end.hear());
      liar.end.coming.length = 0;
    }
    const play = ({ log }: State, e: Engine, n: number) => {
      for (; n; n--) {
        log.actions.push(e.actions()[0]);
        e.apply(log.actions.at(-1)!);
      }
    };
    const back = ({ log }: State, e: Engine, n: number) => {
      log.actions.length = n;
      e.reset();
      for (const a of log.actions) e.apply(a);
    };
    const undone = (s: State, e: Engine, n: number) => {
      s.log.cuts++;
      back(s, e, n);
    };
    const anew = (s: State, e: Engine, log: Partial<Log> = {}) => {
      Object.assign(s.log, { game: 2, actions: [], ...log });
      e.reset();
    };

    const alone: [string, (s: State, e: Engine) => void][] = [
      ['plays for both', (s, e) => play(s, e, 4)],
      ['takes back unasked', (s, e) => undone(s, e, 1)],
      ['remembers another move', (s, e) => (back(s, e, 2), s.log.actions.push(e.actions()[1]))],
      ['gives up for the other', (s) => (s.log.over = { how: 'resign', by: other(s.side) })],
      ['lets the time of the other run out', (s) => (s.log.over = { how: 'time', by: other(s.side) })],
      ['runs out of time back where it had more stones', (s, e) => (back(s, e, 3), (s.log.over = { how: 'time', by: s.side }))],
      ['empties the clock of the other', (s) => (s.log.left[other(s.side)] = 0)],
      ['has a draw', (s) => (s.log.over = { how: 'draw', by: s.side })],
      ['takes the other colour', (s) => (s.side = other(s.side))],
      ['begins another game', (s, e) => anew(s, e)],
      ['begins another match, and it is lost already', (s) => ((s.log.match = 'abcdefghijkl'), (s.log.over = { how: 'resign', by: other(s.side) }))],
    ];
    const again: Ask = { what: 'again', terms: { rule, clock: hour, side: 0 } };
    const asked: [string, Ask['what'], (s: State, e: Engine) => void][] = [
      ['goes back further', 'undo', (s, e) => undone(s, e, 4)],
      ['goes back twice', 'undo', (s, e) => (undone(s, e, 8), s.log.cuts++)],
      ['goes back and plays for both', 'undo', (s, e) => (undone(s, e, 8), play(s, e, 2))],
      ['has the other give up', 'draw', (s) => (s.log.over = { how: 'resign', by: other(s.side) })],
      ['has the draw elsewhere', 'draw', (s, e) => (back(s, e, 3), (s.log.over = { how: 'draw', by: 0 }))],
      ['plays on and has the draw after that', 'draw', (s, e) => (play(s, e, 1), (s.log.over = { how: 'draw', by: 0 }))],
      ['takes the wrong colour', 'again', (s, e) => (anew(s, e), (s.side = 0))],
      ['brings other rules', 'again', (s, e) => (anew(s, e, { rule: PRESETS[1].engine }), (s.side = 1))],
      ['brings another clock', 'again', (s, e) => (anew(s, e, { clock: { ...hour, game: 1000 } }), (s.side = 1))],
      ['has begun it for both', 'again', (s, e) => (anew(s, e), play(s, e, 1), (s.side = 1))],
    ];
    for (const who of ['host', 'guest'] as const) {
      const liar = who === 'host' ? 'guest' : 'host';
      test.each(alone)(`when the ${liar} %s`, (_, change) => {
        const p = table(9, { clock: hour });
        const before = p[who].session.state.value;
        claim(p[who], p[liar], change);
        expect(p[who].session.state.value).toEqual(before);
      });
      test.each(asked)(`when the ${liar} is asked for something and %s`, (_, what, change) => {
        // Whoever asks has begun, and has had the last turn but one.
        const p = table(10, { clock: hour, side: who === 'host' ? 0 : 1 });
        const { session } = p[who];
        session.ask(what === 'undo' ? { what, to: session.undoTo } : what === 'draw' ? { what } : again);
        expect(session.asked.value).toMatchObject({ mine: true });
        const before = session.state.value;
        claim(p[who], p[liar], change);
        expect(session.state.value).toEqual(before);
        expect(session.trouble.value).toBe('mismatch');
      });
    }

    test('and a request that was turned down, or played over, is void', () => {
      for (const turnedDown of [true, false]) {
        const { host, guest, settle } = table(10);
        guest.session.ask({ what: 'undo', to: 9 });
        if (turnedDown) {
          settle();
          host.session.answer(false);
        } else host.play(host.engine.actions()[0]);
        settle();
        const before = guest.session.state.value;
        claim(guest, host, (s, e) => undone(s, e, 9));
        expect(guest.session.state.value).toEqual(before);
      }
    });

    test('but another invitation is a new beginning', () => {
      const { host, guest } = table(9);
      guest.session.meetAgain();
      claim(guest, host, (s, e) => anew(s, e, { match: 'abcdefghijkl', game: 1 }));
      expect(guest.log).toMatchObject({ match: 'abcdefghijkl', actions: [] });
      expect(guest.table).toMatchObject({ actions: [] });
    });
  });

  test('settles two requests that crossed', () => {
    const { host, guest, settle } = table(5);
    host.session.ask({ what: 'draw' });
    guest.session.ask({ what: 'draw' });
    settle();
    expect(host.log.over?.how).toBe('draw');
    expectTogether(host, guest);
    host.session.ask({ what: 'again', terms: { rule, clock: null, side: 1 } });
    guest.session.ask({ what: 'again', terms: { rule: { ...rule }, clock: null, side: 0 } });
    settle();
    expect(host.log.game).toBe(2);
    expect(host.session.state.value!.side).toBe(1);
    expectTogether(host, guest);
    host.session.ask({ what: 'draw' });
    guest.session.ask({ what: 'again', terms: { rule, clock: null, side: 0 } });
    settle();
    expect(guest.session.asked.value).toMatchObject({ mine: true });
    expect(host.session.asked.value).toMatchObject({ mine: false, ask: { what: 'again' } });
  });

  test('ends where it was given up, even if a move crossed it', () => {
    const { host, guest, settle, seats } = table(8);
    const mover = seats.find((s) => s.engine.view().side === s.session.state.value!.side)!;
    const waiter = mover === host ? guest : host;
    mover.play(mover.engine.actions()[0]);
    waiter.resign();
    settle();
    expect(host.log.actions).toHaveLength(8);
    expect(host.log.over).toEqual({ how: 'resign', by: waiter.session.state.value!.side });
    expectTogether(host, guest);
    expect(host.play(host.engine.actions()[0]) || guest.play(guest.engine.actions()[0])).toBe(false);
  });

  test('is picked up after a reload, and delivers what was played meanwhile', () => {
    const { host, guest, settle, cut, join, seats } = table(10);
    const mover = seats.find((s) => s.engine.view().side === s.session.state.value!.side)!;
    const waiter = mover === host ? guest : host;
    cut();
    mover.play(mover.engine.actions()[0]);
    waiter.sit(waiter.session.state.value);
    join();
    settle();
    expect(waiter.log.actions).toHaveLength(11);
    expectTogether(host, guest);
    expect(new Session(new End(), new Engine(module), { name: '', lang: 'zh', app: '1' }).restore({ side: 0, log: 'x' })).toBe(false);
  });

  test('comes to the same log whichever side merges', () => {
    const base = table(8).host.log;
    const cases: Partial<Log>[] = [
      {}, { game: 2, actions: [] }, { cuts: 1, actions: base.actions.slice(0, 3) }, { actions: base.actions.slice(0, 5) }, { actions: [...base.actions.slice(0, 6), 1, 2] },
      { over: { how: 'draw', by: 0 } }, { over: { how: 'draw', by: 1 } }, { over: { how: 'resign', by: 1 } }, { actions: base.actions.slice(0, 5), over: { how: 'resign', by: 0 } }, { left: [5, 0] },
    ];
    for (const a of cases) {
      for (const b of cases) {
        const [x, y] = [{ ...base, ...a }, { ...base, ...b }];
        const both = merge(x, y);
        if (a.left || b.left) continue;
        expect(merge(y, x)).toEqual(both);
        expect(merge(both, x)).toEqual(both);
        expect(merge(y, both)).toEqual(both);
      }
    }
  });

  function randomAsk(d: Dice, s: Seat): Ask {
    const what = d.pick(['undo', 'draw', 'again'] as const);
    if (what === 'undo') return { what, to: Math.max(0, s.session.undoTo) };
    return what === 'draw' ? { what } : { what, terms: { rule: d.pick(PRESETS).engine, clock: hour, side: d.below(2) as Side } };
  }

  function act(d: Dice, s: Seat) {
    if (!s.session.state.value) return;
    const asked = s.session.asked.value;
    if (asked && !asked.mine && d.chance(0.5)) return s.session.answer(d.chance(0.5));
    if (d.chance(0.04)) return s.session.ask(randomAsk(d, s));
    if (d.chance(0.004)) return s.resign();
    const all = s.engine.actions();
    if (all.length) s.play(d.pick(all), s.log.left[s.session.state.value.side] - d.below(1000) - 0.5);
  }

  test('stays the same on both sides through play, requests, interruptions and reloads', () => {
    let reloads = 0;
    let games = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const d = dice(seed);
      const { ends, host, guest, seats, cut, join, settle } = pair();
      host.session.start({ rule: d.pick(PRESETS).engine, clock: hour, side: d.below(2) as Side });
      join();
      for (let step = 0; step < 600; step++) {
        if (d.chance(0.5)) d.pick(ends).hear();
        else act(d, d.pick(seats));
        if (d.chance(0.01)) {
          // One end thinks the line is dead, and then finds that it is not.
          const e = d.pick(ends);
          if (e.up) {
            e.up = false;
            for (let i = 0; i < 5; i++) act(d, d.pick(seats));
            e.up = true;
            e.onOpen();
          }
        }
        if (d.chance(0.01)) {
          cut();
          for (let i = 0; i < 5; i++) act(d, d.pick(seats));
          if (d.chance(0.5)) {
            const s = d.pick(seats);
            const kept = s.session.state.value;
            const forgetful = d.chance(0.3) && s.end.other.up === false && seats.every((x) => x.session.state.value);
            s.sit(forgetful || !kept ? undefined : kept);
            reloads++;
          }
          if (d.chance(0.3)) ends.forEach((e) => (e.hosting = !e.hosting));
          join();
        }
      }
      settle();
      expectTogether(host, guest);
      const asked = seats.map((s) => s.session.asked.value);
      if (asked[0] || asked[1]) {
        expect(asked[0]!.ask).toEqual(asked[1]!.ask);
        expect(asked[0]!.mine).toBe(!asked[1]!.mine);
      }
      games += host.log.game;
    }
    expect(reloads).toBeGreaterThan(100);
    expect(games).toBeGreaterThan(200);
  });
});
