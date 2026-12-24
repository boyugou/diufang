import { gunzip } from './gunzip';
import { netFor, type RuleSpec } from './rules';

/** The address of each trained network. Any of them may be missing. */
const files = import.meta.glob<string>('../nets/*.bin.gz', { query: '?url', import: 'default', eager: true });

async function unpack(res: Response): Promise<Uint8Array> {
  const raw = new Uint8Array(await res.arrayBuffer());
  // Some servers unpack .gz files on the way, so trust the bytes, not the name.
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
  if (typeof DecompressionStream === 'undefined') return gunzip(raw);
  const plain = new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(plain).arrayBuffer());
}

/** Trained weights for a rule set, or null if there are none; the engine then falls back to its hand-written ones. */
export async function loadNet(rule: RuleSpec): Promise<Uint8Array | null> {
  const file = files[`../nets/${netFor(rule)?.id}.bin.gz`];
  if (!file) return null;
  try {
    const res = await fetch(file);
    return res.ok ? await unpack(res) : null;
  } catch {
    return null;
  }
}
