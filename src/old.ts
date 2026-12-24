// Two things the browsers of 2020 and 2021 do not have. Imported before everything else; a worker
// that needs them has to import this file as well.
const at = {
  value<T>(this: ArrayLike<T>, i: number) {
    return this[i < 0 ? this.length + i : i];
  },
};
for (const list of [Array.prototype, String.prototype]) if (!list.at) Object.defineProperty(list, 'at', at);
Object.hasOwn ??= (o: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(o, key);
