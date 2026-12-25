// How two browsers meet without a server.
//
// 1. The host's browser describes itself: a one-time name and password, the fingerprint of
//    its certificate, and the addresses it can be found at. `host()` packs this into an
//    invitation that the player hands over as a link, a QR code or plain text.
// 2. The guest's browser reads it in `join()`, starts looking for the host, and describes
//    itself in a reply, which has to travel back the same way.
// 3. The host takes the reply in `complete()`. Now both can find and recognise each other,
//    and they open an encrypted channel. Nothing passes through anyone else.
//
// While connected, each side keeps a spare connection ready and describes it to the other.
// When the line goes dead both turn to their spares, and meet again without new codes.
//
// A page that was reloaded, or a phone that slept, has lost its connections, but not its name
// and certificate. It makes new ones under the same name (`resume`), and calls from there.
// This works as long as the other side has stayed where it was. If both have moved, the two
// exchange codes again, by the same three calls and in either direction.

import { signal } from '@preact/signals';
import { keepAwake } from './awake';
import { newCertificate, storedCertificate } from './certificate';
import { findCode, fromCode, markOf, noteIn, toCode } from './code';
import type { Note } from './protocol';
import { leadsOut, type Name, type Peer } from './sdp';
import { LinkError, type Trouble } from './trouble';
import { canLink, Wire } from './wire';

export type LinkState =
  | 'idle'
  | 'preparing' // finding out where this device can be reached
  | 'waiting' // a code is out, and the other player has to do something with it
  | 'connecting' // both know of each other and are looking
  | 'open'
  | 'lost' // was open; looking for each other again
  | 'closed'; // one of the two has left

/** How messages travel. `decode` returns null for anything it does not accept. */
export interface Codec<M> {
  encode(m: M): string;
  decode(text: string): M | null;
}

/** What a page keeps, as JSON, to come back as the same peer after a reload. */
export interface Ticket {
  /** the name its certificate is stored under */
  id: string;
  stun: boolean;
  hosting: boolean;
  /** of the connection that comes next */
  name: Name;
  /** code of the one it belongs to on the other side; empty until an invitation is answered */
  theirs: string;
  /** the code that is out, until the two have met by it */
  code: string | null;
}

/** A connection that is being set up by hand. */
interface Attempt {
  wire: Wire;
  hosting: boolean;
  name: Name | null;
  invite: string;
  reply: string;
}

const BEAT = 2000;
/** no sign of life for this long, and the other side counts as lost */
const SILENCE = 7000;
/** how long it has to answer after this device itself was asleep */
const GRACE = 3000;
/** how long a device tries with connections that may be gone before it makes new ones */
const RETRY = 4000;
const SLOW = 20_000;
const STEADY = 10_000;
/** how long a device that waits for the other one keeps its screen on */
const TIRED = 600_000;

/** iPhones and iPads take the connections of a sleeping page away. Elsewhere they survive, and it is best to stay where the other side expects one. */
const forgetful = () => 'GestureEvent' in window && navigator.maxTouchPoints > 1;

// The first character of everything on the wire.
const PING = '?';
const PONG = '!';
const SPARE = '+';
const RENEW = '*'; // a spare as well, and the other side has to replace its own
const BYE = '-';
const MESSAGE = ':';

/** A connection to one other player that survives interruptions. */
export class Link<M> {
  readonly state = signal<LinkState>('idle');
  /** What is in the way, if anything. It is also set while the link is still trying. */
  readonly trouble = signal<Trouble | null>(null);
  /** Changes several times during a game. The last one is what `resume` takes. */
  readonly ticket = signal<Ticket | null>(null);
  /** true on the side that made the invitation */
  hosting = false;
  /**
   * Called whenever the two are connected, for the first time or again. What was sent just
   * before an interruption may not have arrived, so both should say where they stand.
   */
  onOpen = () => {};
  onMessage: (m: M) => void = () => {};

  private wire: Wire | null = null;
  private next: Attempt | null = null;
  private spare: Wire | null = null;
  private spareName: Name | null = null;
  private theirSpare = '';
  private spareInUse = false;

  // Milliseconds since 1970: the other clock stands still on some devices while they sleep.
  private heard = 0;
  private beaten = 0;
  private woken = 0;
  /** when it opened, or began to look for the other side */
  private since = 0;
  private beating?: ReturnType<typeof setInterval>;
  /** Something happened to this device after which its connections may be gone without a word. */
  private shaken = false;

