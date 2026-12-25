import { beforeEach, expect, it, vi } from 'vitest';
import { presetById } from '../src/engine/rules';
import type { Note } from '../src/net/protocol';
import type { Name, Peer } from '../src/net/sdp';

/** Connections that know by what name they go, where they are and whom they look for, and nothing else. */
const net = vi.hoisted(() => {
  const now = { at: 10, names: 0 };
  const wires: Wire[] = [];
  const fresh = (): Name => {
    const n = String(++now.names).padStart(4, '0');
    return { user: n, pass: `passwordOfConnection${n}` };
  };
  class Wire {
    onOpen = () => {};
    onText = () => {};
    onDead = () => {};
    name!: Name;
    seeks: string | null = null;
    private at = now.at;
    constructor() {
      wires.push(this);
    }
    async offer(as?: Name) {
      this.name = as ?? fresh();
    }
    async answer(offer: Peer, _first: boolean, as?: Name) {
      this.name = as ?? fresh();
      this.seeks = offer.pass;
    }
    async accept(answer: Peer) {
      this.seeks = answer.pass;
    }
    async describe(): Promise<Peer> {
      return { ...this.name, print: 'ab'.repeat(32), routes: [{ address: `192.168.1.${this.at}`, port: 40000, outer: false }] };
    }
    send() {}
    close() {}
    retire() {}
  }
  return { now, wires, Wire };
});
vi.mock('../src/net/wire', () => ({ canLink: () => true, Wire: net.Wire }));
vi.mock('../src/net/certificate', () => ({ newCertificate: async () => ({}), storedCertificate: async () => ({}) }));
vi.mock('../src/net/awake', () => ({ keepAwake() {} }));
for (const name of ['window', 'document']) vi.stubGlobal(name, { addEventListener() {}, removeEventListener() {} });

const { fromCode, markOf, noteIn } = await import('../src/net/code');
const { Link } = await import('../src/net/link');
const codec = { encode: String, decode: (text: string) => text };
const device = () => Link.create(codec);
/** The connection that a device has made last. */
const last = () => net.wires[net.wires.length - 1];
const meet = (a: InstanceType<typeof net.Wire>, b: InstanceType<typeof net.Wire>) => a.seeks === b.name.pass && b.seeks === a.name.pass;
const whereTo = (code: string) => fromCode(code, 'invite').routes.map((r) => r.address);

beforeEach(() => {
  net.now.at = 10;
  net.wires.length = 0;
});

it('takes the reply to any of the invitations that went out before somebody answered', async () => {
  for (const which of [0, 1, 2]) {
    const [host, guest] = [await device(), await device()];
    const out = [await host.host(), await host.host(), await host.host()];
    const here = last();
    const reply = await guest.join(out[which]);
    await host.complete(reply);
    expect(meet(here, last()), `number ${which + 1}`).toBe(true);
    host.close();
    guest.close();
  }
});

it('gives an invitation the addresses of the page that has come back with it, and leaves the rest', async () => {
  const note: Note = { name: '建国', terms: { rule: presetById('wufang')!.engine, clock: null, side: 1 } };
  const before = await device();
  const invitation = await before.host(note);
  const guest = await device();
  const reply = await guest.join(invitation);
  const there = last();

  net.now.at = 20;
  const after = (await Link.resume(codec, before.ticket.value!))!;
  const here = last();
  await vi.waitFor(() => expect(after.ticket.value!.code).not.toBe(invitation));
  const again = after.ticket.value!.code!;
  expect([whereTo(invitation), whereTo(again)]).toEqual([['192.168.1.10'], ['192.168.1.20']]);
  expect(markOf(again)).toBe(markOf(invitation));
  expect(noteIn(again)).toEqual(noteIn(invitation));
  await after.complete(reply);
  expect(meet(here, there)).toBe(true);
});

it('answers by one name whoever invites again from another place, so that either reply fits', async () => {
  for (const which of [0, 1]) {
    net.now.at = 10;
    const [host, guest] = [await device(), await device()];
    const first = await host.host();
    const replies = [await guest.join(first)];
    net.now.at = 30;
    const second = await host.host();
    const here = last();
    replies.push(await guest.join(second));
    await host.complete(replies[which]);
    expect(replies[0]).not.toBe(replies[1]);
    expect(meet(here, last()), `reply ${which + 1}`).toBe(true);
  }
});

it('invites under a new name once somebody has answered, and answers everybody by another', async () => {
  const [host, guest] = [await device(), await device()];
  const first = await host.host();
  await host.complete(await guest.join(first));
  const next = await host.host();
  expect(markOf(next)).not.toBe(markOf(first));
  const one = last().name;
  await guest.join(next);
  await guest.join(await (await device()).host());
  expect(new Set([one, ...net.wires.map((w) => w.name)].map((n) => n.pass)).size).toBeGreaterThan(4);
  await expect(host.complete(await guest.join(first))).rejects.toMatchObject({ trouble: 'stale' });
});
