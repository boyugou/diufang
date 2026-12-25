import { beforeEach, expect, it, vi } from 'vitest';
import type { Name, Peer } from '../src/net/sdp';

/** Connections that know by what name they go, where they are and whom they look for, and nothing else. */
const net = vi.hoisted(() => {
  const now = { at: 10, names: 0, found: false };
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
    seeks: Peer | null = null;
    closed = false;
    found = now.found;
    private at = now.at;
    constructor(private stun: boolean) {
      wires.push(this);
    }
    async offer(as?: Name) {
      this.name = as ?? fresh();
    }
    async answer(offer: Peer, _first: boolean, as?: Name) {
      this.name = as ?? fresh();
      this.seeks = offer;
    }
    async accept(answer: Peer) {
      if (this.seeks) throw new Error('A connection takes one answer');
      this.seeks = answer;
    }
    call(answer: Peer) {
      if (this.seeks?.pass !== answer.pass) throw new Error('Somebody else');
      this.seeks = answer;
    }
    async describe(): Promise<Peer> {
      await new Promise((done) => setTimeout(done));
      const outer = this.stun && !this.found ? [{ address: `9.9.9.${this.at}`, port: 50000, outer: true }] : [];
      return { ...this.name, print: 'ab'.repeat(32), routes: [{ address: `192.168.1.${this.at}`, port: 40000, outer: false }, ...outer] };
    }
    send() {}
    close() {
      this.closed = true;
    }
    retire() {}
  }
  return { now, wires, Wire };
});
vi.mock('../src/net/wire', () => ({ canLink: () => true, Wire: net.Wire }));
vi.mock('../src/net/certificate', () => ({ newCertificate: async () => ({}), storedCertificate: async () => ({}) }));
vi.mock('../src/net/awake', () => ({ keepAwake() {} }));
for (const name of ['window', 'document']) vi.stubGlobal(name, { addEventListener() {}, removeEventListener() {} });

type Wire = InstanceType<typeof net.Wire>;
const { fromCode, markOf } = await import('../src/net/code');
const { Link } = await import('../src/net/link');
const codec = { encode: String, decode: (text: string) => text };
const device = (stun = false) => Link.create(codec, stun);
type Device = Awaited<ReturnType<typeof device>>;
/** What is left of a page when it is gone, and somewhere else is opened again. */
const again = async (page: Device) => {
  net.now.at += 10;
  return (await Link.resume(codec, JSON.parse(JSON.stringify(page.ticket.value))))!;
};
/** The connection that has been made last. */
const last = () => net.wires[net.wires.length - 1];
const whereTo = (peer: Peer) => peer.routes.map((r) => r.address);
/** They look for each other by the right names, and each where the other one is. */
const meet = async (a: Wire, b: Wire) => {
  expect([a.closed, b.closed]).toEqual([false, false]);
  expect([a.seeks?.pass, b.seeks?.pass]).toEqual([b.name.pass, a.name.pass]);
  const isKnown = async (to: Wire, by: Wire) => whereTo(await to.describe()).some((r) => whereTo(by.seeks!).includes(r));
  return [await isKnown(a, b), await isKnown(b, a)];
};

beforeEach(() => {
  Object.assign(net.now, { at: 10, found: false });
  net.wires.length = 0;
});

it('takes the reply to any of the last four invitations, by the connection that each was made for', async () => {
  for (const stun of [false, true]) {
    for (const which of [0, 1, 2, 3]) {
      const [host, guest] = [await device(stun), await device(stun)];
      const out: [string, Wire][] = [];
      for (let i = 0; i < 4; i++) out.push([await host.host(), last()]);
      expect(new Set(out.map(([invite]) => markOf(invite))).size).toBe(4);
      const [invite, wire] = out[which];
      await host.complete(await guest.join(invite));
      expect(await meet(wire, last()), `number ${which + 1}`).toEqual([true, true]);
      expect(host.ticket.value).toMatchObject({ hosting: true, code: invite });
      last().onOpen();
      wire.onOpen();
      expect(out.map(([, w]) => w.closed)).toEqual(out.map(([, w]) => w !== wire));
    }
  }
});

it('keeps no more than four connections, and close by some names besides', async () => {
  for (const stun of [false, true]) {
    const [host, guest] = [await device(stun), await device(stun)];
    const first = await host.host();
    const wire = last();
    for (let i = 0; i < 4; i++) await host.host();
    expect(wire.closed).toBe(true);
    const reply = await guest.join(first);
    const there = last();
    if (stun) {
      await expect(host.complete(reply)).rejects.toMatchObject({ trouble: 'stale' });
      continue;
    }
    await host.complete(reply);
    expect(await meet(last(), there)).toEqual([true, true]);
  }
});

