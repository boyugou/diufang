// A game with someone on another device. `Link` finds them, `Session` agrees with them on what
// has been played, and `Match` is the game on this board. A `Friend` holds the three together,
// and leaves enough in this browser to come back after a reload.

import { computed, signal } from '@preact/signals';
import { version } from '../../package.json';
import { audio } from '../audio';
import { Engine, type Side } from '../engine/engine';
import { encodeRule, netFor, type RuleSpec } from '../engine/rules';
import { L, lang, named, type Text } from '../i18n';
import { findCode, fits, fromCode, kindOf, markOf, noteIn, toCode } from '../net/code';
import { Link, type Ticket } from '../net/link';
import { cleanName, codec, hasBoard, PHRASES, type Ask, type Log, type Message, type Note, type Over, type Player, type State, type Terms } from '../net/protocol';
import { Session } from '../net/session';
import { awaitReply, handOver } from '../net/share';
import { LinkError, type Trouble } from '../net/trouble';
import { sifted, whole, yes } from '../readers';
import { go, on, route } from '../ui/route';
import { toast } from '../ui/toast';
import { FRIEND } from '../ui/words';
import { closes } from '../wechat';
import { BEAT, forget, hasPassed, isAhead, isBusy, isRecent, keep, lastKept, leftOf, ownKept, whenKept, type Kept } from './keepsake';
import { late, type Far, type Match } from './match';
import { ruling } from './notation';
import { choice, isBehind, kept, myName, records, remember, SCRAP, type Result, type Saved, type Seat, type Setup } from './store';
import { rulesModule } from './wasm';
import { desk, lay, leaveMatch, match, setupFrom, startMatch, table, takeBoard } from './world';

/** The friend is on another network, so public servers have to be asked for the way out of this one. */
export const distant = kept('distant', false, yes);
/** The invitations that two people have met by, the latest first. Nobody waits for an answer to them any more. */
const used = kept<number[]>('used', [], sifted(whole(0, 2 ** 32 - 1)));

export const friend = signal<Friend | null>(null);
/** Why nothing came of the last code, or `done` if another page of this browser goes on with it. */
export const refused = signal<Trouble | 'done' | null>(null);

const other = (s: Side) => (1 - s) as Side;
const me: Player = {
  get name() {
    return cleanName(myName.value);
  },
  get lang() {
    return lang.value;
  },
  app: version,
};

export class Friend implements Far {
  /** what their invitation said */
  readonly note = signal<Note | null>(null);
  /** their invitation, as long as the player has not said yes to it */
  readonly offer = signal<string | null>(null);
  /** the last phrase of either side */
  readonly said = signal<{ text: Text; mine: boolean; id: number } | null>(null);
  /** The code has been handed over, so that the other side has to do something now. */
  readonly sent = signal(false);
  /** the last invitation between the two, whoever wrote it */
  readonly by = signal(0);
  readonly name = computed(() => this.session.opponent.value?.name || this.note.value?.name || '');
  readonly here = computed(() => this.link.state.value === 'open');
  /** The two have found each other, at least once. */
  readonly met = computed(() => this.session.opponent.value !== null);
  readonly trouble = computed(() => this.session.trouble.value ?? this.link.trouble.value);
  /** What has to be handed over: the invitation, signed, or the reply to one. */
  readonly code = computed(() => {
    // It is still being made.
    if (/idle|preparing/.test(this.link.state.value)) return null;
    const { code = null, hosting } = this.link.ticket.value ?? {};
    const state = this.session.state.value;
    if (!code || !hosting || !state) return code;
    const { rule, clock } = state.log;
    return toCode(fromCode(code, 'invite'), undefined, { name: me.name, terms: { rule, clock, side: state.side } });
  });
  /** Whether the two can play by these rules, as far as is known. */
  canPlay = (rule: RuleSpec) => !this.session.opponent.value || hasBoard(this.session.opponent.value, rule);
  /** What a tab needs to be this player again. */
  private readonly keepsake = computed<Kept>(() => ({
    id: this.link.id,
    at: Date.now(),
    ticket: this.link.ticket.value,
    state: this.session.state.value,
    them: this.session.opponent.value,
    sent: this.sent.value || this.link.lapsed.value,
    by: this.by.value,
    open: this.here.value && this.link.isLive,
  }));