  private constructor(
    private codec: Codec<M>,
    /**
     * Asks a public server for this device's outer address, which can connect players on
     * different networks. That server learns the address, and the game then depends on it.
     */
    public stun: boolean,
    private certificate: RTCCertificate,
    /** the same after a reload */
    readonly id: string,
  ) {}

  static async create<M>(codec: Codec<M>, stun = false): Promise<Link<M>> {
    if (!canLink()) throw new LinkError('unsupported');
    // It begins with the time, so that one can tell which of two links is younger.
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return new Link(codec, stun, await newCertificate(id), id);
  }

  /**
   * Comes back after a reload: to a code that is out, or to a game, looking for the other side
   * if that still waits. Null if this page cannot be that peer any more.
   */
  static async resume<M>(codec: Codec<M>, ticket: Ticket): Promise<Link<M> | null> {
    const certificate = canLink() ? await storedCertificate(ticket.id) : null;
    if (!certificate) return null;
    const { stun, id, hosting, name, theirs, code } = ticket;
    const link = new Link(codec, stun, certificate, id);
    link.hosting = hosting;
    link.watch();
    if (code === null) {
      link.spareName = name;
      link.theirSpare = theirs;
      link.go('lost');
      link.replaceSpare();
    } else {
      const [invite, reply] = hosting ? [code, theirs] : [theirs, code];
      link.replaceAttempt({ hosting, name, invite, reply });
      link.go(hosting && reply ? 'connecting' : 'waiting');
      if (hosting && !reply) void link.readdress();
    }
    link.keepTicket();
    return link;
  }

  /** Makes an invitation. While nobody has answered, another one goes by the same name, so that the reply to either fits. */
  async host(note: Note | null = null): Promise<string> {
    const { next } = this;
    const as = next?.hosting && !next.reply ? next.name : null;
    const attempt = this.begin(true);
    const { wire } = attempt;
    const me = await this.current(attempt, wire.offer(as ?? undefined).then(() => wire.describe()));
    if (!me.routes.length) throw this.drop('offline');
    if (this.stun && !me.routes.some(leadsOut)) throw this.drop('hidden');
    attempt.invite = toCode(me, undefined, note);
    return this.handOut(attempt, me);
  }

  /** Takes an invitation, in any text around it, and makes the reply. To the same one with other addresses, it goes by the same name. */
  async join(text: string): Promise<string> {
    const invite = read(text);
    const host = fromCode(invite, 'invite');
    const { next } = this;
    const as = next && !next.hosting && next.invite && markOf(next.invite) === markOf(invite) ? next.name : null;
    const attempt = this.begin(false);
    const { wire } = attempt;
    const me = await this.current(attempt, wire.answer(host, false, as ?? undefined).then(() => wire.describe()));
    if (!me.routes.length && !host.routes.length) throw this.drop('offline');
    if (this.stun && !me.routes.some(leadsOut)) throw this.drop('hidden');
    attempt.invite = invite;
    attempt.reply = toCode(me, invite);
    return this.handOut(attempt, me);
  }

  /** Takes the reply to the last invitation. The link opens when the two have found each other. */
  async complete(text: string): Promise<void> {
    const reply = read(text);
    const { next } = this;
    const guest = fromCode(reply, 'reply', next?.hosting ? next.invite : undefined);
    // It may come twice, by different ways.
    if (reply === next?.reply || this.state.value === 'open') return;
    // An invitation is good for one reply, and void once this side has joined someone else's.
    if (!next?.hosting || !next.invite || next.reply) throw new LinkError('expired');
    next.reply = reply;
    this.go('connecting');
    this.keepTicket();
    if (this.shaken && forgetful()) return this.renew();
    await next.wire.accept(guest, true).catch(() => {
      if (this.next === next) throw this.drop('expired');
    });
  }

  /** Gives up on the codes that are out. An interrupted game goes on looking for its other half. */
  cancel() {
    if (this.next) this.drop(null);
  }

  /** The other side was heard a moment ago. A device that wakes up takes a few seconds to notice that a line is dead. */
  get isLive(): boolean {
    return this.state.value === 'open' && this.heard > this.woken && Date.now() - this.heard < SILENCE;
  }

  /** False if there is no one to send it to right now. */
  send(m: M): boolean {
    if (this.state.value !== 'open') return false;
    this.wire!.send(MESSAGE + this.codec.encode(m));
    return true;
  }

  /** Leaves for good, and says so. `quiet` is for a page that another one has taken over from. */
  close(quiet = false) {
    if (!quiet) this.wire?.send(BYE);
    this.end(null);
  }

  // ---- codes ----

