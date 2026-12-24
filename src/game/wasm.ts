import code from '../engine/diufang.wasm?url';

let module: Promise<WebAssembly.Module> | null = null;

/** The rules engine, compiled once and shared by everything on this page. */
export const rulesModule = () => (module ??= fetch(code).then(async (r) => WebAssembly.compile(await r.arrayBuffer())));