it('takes the reply to an invitation close by, however often its page has come back', async () => {
  for (const isSeen of [false, true]) {
    let host = await device();
    const reply = await (await device()).join(await host.host());
    const there = last();
    for (let i = 0; i < 9; i++) {
      host = await again(host);
      expect([host.state.value, host.hasMoved, host.lapsed.value]).toEqual(['waiting', true, false]);
      // Whoever only waits for the reply has no need of another one.
      if (isSeen) await host.host();
      expect(host.hasMoved).toBe(!isSeen);
      expect(host.invitations).toHaveLength(isSeen ? i + 2 : 1);
    }
    await host.complete(reply);
    expect(await meet(last(), there)).toEqual([false, true]);
  }
});

it('comes back with an invitation that is out, takes the reply to it, and writes one that says where it is now', async () => {
  const [before, guest, other] = [await device(), await device(), await device()];
  const first = await before.host();
  const reply = await guest.join(first);
  const there = last();

  const after = await again(before);
  expect(after.invitations).toEqual([first]);
  const second = await after.host();
  const here = last();
  expect([first, second].map((c) => whereTo(fromCode(c, 'invite')))).toEqual([['192.168.1.10'], ['192.168.1.20']]);
  // Whoever has seen the first one, in whatever version, must not take the second for the same.
  expect(markOf(second)).not.toBe(markOf(first));
  expect(after.invitations).toEqual([second, first]);

  await after.complete(reply);
  // The host finds the guest, and that is enough where no router is in between.
  expect(await meet(last(), there)).toEqual([false, true]);
  // The guest has closed the page as well, and answers the second one.
  await after.complete(await other.join(second));
  expect(await meet(here, last())).toEqual([true, true]);
});

it('says at once that a page which is gone cannot be found from another network', async () => {
  const [before, guest] = [await device(true), await device(true)];
  const first = await before.host();
  const reply = await guest.join(first);
  const after = await again(before);
  expect([after.lapsed.value, after.invitations]).toEqual([true, []]);
  await expect(after.complete(reply)).rejects.toMatchObject({ trouble: 'stale' });
  const second = await after.host();
  await expect(after.complete(reply)).rejects.toMatchObject({ trouble: 'stale' });
  expect(after.state.value).toBe('waiting');
  const wire = last();
  await after.complete(await guest.join(second));
  expect(await meet(wire, last())).toEqual([true, true]);
});

it('answers under the same name after a reload, and the host finds the guest where that is now', async () => {
  for (const stun of [false, true]) {
    // The host has taken the first reply already, or gets both, or only the second.
    for (const taken of [true, false]) {
      const [host, before] = [await device(stun), await device(stun)];
      const invite = await host.host();
      const wire = last();
      const first = await before.join(invite);
      if (taken) await host.complete(first);
      const after = await again(before);
      expect(after.lapsed.value).toBe(stun);
      if (stun) expect(after.state.value).toBe('preparing');
      await vi.waitFor(() => expect(after.ticket.value!.code).not.toBe(first));
      expect(after.state.value).toBe('waiting');
      await host.complete(after.ticket.value!.code!);
      expect(await meet(wire, last())).toEqual([true, true]);
    }
  }
});

it('looks for the last one who has answered', async () => {
  const [host, one, two] = [await device(), await device(), await device()];
  const invite = await host.host();
  await host.complete(await one.join(invite));
  await host.complete(await two.join(invite));
  const there = net.wires[net.wires.length - 2];
  expect(await meet(last(), there)).toEqual([true, true]);
});

it('answers a host whom it has reached already, though no server has told it its address', async () => {
  const [host, guest] = [await device(true), await device(true)];
  const invite = await host.host();
  const wire = last();
  net.now.found = true;
  await host.complete(await guest.join(invite));
  expect(wire.seeks!.pass).toBe(last().name.pass);
});

it('is no longer the host once it answers somebody', async () => {
  const [host, guest, third] = [await device(), await device(), await device()];
  const mine = await host.host();
  const reply = await guest.join(mine);
  await host.join(await third.host());
  expect(host.invitations).toEqual([]);
  await expect(host.complete(reply)).rejects.toMatchObject({ trouble: 'expired' });
});