  private begin(hosting: boolean): Attempt {
    if (this.state.value === 'open') this.close();
    this.next?.wire.close();
    this.next = this.attempt({ hosting, name: null, invite: '', reply: '' });
    this.watch();
    this.go('preparing');
    return this.next;
  }

  private attempt(a: Omit<Attempt, 'wire'>): Attempt {
    const attempt: Attempt = { ...a, wire: new Wire(this.stun, this.certificate) };
    attempt.wire.onOpen = () => {
      this.hosting = a.hosting;
      this.next = null;
      this.spare?.retire();
      this.adopt(attempt.wire);
    };
    attempt.wire.onDead = () => this.drop(this.state.value === 'connecting' ? this.nowhere : 'expired');
    return attempt;
  }

  /** Puts a new connection in the place of the one the codes were made for. */
  private replaceAttempt(a: Omit<Attempt, 'wire'>) {
    this.next?.wire.close();
    const attempt = (this.next = this.attempt(a));
    const { wire } = attempt;
    const meeting = a.hosting
      ? wire.offer(a.name!).then(() => (a.reply ? wire.accept(fromCode(a.reply, 'reply'), true) : undefined))
      : wire.answer(fromCode(a.invite, 'invite'), false, a.name!);
    meeting.catch(() => this.next === attempt && this.drop('expired'));
  }

  /** The addresses in an invitation are gone with the page that wrote it. This one writes its own into it, and the name stays. */
  private async readdress() {
    const { next } = this;
    const me = await next!.wire.describe().catch(() => null);
    if (this.next !== next || next!.reply || !me?.routes.length || (this.stun && !me.routes.some(leadsOut))) return;
    next!.invite = toCode(me, undefined, noteIn(next!.invite));
    this.keepTicket();
  }

  /** Waits until this side has described itself, unless the player has started over since. */
  private async current(attempt: Attempt, me: Promise<Peer>): Promise<Peer> {
    const result = await me.catch(() => null);
    if (this.next !== attempt) throw new DOMException('Started over', 'AbortError');
    if (!result) throw this.drop('unsupported');
    return result;
  }

  private handOut(attempt: Attempt, { user, pass }: Name): string {
    attempt.name = { user, pass };
    this.go('waiting');
    this.keepTicket();
    return attempt.hosting ? attempt.invite : attempt.reply;
  }

  private drop(trouble: Trouble | null) {
    this.next?.wire.close();
    this.next = null;
    const interrupted = this.wire !== null || this.spare !== null;
    if (this.state.value !== 'open') this.go(interrupted ? 'lost' : 'idle', trouble);
    if (!interrupted) {
      this.ticket.value = null;
      this.rest();
    }
    this.keepTicket();
    return new LinkError(trouble ?? 'expired');
  }

  // ---- the line ----

  private adopt(wire: Wire) {
    this.wire?.retire();
    this.wire = wire;
    this.spare = null;
    this.theirSpare = '';
    wire.onText = (text) => this.hear(text);
    wire.onDead = () => this.lose('gone');
    this.heard = Date.now();
    void this.prepareSpare();
    this.reopen();
  }

  private reopen() {
    this.go('open');
    // Codes that were being exchanged meanwhile are no longer needed. They get a moment,
    // because the other side may have connected by them at this very instant.
    const late = this.next;
    if (late) setTimeout(() => this.next === late && (late.wire.close(), (this.next = null)), GRACE);
    this.keepTicket();
    this.onOpen();
  }

  private lose(trouble: Trouble) {
    if (this.state.value !== 'open') return;
    this.go('lost', trouble);
    if (this.shaken && forgetful()) return this.renew();
    const { spare, theirSpare } = this;
    if (spare && theirSpare && !this.spareInUse) this.turnTo(spare, spare.accept(fromCode(theirSpare, 'invite'), this.hosting));
  }

  private newSpare(): Wire {
    this.spare?.close();
    const spare = (this.spare = new Wire(this.stun, this.certificate));
    this.spareInUse = false;
    spare.onOpen = () => this.adopt(spare);
    return spare;
  }

  private async prepareSpare(mark = SPARE) {
    const spare = this.newSpare();
    const me = await spare
      .offer()
      .then(() => spare.describe())
      .catch(() => null);
    if (!me || this.spare !== spare) return;
    this.spareName = { user: me.user, pass: me.pass };
    this.wire?.send(mark + toCode(me));
    this.keepTicket();
  }