  private begun = false;
  private queue: Promise<unknown> = Promise.resolve();
  private stopWaiting = () => {};
  private stops?: (() => void)[];

  constructor(
    readonly link: Link<Message>,
    readonly session: Session,
    sent = false,
  ) {
    this.sent.value = sent;
    let foe = this.name.value;
    const beat = setInterval(() => link.isLive && put({ ...this.keepsake.value, at: Date.now() }), BEAT);
    session.onBegin = (before) => {
      this.begun = true;
      // It may have been with somebody else.
      if (before && this.breakOff(before, foe)) shelved();
      foe = this.name.value;
      if (!this.isShown) audio.play('phase');
      if (this.watched) return this.show();
      // It lies behind the page the player is on.
      if (match.value?.far === this) this.layOut();
      this.call(L('{who}来了，棋摆好了', '{Who} is here, and the board is ready', { who: this.who }));
    };
    const ended = () => L('这盘下完了', 'The game is over');
    session.onAct = (a) =>
      this.follow((m) => m.play(a), session.isOver ? ended() : session.isMyTurn ? L('{who}走了一步，等你呢', '{Who} has played and waits for you', { who: this.who }) : '');
    session.onCut = (n) => this.follow((m) => m.rewind(n), L('{who}答应了', '{Who} said yes', { who: this.who }));
    session.onEnd = (over) => this.follow((m) => this.finish(m, over), ended());
    session.onNo = () => toast(L('{who}不答应', '{Who} said no', { who: this.who }));
    session.onLapse = () => toast(L('他正好走了一步，刚才问的不算数了', 'They had just played, so your request no longer counts'), undefined, 4000);
    session.onSay = (i) => this.hear(i, false);
    this.stops = [
      claim(link.id, () => this.vanish()),
      link.ticket.subscribe((t) => {
        if (t?.code) this.by.value = markOf(t.hosting ? t.code : t.theirs);
        // A reply that is opened as a link arrives in another tab.
        this.stopWaiting();
        this.stopWaiting = awaitReply(link.invitations, (reply) => void this.complete(reply));
      }),
      () => this.stopWaiting(),
      link.lapsed.subscribe((l) => {
        // What has not gone out cannot lapse.
        if (l && !this.sent.value) link.lapsed.value = false;
        this.sent.value &&= !l;
      }),
      // This page may have slept, and then it hears of another one only when it loses the friend.
      this.keepsake.subscribe((k) => link.state.value !== 'closed' && (this.stops && this.isReplaced ? this.vanish() : put(k))),
      whenKept(() => this.isReplaced && this.vanish()),
      onLeaving(() => link.state.value !== 'closed' && put({ ...this.keepsake.value, open: false })),
      this.here.subscribe((here) => {
        const by = this.by.value;
        if (here && by && !used.value.includes(by)) used.value = [by, ...used.value.slice(0, 29)];
        const m = match.value;
        if (m?.far === this) m.paused.value = !here;
        if (here && this.begun && route.value.page === 'online') this.show();
      }),
      link.state.subscribe((s) => s === 'closed' && this.part()),
      session.asked.subscribe((a) => {
        if (!a || a.mine) return;
        audio.play('open');
        if (!this.watched) this.call(wish(this, a.ask));
      }),
      () => clearInterval(beat),
    ];
  }

