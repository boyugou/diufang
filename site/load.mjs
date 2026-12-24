// Loads a TypeScript module of this repository into Node, with everything that Vite understands.
import { createServer } from 'vite';

export async function load(path) {
  const server = await createServer({ configFile: false, define: { __HOMEPAGE__: '""' }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] }, logLevel: 'error' });
  try {
    return await server.ssrLoadModule(path);
  } finally {
    await server.close();
  }
}
