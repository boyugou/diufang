// Reads what this copy of the game has not written itself: messages and invitations from another
// device, and what another version may have left in the browser's store.

/** Returns a clean copy of the part of `x` it knows, or undefined if anything about it is wrong. */
export interface Read<T> {
  (x: unknown): T | undefined;
  /** For those that pass over what they do not know: `value`, together with all of that in `x`. */
  onto?(value: T, x: unknown): unknown;
}

export const whole =
  <T extends number = number>(min: number, max: number): Read<T> =>
  (x) =>
    Number.isInteger(x) && (x as number) >= min && (x as number) <= max ? (x as T) : undefined;
export const number =
  (min: number, max: number): Read<number> =>
  (x) =>
    typeof x === 'number' && x >= min && x <= max ? x : undefined;
export const oneOf =
  <T>(...all: T[]): Read<T> =>
  (x) =>
    all.find((a) => a === x);
export const yes = oneOf(true, false);
export const string: Read<string> = (x) => (typeof x === 'string' ? x : undefined);
export const matching =
  (shape: RegExp): Read<string> =>
  (x) =>
    typeof x === 'string' && shape.test(x) ? x : undefined;
export const orNull =
  <T>(read: Read<T>): Read<T | null> =>
  (x) =>
    x === null ? null : read(x);
export const list =
  <T, L extends T[] = T[]>(read: Read<T>, min: number, max = min): Read<L> =>
  (x) => {
    if (!Array.isArray(x) || x.length < min || x.length > max) return undefined;
    const out = x.map((v) => read(v));
    return out.includes(undefined) ? undefined : (out as L);
  };

type Needed<T> = { [K in keyof T as undefined extends T[K] ? never : K]-?: Read<T[K]> };
type Spare<T> = { [K in keyof T as undefined extends T[K] ? K : never]-?: Read<Exclude<T[K], undefined>> };
/** The fields that `T` may do without come second. */
export const record =
  <T>(needed: Needed<T>, ...[spare]: keyof Spare<T> extends never ? [] : [Spare<T>]): Read<T> =>
  (x) => {
    if (typeof x !== 'object' || x === null) return undefined;
    const out: Record<string, unknown> = {};
    for (const [k, read] of Object.entries({ ...needed, ...spare } as Record<string, Read<unknown>>)) {
      const there = Object.hasOwn(x, k);
      if (!there && !(k in needed)) continue;
      const v = there ? read((x as Record<string, unknown>)[k]) : undefined;
      if (v === undefined) return undefined;
      out[k] = v;
    }
    return out as T;
  };
/** Reads one of several shapes, told apart by the field `key`. */
export const tagged =
  <T>(key: string, table: Record<string, Read<T>>): Read<T> =>
  (x) => {
    const tag = (x as Record<string, unknown> | null | undefined)?.[key];
    return typeof tag === 'string' && Object.hasOwn(table, tag) ? table[tag](x) : undefined;
  };

// These make the best of what is there, for things that would be a pity to lose. What they leave out may
// make sense to another version of the game, so it can be put back when the rest has changed.

const hasFields = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isObject = (x: unknown): x is Record<string, unknown> => hasFields(x) && !Array.isArray(x);

/** Every field for itself: one that is missing or wrong is as in `usual`. */
export const mended = <T extends object>(usual: T, fields: { [K in keyof T]-?: Read<T[K]> }): Read<T> => {
  const read: Read<T> = (x) => {
    const out = {} as T;
    for (const k in fields) {
      const v = isObject(x) ? fields[k](x[k]) : undefined;
      out[k] = v === undefined ? usual[k] : v;
    }
    return out;
  };
  read.onto = (value, x) => {
    if (!isObject(x)) return value;
    const out: Record<string, unknown> = { ...x, ...value };
    for (const k in fields) if (value[k] === usual[k] && Object.hasOwn(x, k) && fields[k](x[k]) === undefined) out[k] = x[k];
    return out;
  };
  return read;
};
/** What this version cannot read in a thing, by where it stands there, such as `setup.rule.quick`. */
export type Unread = Record<string, unknown>;
/** As JSON. A longer field gets lost. */
const LONGEST_UNREAD = 2000;
function unread(x: unknown, value: unknown, where = ''): [where: string, field: unknown][] {
  // A list of numbers may be long, and there is nothing to find in it.
  if (!hasFields(x) || !hasFields(value) || (Array.isArray(x) && !x.some(hasFields))) return [];
  return Object.entries(x).flatMap(([k, v]): [string, unknown][] => {
    if (Object.hasOwn(value, k)) return unread(v, value[k], `${where}${k}.`);
    return /^[a-z]\w*$/i.test(k) && JSON.stringify(v).length <= LONGEST_UNREAD ? [[where + k, v]] : [];
  });
}
/**
 * Reads what `one` reads and has the fields that it passes over in `unread`: apart from the others, so that nothing
 * here takes them for something else or copies them into another thing. Stored again, they are back in their places.
 */
export const carrying = <T extends { unread?: Unread }>(one: Read<Omit<T, 'unread'>>): Read<T> => {
  const read: Read<T> = (x) => {
    const value = one(x);
    const rest = unread(x, value);
    return (rest.length ? { ...value, unread: Object.fromEntries(rest) } : value) as T | undefined;
  };
  read.onto = ({ unread: rest, ...value }) => {
    if (!rest) return value;
    const out = JSON.parse(JSON.stringify(value)) as unknown;
    for (const [where, field] of Object.entries(rest)) {
      const names = where.split('.');
      const name = names.pop()!;
      const into = names.reduce<unknown>((at, k) => (hasFields(at) ? at[k] : undefined), out);
      if (hasFields(into) && !Object.hasOwn(into, name)) into[name] = field;
    }
    return out;
  };
  return read;
};
/** A list without those that are wrong. */
export const sifted = <T>(one: Read<T>): Read<T[]> => {
  const read: Read<T[]> = (x) => (Array.isArray(x) ? x.map((v) => one(v)).filter((v): v is Awaited<T> & T => v !== undefined) : undefined);
  read.onto = (value, x) => {
    const out: unknown[] = value.map((v) => (one.onto ? one.onto(v, undefined) : v));
    if (Array.isArray(x)) x.forEach((v, i) => one(v) === undefined && out.splice(i, 0, v));
    return out;
  };
  return read;
};
/** The same for things kept by name. */
export const byName = <T>(one: Read<T>): Read<Record<string, T>> => {
  const read: Read<Record<string, T>> = (x) => (isObject(x) ? Object.fromEntries(Object.entries(x).flatMap(([k, v]) => ((r) => (r === undefined ? [] : [[k, r]]))(one(v)))) : undefined);
  read.onto = (value, x) => (isObject(x) ? { ...Object.fromEntries(Object.entries(x).filter(([, v]) => one(v) === undefined)), ...value } : value);
  return read;
};