  /** What they are called, for a sentence. */
  get who(): Text {
    return this.name.value ? named(this.name.value) : FRIEND;
  }
  /** They have left for good. */
  get gone() {
    return this.link.state.value === 'closed';
  }
  /** Nothing more will happen in this game. */
  private get isDone() {
    return this.session.isOver || this.gone;
  }
  /** There is a game that can go on. */
  get playing() {
    return this.met.value && this.session.state.value !== null && !this.isDone;
  }
  /** The game as far as it has got. */
  get sofar() {
    return sheet(this.session.state.value!, this.name.value);
  }
  /** Their invitation is back to the game that was interrupted, as far as one can tell from here. */
  get isBack() {
    const [note, them, log] = [this.note.value, this.session.opponent.value, this.session.state.value?.log];
    return !!note && !!them && !!log && note.name === them.name && `${encodeRule(note.terms.rule)}` === `${encodeRule(log.rule)}`;
  }
  /** They are waiting for an answer. */
  get asks() {
    return this.here.value && this.session.asked.value?.mine === false;
  }
  /** The player is looking at this game, or for the friend. */
  private get watched() {
    const { page } = route.value;
    return page === 'online' || (page === 'game' && match.value?.far === this);
  }

  // ---- for the match ----

  get id() {
    return idOf(this.session.state.value!.log);
  }
  act(action: number, left: number) {
    return this.session.play(action, left);
  }
  end(how: 'resign' | 'time' | 'slow') {
    if (how === 'resign') this.session.resign();
    else this.session.timeUp(how);
  }

  // ---- for the player ----

  /** Goes to the game, and puts it on the table if it is not there. */
  show() {
    // First of all, so that the page one comes from is done with the board: a lesson takes the hands away as it goes.
    go('game', undefined, route.value.page === 'online');
    if (!this.isShown) this.layOut();
  }
  /** Puts the game on the table, as far as it has got. */
  private layOut() {
    const { log } = this.session.state.value!;
    const game = this.sofar;
    const m = startMatch(game.setup, log.actions.length || log.cuts ? game : null, this);
    m.paused.value = !this.here.value;
    this.queue = Promise.resolve();
    if (log.over) this.finish(m, log.over);
    else if (this.gone && !this.session.isOver) m.breakOff();
  }
  /** A game will not go on. If it was not over yet, it goes into the book as far as it got. Returns whether it did. */
  private breakOff(s: State, foe = this.name.value): boolean {
    const m = match.value;
    if (m?.far === this && m.id === idOf(s.log)) m.breakOff();
    else enterOpen(s, foe);
    const { id, result } = records.value[0] ?? {};
    return id === idOf(s.log) && result!.how === 'open';
  }
  private get isShown() {
    const m = match.value;
    const { log, side } = this.session.state.value!;
    return m?.far === this && m.id === this.id && m.me === side && !!m.result.value === this.isDone && `${m.table.actions}` === `${log.actions}`;
  }

  /** The player has passed on the code, or says that the other one has it. */
  handedOver() {
    this.sent.value = true;
    this.link.lapsed.value = false;
  }
  /** The player wants to see it again. */
  showCode() {
    this.sent.value = false;
    if (isLost(this)) void step(() => write(this));
  }
  /** Takes the reply, in whatever text it came. Returns what is wrong with it, if anything. */
  async complete(text: string): Promise<Trouble | null> {
    try {
      await this.link.complete(text);
      return null;
    } catch (e) {
      if (e instanceof LinkError) return e.trouble;
      throw e;
    }
  }
  askBack() {
    const to = this.session.undoTo;
    if (to >= 0) this.session.ask({ what: 'undo', to });
  }
  /** Another game, with the sides swapped unless something else is chosen. */
  askAgain(terms?: Terms) {
    const { log, side } = this.session.state.value!;
    this.session.ask({ what: 'again', terms: terms ?? { rule: log.rule, clock: log.clock, side: other(side) } });
  }
  say(phrase: number) {
    if (this.session.say(phrase)) this.hear(phrase, true);
  }
  /** Goes, and says so. Returns whether that put an unfinished game into the book. */
  leave(): boolean {
    const s = this.session.state.value;
    const open = this.met.value && s !== null && this.breakOff(s);
    this.stop();
    this.link.close();
    forget(this.link.id);
    return open;
  }

  // ---- what comes from the other side ----

