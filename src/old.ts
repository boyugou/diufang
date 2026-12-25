// Three things the browsers of 2020 and 2021 do not have. Imported before everything else; a worker
// that needs them has to import this file as well.
const at = {
  value<T>(this: ArrayLike<T>, i: number) {
    return this[i < 0 ? this.length + i : i];
  },
};
for (const list of [Array.prototype, String.prototype]) if (!list.at) Object.defineProperty(list, 'at', at);
Object.hasOwn ??= (o: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(o, key);

/**
 * While its context is lost, a graphics engine of today still gives out objects, which then do nothing. An older one gives
 * null. Nobody who draws reckons with that, and the picture would stand still for good, so here it gives these again.
 */
export function sparing(context: WebGL2RenderingContext) {
  const gl = context as unknown as Record<string, (...a: unknown[]) => unknown>;
  const kinds = { createShader: [context.VERTEX_SHADER], createProgram: [], createBuffer: [], createVertexArray: [], createTexture: [], createFramebuffer: [], createRenderbuffer: [], fenceSync: [context.SYNC_GPU_COMMANDS_COMPLETE, 0] };
  for (const [k, usual] of Object.entries(kinds)) {
    const make = gl[k].bind(context);
    const spare = make(...usual);
    gl[k] = (...a) => make(...a) ?? spare;
  }
}
