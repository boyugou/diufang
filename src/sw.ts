// Keeps the whole game on the device, so that it opens without a connection. A new version is
// fetched while the old one is being played, and waits until no window uses that any more or
// until the player asks for it. scripts/web.mjs puts the three constants in front.
declare const VERSION: string;
declare const FILES: string[];
/** What only some players need: the words and letters of other languages. They are kept from the first time that a page asks for them. */
declare const LATER: string[];
declare const self: ServiceWorkerGlobalScope;
export {};

const root = self.registration.scope;
// Two copies of the game may live on one server.
const PREFIX = `diufang ${root} `;
const NAME = PREFIX + VERSION;
/** Servers that answer with Vary mean other headers, not other files. */
const ANY = { ignoreVary: true };

self.addEventListener('install', (e) => e.waitUntil(fetchAll()));
self.addEventListener('activate', (e) => e.waitUntil(takeOver()));
self.addEventListener('message', (e) => {
  if (e.data === 'take over') void self.skipWaiting();
});
self.addEventListener('fetch', (e) => {
  const { method, url } = e.request;
  if (method !== 'GET' || !url.startsWith(root)) return;
  const name = url.slice(root.length).replace(/[?#].*/, '').replace(/^(index\.html)?$/, './');
  const what = name === './' ? name : e.request;
  const answer = async () => {
    const kept = await find(what);
    // Something has emptied the store since. While there is a connection, it is filled again.
    if (!kept && FILES.includes(name)) e.waitUntil((filling ??= refill()));
    if (kept || !LATER.includes(name)) return kept ?? fetch(what);
    const came = await fetch(what);
    if (came.ok) {
      const copy = came.clone();
      e.waitUntil(caches.open(NAME).then((cache) => cache.put(name, copy)));
    }
    return came;
  };
  e.respondWith(answer());
});
let filling: Promise<void> | null = null;

async function fetchAll() {
  const cache = await caches.open(NAME);
  // One after the other, for the game may be fetching something it needs sooner.
  for (const file of [...(await wanted()), ...FILES]) {
    // The name of a built file changes with its content, so any copy of it will do.
    const built = file.startsWith('assets/');
    const copy = built && (await caches.match(file, ANY));
    if (copy) await cache.put(file, copy);
    else await cache.add(new Request(file, { cache: built ? 'force-cache' : 'reload' }));
  }
  // A server may hand out the page of the version before for a while. With that one kept, the game would never start again.
  const page = await (await cache.match('./', ANY))!.text();
  if (page.match(/assets\/[\w.-]+/g)?.every((file) => FILES.includes(file))) return;
  await cache.delete('./');
  throw new Error('This page belongs to another version');
}

/** The languages that were kept with the version before are wanted in this one, too. */
async function wanted() {
  const plain = (url: string) => url.replace(/^.*\/|-[\w-]{8}(?=\.\w+$)/g, '');
  const had = new Set<string>();
  for (const name of await caches.keys()) if (name.startsWith(PREFIX)) for (const { url } of await (await caches.open(name)).keys()) had.add(plain(url));
  return LATER.filter((file) => had.has(plain(file)));
}

async function refill() {
  await fetchAll().catch(() => {});
  filling = null;
}

async function takeOver() {
  // Another window may be in the middle of a game with the version before, and ask for more of it.
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (windows.length < 2) for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== NAME) await caches.delete(name);
  await self.clients.claim();
}

const find = async (what: Request | string) => (await (await caches.open(NAME)).match(what, ANY)) ?? (await caches.match(what, ANY));