  /**
   * One thing after the other, each when the stones of the last one lie still. If the game is not on the
   * table, it is all there when it returns, and in the book if it is over. `news` is for a player who is
   * on another page.
   */
  private follow(run: (m: Match) => void, news: string) {
    const m = match.value;
    if (news && !this.watched) this.call(news);
    if (m?.far !== this) {
      const s = this.session.state.value!;
      const end = endOf(s.log);
      if (end) enter(s, this.name.value, end);
      return;
    }
    this.queue = this.queue
      .then(() => {
        if (match.value !== m) return;
        m.left.value = [...this.session.state.value!.log.left];
        run(m);
        return m.settled;
      })
      .catch(() => this.layOut());
  }

  private finish(m: Match, { how, by }: Over) {
    if (m.result.value) return;
    if (how === 'resign') return m.resign(by);
    if (how === 'draw') return m.agree();
    // Their clock was last heard of before this turn.
    const left: [number, number] = [...m.left.value];
    left[by] = how === 'time' ? 0 : Math.max(0, left[by] - m.setup.clock!.turn);
    m.left.value = left;
    m.flag(by, how);
  }

  private hear(phrase: number, mine: boolean) {
    const text = PHRASES[phrase];
    this.said.value = { text, mine, id: Date.now() };
    if (mine) return;
    audio.play('open');
    if (!this.watched) this.call(L('{who}：{says}', '{Who}: {says}', { who: this.who, says: text }));
  }

  /** For a player who is on another page meanwhile. */
  private call(text: string) {
    toast(text, { label: L('去看看', 'Go there'), run: () => this.show() });
  }

  private part() {
    forget(this.link.id);
    const gone = L('{who}走了', '{Who} has left', { who: this.who });
    const m = match.value;
    if (m?.far === this) return this.follow(() => m.result.value || m.breakOff(), gone);
    this.stop();
    if (!this.met.value) return;
    const s = this.session.state.value;
    if (s) this.breakOff(s);
    toast(gone);
  }

  /** Another page has found the friend again by another invitation, or was opened later, and goes on with this game. */
  private get isReplaced() {
    const k = lastKept();
    return !this.here.value && !!k && k.id !== this.link.id && isAhead(k, this.keepsake.value);
  }

  /** Another page of this browser goes on as this player. */
  private vanish() {
    const { watched } = this;
    this.stop();
    this.link.close(true);
    if (match.value?.far === this) leaveMatch();
    if (!watched) return;
    refused.value = 'moved';
    go('online', undefined, true);
  }

  private stop() {
    this.stops?.forEach((stop) => stop());
    if (friend.value === this) friend.value = null;
  }
}

const shelved = () => toast(L('先头那盘没下完，收在棋谱里了', 'Your unfinished game is in the game book'), undefined, 5000);
const idOf = ({ match, game }: Log) => match + game;

/** A game with `foe`, in the form in which the table and the book take it. */
function sheet({ log, side }: State, foe: string): Saved & { id: string } {
  const them: Seat = { kind: 'remote', name: foe };
  const you: Seat = { kind: 'human' };
  const net = netFor(log.rule);
  const setup: Setup = { ruleId: net?.exact ? net.id : null, rule: log.rule, seats: side ? [them, you] : [you, them], clock: log.clock };
  return { id: idOf(log), setup, actions: log.actions, left: log.left, hints: 0, undos: log.cuts };
}
/** Writes a game into the book that is not on the table. On the table, the match does that itself. */
function enter(s: State, foe: string, result: Result) {
  if (s.log.actions.length >= SCRAP) remember({ ...sheet(s, foe), date: Date.now(), result });
}
/** The same for one that nobody goes on with here. */
function enterOpen(s: State, foe: string) {
  if (!endOf(s.log)) enter(s, foe, { winner: 2, how: 'open' });
}
/** There is room for one game. That of another page, with somebody else, goes into the book before it is written over. */
function put(k: Kept) {
  const { id, them, state } = lastKept() ?? {};
  if (id !== k.id && them && state && state.log.match !== k.state?.log.match) enterOpen(state, them.name);
  keep(k);
}