  private turnTo(spare: Wire, meeting: Promise<void>) {
    this.spareInUse = true;
    meeting.catch(() => this.spare === spare && (this.trouble.value = this.nowhere));
  }

  /** The other side waits for this one's spare. Only the name counts, wherever that calls from. */
  private replaceSpare() {
    const { spareName, theirSpare } = this;
    if (!spareName || !theirSpare) return;
    const spare = this.newSpare();
    this.turnTo(spare, spare.answer(fromCode(theirSpare, 'invite'), this.hosting, spareName));
  }

  /** Notes down what it takes to come back as the same peer. */
  private keepTicket() {
    const { id, stun, hosting, next, spareName, theirSpare } = this;
    if (next?.name && this.state.value !== 'open') {
      const [code, theirs] = next.hosting ? [next.invite, next.reply] : [next.reply, next.invite];
      this.ticket.value = { id, stun, hosting: next.hosting, name: next.name, theirs, code };
    } else if (spareName && theirSpare) {
      this.ticket.value = { id, stun, hosting, name: spareName, theirs: theirSpare, code: null };
    }
  }

  // ---- keeping watch ----

  private watch() {
    if (this.beating) return;
    this.beaten = Date.now();
    this.beating = setInterval(() => this.beat(), BEAT);
    document.addEventListener('visibilitychange', this.wake);
    window.addEventListener('online', this.shake);
  }

  private rest() {
    clearInterval(this.beating);
    this.beating = undefined;
    document.removeEventListener('visibilitychange', this.wake);
    window.removeEventListener('online', this.shake);
  }

  private beat() {
    const now = Date.now();
    // Timers stop while a phone sleeps. That silence was ours, not theirs.
    if (Math.abs(now - this.beaten) > 3 * BEAT) {
      this.woken = now;
      this.heard = now - SILENCE + GRACE;
      if (forgetful()) this.shake();
    }
    this.beaten = now;
    this.wire?.send(PING);
    if (this.state.value === 'open') {
      if (now - this.heard > SILENCE) this.lose('silent');
      // The old line came back by itself. A spare is good for one meeting, and calling
      // the other side's has used that one up too, even if it never answered.
      else if (this.spareInUse && now - this.since > STEADY) void this.prepareSpare(RENEW);
      return;
    }
    const looking = this.state.value === 'lost' || this.state.value === 'connecting';
    if (this.shaken && now - this.since > RETRY && (looking || this.next?.hosting === false)) this.renew();
    if (looking && now - this.since > SLOW) this.trouble.value = this.nowhere;
    if (now - this.since > TIRED) keepAwake(false);
  }

  private shake = () => {
    this.shaken = true;
    if (this.state.value !== 'open') this.since = Date.now();
  };

  /** Makes new connections in the place of those that are as good as gone. */
  private renew() {
    this.shaken = false;
    if (this.next?.name) this.replaceAttempt(this.next);
    this.replaceSpare();
  }

  private wake = () => {
    if (document.visibilityState === 'visible') this.beat();
  };

  /** Nobody answers, and what to do about it depends on where the other side is. */
  private get nowhere(): Trouble {
    return this.stun ? 'apart' : 'unreachable';
  }

  private hear(text: string) {
    const now = Date.now();
    // What comes in at the very moment of waking up was sent before, and proves nothing.
    if (now - this.woken > BEAT / 2) {
      this.heard = now;
      this.shaken = false;
    }
    if (this.state.value !== 'open') this.reopen();
    switch (text[0]) {
      case PING:
        return this.wire?.send(PONG);
      case SPARE:
      case RENEW:
        try {
          fromCode(text.slice(1), 'invite');
        } catch {
          return;
        }
        this.theirSpare = text.slice(1);
        this.keepTicket();
        if (text[0] === RENEW) void this.prepareSpare();
        return;
      case BYE:
        return this.end('left');
      case MESSAGE: {
        const m = this.codec.decode(text.slice(1));
        if (m !== null) this.onMessage(m);
      }
    }
  }

  private end(trouble: Trouble | null) {
    this.rest();
    this.wire?.retire();
    this.next?.wire.close();
    this.spare?.close();
    this.wire = this.next = this.spare = this.ticket.value = null;
    this.go('closed', trouble);
  }

  private go(state: LinkState, trouble: Trouble | null = null) {
    if (state !== this.state.value) this.since = Date.now();
    this.state.value = state;
    this.trouble.value = trouble;
    keepAwake(state !== 'idle' && state !== 'closed');
  }
}

function read(text: string): string {
  const code = findCode(text);
  if (!code) throw new LinkError('damaged');
  return code;
}
