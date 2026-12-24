// The last thing in dist/diufang.html, see scripts/single.mjs. Takes the game out of the page and starts it.
(async () => {
  const take = (name) => {
    const { textContent: s, dataset } = document.querySelector(`[data-file="${name}"]`);
    const out = new Uint8Array(+dataset.size);
    const digit = (i) => {
      const c = s.charCodeAt(i);
      return c - 33 - (c > 38) - (c > 60) - (c > 62);
    };
    for (let i = 0, at = 0, hold = 0, bits = 0; at < out.length; i += 2) {
      hold |= (digit(i) * 91 + digit(i + 1)) << bits;
      for (bits += 13; bits >= 8; bits -= 8, hold >>>= 8) out[at++] = hold;
    }
    return out;
  };
  const unzip = (bytes) => new Response(window.DecompressionStream ? new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')) : zip.gunzip(bytes));

  const outside = window.fetch;
  window.fetch = async (what, options) => {
    const [, name] = /^packed:(.*)/.exec(what) ?? [];
    if (!name) return outside(what, options);
    // The networks are read as the compressed files they are.
    return name.endsWith('.gz') ? new Response(take(name)) : unzip(take(name));
  };

  const add = async (tag, name, type) => {
    const el = document.createElement(tag);
    el.type = type;
    el.textContent = await unzip(take(name)).text();
    document.head.append(el);
  };
  await add('style', 'app.css', 'text/css');
  await add('script', 'app.js', 'module');
})();