/** How a game has ended, or null if it has not. */
function endOf({ rule, actions, clock, over }: Log): Result | null {
  desk.setRule(rule);
  desk.reset();
  actions.forEach((a) => desk.apply(a));
  if (!over) return ruling(desk);
  if (over.how === 'draw') return { winner: 2, how: 'agreed' };
  return over.how === 'resign' ? { winner: other(over.by), how: 'resign' } : late(over.by, over.how, clock!, desk.view());
}

/** What a request asks for, in words. */
export function wish(f: Friend, ask: Ask): string {
  const { who } = f;
  switch (ask.what) {
    case 'undo':
      return L('{who}想悔棋', '{Who} wants to take back a move', { who });
    case 'draw':
      return L('{who}说，和了吧', '{Who} offers a draw', { who });
    case 'again':
      return L('{who}想再来一盘', '{Who} wants another game', { who });
  }
}

// ---- meeting ----

/** The invitations that somebody may still answer, the last one first. */
const outOf = (t?: Ticket | null): string[] => (t?.hosting && t.code ? [t.code, ...(t.earlier ?? []).map((e) => e.invite)] : []);

let latest = 0;

/** Sets up a connection and the talk over it. Null if the player has started over meanwhile. */
async function connect(o: Partial<Kept>): Promise<Friend | null> {
  const run = ++latest;
  friend.value?.leave();
  if (match.value?.far) leaveMatch();
  const engine = await Engine.open(await rulesModule());
  const link = (o.ticket && (await Link.resume(codec, o.ticket))) || (await Link.create(codec));
  if (run !== latest) {
    link.close();
    return null;
  }
  // From here on it may open at any moment, so nothing may wait any more.
  const session = new Session(link, engine, me);
  if (o.state) session.restore(o.state);
  session.opponent.value = o.them ?? null;
  const f = new Friend(link, session, o.sent);
  const { hosting, theirs, code } = o.ticket ?? {};
  if (!hosting && theirs && code) f.note.value = noteIn(theirs);
  f.by.value ||= o.by ?? 0;
  return (friend.value = f);
}

/** Draws the board for the game to come. */
function spread(f: Friend, rule = f.session.state.value?.log.rule ?? f.note.value?.terms.rule) {
  if (!rule || !takeBoard()) return;
  lay(rule, 1.1);
  table.open(rule, { seconds: 0.5 });
}

/** Does one step of the meeting, and shows what went wrong unless the player has started over. */
async function step(run: () => Promise<unknown>) {
  refused.value = null;
  try {
    await run();
  } catch (e) {
    if (e instanceof LinkError) refused.value = e.trouble;
    else if ((e as Error).name !== 'AbortError') throw e;
  }
}

/** What was chosen on the setup page. */
function chosen(): Terms {
  choice.value = { ...choice.value, opponent: 'friend' };
  const { rule, clock, seats } = setupFrom();
  return { rule, clock, side: seats[0].kind === 'human' ? 0 : 1 };
}

/** What is left of an invitation from a page that is gone, if nobody has answered it. */
async function unanswered(): Promise<Partial<Kept>> {
  const k = lastKept();
  const { ticket = null, them, sent } = k ?? {};
  const isOut = outOf(ticket).length && !ticket!.theirs && !them;
  return k && isOut && isRecent(k) && (await isFree(k.id)) ? { ticket, sent } : {};
}

/**
 * This page has come back, and nobody can tell from its invitations where it is now. As long as it waits for the reply
 * to one that is still good, that does not matter: the page that has answered will be found from here.
 */
const isLost = (f: Friend) => f.link.hasMoved && !f.sent.value;

function write(f: Friend) {
  // Nobody has to hear of this device for an invitation that cannot be sent from here.
  f.link.stun = distant.value && !closes;
  return f.link.host();
}

