// Each side recognises the other by its certificate. A browser never gives away the secret
// half, but it can store the whole, so that a page is still the same peer after a reload.

const STORE = 'certificates';
/** Enough for a few games in different tabs. */
const KEEP = 4;

const done = <T>(r: IDBRequest<T>) =>
  new Promise<T>((yes, no) => {
    r.onsuccess = () => yes(r.result);
    r.onerror = () => no(r.error);
  });

async function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const request = indexedDB.open('diufang', 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  const db = await done(request);
  const t = db.transaction(STORE, mode);
  t.oncomplete = () => db.close();
  return t.objectStore(STORE);
}

/** Makes a certificate and stores it under `id`. Ids sort by age. */
export async function newCertificate(id: string): Promise<RTCCertificate> {
  const algorithm: EcKeyGenParams = { name: 'ECDSA', namedCurve: 'P-256' };
  const certificate = await RTCPeerConnection.generateCertificate(algorithm);
  try {
    const s = await store('readwrite');
    const old = await done(s.getAllKeys());
    for (const key of old.slice(0, -(KEEP - 1))) s.delete(key);
    await done(s.put(certificate, id));
  } catch {
    // no storage here: after a reload the two exchange codes again
  }
  return certificate;
}

export async function storedCertificate(id: string): Promise<RTCCertificate | null> {
  try {
    const found: unknown = await done((await store('readonly')).get(id));
    if (!(found instanceof RTCCertificate) || found.expires < Date.now()) return null;
    // Safari does not take back what a page opened from a file has stored.
    new RTCPeerConnection({ certificates: [found] }).close();
    return found;
  } catch {
    return null;
  }
}
