// Runs the connection between two devices through its paces, in whatever browser opens this page.
// Each end is a frame of its own, so that it can really be reloaded. Both are on one machine, so
// this says nothing about networks. ?stun also asks the public servers.
import { Link, type LinkState, type Ticket } from '../src/net/link';
import { qr } from '../src/net/qr';

declare global {
  interface Window {
    Link: typeof Link;
  }
}
const $ = (id: string) => document.getElementById(id)!;
const query = new URLSearchParams(location.search);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const codec = { encode: JSON.stringify, decode: (text: string): number | null => (/^\d{1,6}$/.test(text) ? +text : null) };

class End {
  link!: Link<number>;
  got: number[] = [];
  sent = 0;
  private frame = document.body.appendChild(document.createElement('iframe'));

  /** Loads its page, again if there was one, and comes back with what the last one has kept. */
  async load(kept?: Ticket) {
    await new Promise((r) => {
      this.frame.onload = r;
      this.frame.src = `net.html?end=${performance.now()}`;
    });
    const Theirs = this.frame.contentWindow!.Link;
    const link = kept ? await Theirs.resume(codec, kept) : await Theirs.create(codec, query.has('stun'));
    if (!link) return false;
    this.link = link;
    this.link.onMessage = (n) => this.got.push(n);
    return true;
  }
  until(state: LinkState): Promise<number> {
    const start = performance.now();
    return new Promise((done, fail) => {
      const late = setTimeout(() => fail(new Error(`${state} did not come, but ${this.link.state.value}`)), 30_000);
      this.link.state.subscribe((s) => {
        if (s !== state) return;
        clearTimeout(late);
        done(performance.now() - start);
      });
    });
  }
  say(times: number) {
    for (let i = 0; i < times; i++) if (this.link.send(this.sent)) this.sent++;
  }
}

function report(what: string, result: string, good = true) {
  const row = document.createElement('tr');
  for (const text of [what, result]) row.insertCell().textContent = text;
  row.toggleAttribute('data-bad', !good);
  $('log').append(row);
  if (!good) throw new Error(what);
}
async function meet(what: string, a: End, b: End) {
  const ms = await Promise.all([a.until('open'), b.until('open')]);
  report(what, `${Math.round(Math.max(...ms))} ms`);
}
async function talk(a: End, b: End, times: number) {
  const ends = [
    { end: a, from: a.got.length, first: b.sent },
    { end: b, from: b.got.length, first: a.sent },
  ];
  a.say(times);
  b.say(times);
  await sleep(600);
  const good = ends.every(({ end, from, first }) => {
    const got = end.got.slice(from);
    return got.length === times && got.every((n, i) => n === first + i);
  });
  report('Talking', good ? `${times} messages each way, in order` : ends.map(({ end, from }) => `${end.got.length - from} of ${times}`).join(' and '), good);
}
function show(code: string) {
  const rows = qr(code);
  const path = rows.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  $('codes').insertAdjacentHTML('beforeend', `<svg viewBox="-3 -3 ${rows.length + 6} ${rows.length + 6}"><path d="${path}"/></svg>`);
}

async function run() {
  const [host, guest] = [new End(), new End()];
  await Promise.all([host.load(), guest.load()]);
  const invite = await host.link.host();
  const reply = await guest.link.join(invite);
  [invite, reply].forEach(show);
  report('Codes', `${invite.length} and ${reply.length} characters`);
  await host.link.complete(reply);
  await meet('Meeting', host, guest);
  await talk(host, guest, 100);
  for (const end of [guest, host]) {
    // By now each side has told the other about its spare connection.
    await sleep(1500);
    if (!(await end.load(end.link.ticket.value!))) return report('Reloading', 'This browser does not keep who it was.', false);
    await meet(end === guest ? 'After the guest was reloaded' : 'After the host was reloaded', host, guest);
    await talk(host, guest, 100);
  }
  host.link.close();
  await guest.until('closed');
  report('Leaving', `The other side knows: ${guest.link.trouble.value}`, guest.link.trouble.value === 'left');
}

if (query.has('end')) window.Link = Link;
else
  run().then(
    () => ($('end').textContent = 'All good.'),
    (e: Error) => {
      $('end').textContent = `Failed: ${e.message}`;
      $('end').dataset.bad = '';
    },
  );