/** Writes an invitation, to a new game or back to one that was interrupted. */
export const invite = () =>
  step(async () => {
    const now = friend.value;
    const f = now ?? (await connect(await unanswered()));
    if (!f) return;
    if (!f.session.state.value) {
      f.session.start(chosen());
      spread(f);
    }
    f.note.value = null;
    f.sent.value = false;
    if (now) f.link.lapsed.value = false;
    await write(f);
  });

/** From the setup page: asks the friend who is here for a game like this, or goes to invite one. */
export function challenge() {
  const f = friend.value;
  refused.value = null;
  if (f?.here.value) {
    const terms = chosen();
    // The setup page says why.
    if (!f.canPlay(terms.rule)) return go('setup');
    f.askAgain(terms);
    f.show();
    return;
  }
  // An invitation that is out stays good, whatever is played in the end.
  if (f && !f.met.value && f.link.ticket.value?.hosting) f.session.start(chosen());
  else if (f?.leave()) shelved();
  go('online');
}

/**
 * Opens what the address says: an invitation, the reply to one, or whatever this page was
 * doing with a friend. Where there is nothing, it writes an invitation.
 */
export async function open(text?: string) {
  await comeBack();
  if (friend.value?.gone) friend.value.leave();
  if (text) {
    const code = findCode(text) ?? text;
    return step(() => (kindOf(code) === 'reply' ? receive(code) : accept(code)));
  }
  const f = friend.value;
  if (f?.here.value && f.session.state.value) return f.show();
  if (f) spread(f);
  if (refused.value) return;
  if (f && isLost(f)) return step(() => write(f));
  // A code is out, or on its way.
  if (!f?.link.ticket.value?.code) await invite();
}

/** To where the two are: at the board, or with one of them waiting for the other. */
function resume(f: Friend) {
  // Between two networks they do not find each other before the friend has another reply, and that is not at the board.
  if (f.met.value && !f.link.lapsed.value) f.show();
  else if (f.link.ticket.value?.hosting) go('online', undefined, true);
  else spread(f);
}

async function accept(invitation: string) {
  const { routes } = fromCode(invitation, 'invite');
  const mark = markOf(invitation);
  const isIt = (by: number | undefined, t: Ticket | null) => by === mark || outOf(t).some((i) => markOf(i) === mark);
  const now = friend.value;
  // The same one again, from the chat or after a reload, or one's own.
  if (now && isIt(now.by.value, now.link.ticket.value) && (now.met.value || now.link.ticket.value?.code)) return resume(now);
  const k = now ? null : lastKept();
  if (k && isIt(k.by, k.ticket)) {
    // Another tab has it open. It stays there unless the player wants it here: a way out to another network belongs to that tab.
    if (!(await isFree(k.id))) throw new LinkError('there');
    const f = await connect(k);
    if (!f) return;
    if (f.playing || (!f.met.value && f.link.ticket.value?.code)) return resume(f);
    f.leave();
  }
  if (now?.playing && now.here.value) throw new LinkError('busy');
  if (used.value.includes(mark)) throw new LinkError('used');
  // The two may have lost each other in the middle of a game. That goes on, whoever invites.
  const f = now?.met.value && !now.here.value ? now : await connect({});
  if (!f) return;
  f.session.meetAgain();
  f.note.value = noteIn(invitation);
  f.sent.value = f.link.lapsed.value = false;
  f.link.stun = routes.some((r) => r.outer);
  // A public server is to hear of this device only if the player says so.
  f.offer.value = f.link.stun ? invitation : null;
  spread(f, f.note.value?.terms.rule);
  if (!f.offer.value) await f.link.join(invitation);
}
/** Accepts an invitation that cannot be answered without a public server. */
export const agree = (f: Friend) =>
  step(async () => {
    const invitation = f.offer.value;
    f.offer.value = null;
    if (invitation) await f.link.join(invitation);
  });

/** A reply that was opened as a link. The invitation waits in another tab, or in one that is gone. */
async function receive(reply: string) {
  fromCode(reply, 'reply');
  const isFor = (t?: Ticket | null) => outOf(t).some((i) => fits(reply, markOf(i)));
  const now = friend.value;
  if (now) {
    const trouble = await now.complete(reply);
    if (!trouble) return void (now.here.value && now.show());
    if (isFor(now.link.ticket.value)) throw new LinkError(trouble);
  }
  const k = lastKept();
  const ours = !!k && isFor(k.ticket);
  // This page can take over, which spares the player the search for the other one. But between two networks, only the
  // one that wrote the invitation leads out. If it sleeps, it takes the reply as soon as somebody looks at it.
  if (ours && (!k.ticket!.stun || (await isFree(k.id)))) {
    const f = await connect(k);
    if (!f) return;
    spread(f);
    return f.link.complete(reply);
  }
  if (await handOver(reply)) return void (refused.value = 'done');
  // The page that has it could not say anything else.
  if (ours && k.ticket!.earlier?.some((e) => e.lapsed && fits(reply, markOf(e.invite)))) throw new LinkError('stale');
  // The same reply again, or somebody else's to the same invitation, when it has done its work.
  if (!ours && k?.them && k.by && fits(reply, k.by)) throw new LinkError('there');
  if (!ours && used.value.length && fits(reply, used.value[0])) throw new LinkError('used');
  throw new LinkError('elsewhere');
}

/** Goes on here with what has moved to another page. */
export const takeBack = () =>
  step(async () => {
    const k = lastKept();
    const f = k && (await connect(k));
    if (!f) return invite();
    if (f.met.value) return f.show();
    spread(f);
    if (isLost(f)) await write(f);
  });

let back: Promise<void> | null = null;

/** What this tab was doing has come to its end in another one: the invitation has been answered, or the book knows how the game went on. */
function isSpent({ ticket, them, state }: Kept): boolean {
  if (!them) return outOf(ticket).some((i) => used.value.includes(markOf(i)));
  const known = state && records.value.find((r) => r.id === idOf(state.log));
  return !!known && isBehind({ ...sheet(state, ''), result: endOf(state.log) ?? { winner: 2, how: 'open' } }, known);
}

/**
 * Picks up what this tab was doing with a friend before it was reloaded, or the game of another tab: one that is gone, or
 * one where nobody is at the board. The player is here.
 */
export const comeBack = () =>
  (back ??= (async () => {
    const [own, last] = [ownKept(), lastKept()];
    let mine = own;
    // The browser may bring back an old tab, long after another one has gone on. What that wrote last counts, and as long as it is there, the friend is its own.
    const isOld = !!own && !!last && hasPassed(last, own);
    if (isOld) mine = last.id === own.id && (await isFree(own.id)) ? last : null;
    else if (own && own.id !== last?.id && isSpent(own)) {
      mine = null;
      forget(own.id);
    }
    const k = mine ?? (last?.them && ((await isFree(last.id)) || !isBusy(last)) ? last : null);
    // Where this page comes back, the other one may have stayed all the time, and they find each other as they are.
    const left = mine ?? (k && leftOf(k));
    if (friend.value) return;
    if (isOld && !k) {
      refused.value = 'moved';
      if (on('game') && !route.value.id) go('online', undefined, true);
    }
    if (!left) return;
    const f = await connect(left);
    if (f && left !== mine && !f.playing) f.leave();
  })());

// ---- one page at a time ----

function onLeaving(run: () => void) {
  window.addEventListener('pagehide', run);
  return () => window.removeEventListener('pagehide', run);
}

const lockOf = (id: string) => `diufang.friend.${id}`;

async function isFree(id: string): Promise<boolean> {
  try {
    return await navigator.locks.request(lockOf(id), { ifAvailable: true }, async (lock) => lock !== null);
  } catch {
    return false;
  }
}

/** Two pages with the same name would take the friend away from each other. The later one keeps it, and the earlier one is told. */
function claim(id: string, lost: () => void): () => void {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  navigator.locks?.request(lockOf(id), { steal: true }, () => held).catch((e: Error) => e.name === 'AbortError' && lost());
  return release;
}
