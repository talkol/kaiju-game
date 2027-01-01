// What the game keeps on the device, so that it also plays without a connection. Shared by the worker (fresh.js) and the page (offline.js), and therefore neither a module nor a worker of its own: it only leaves `kept` behind.
//   files   every file under the fingerprint of its content, which offline.json names. Two versions of a file never get in each other's way, and one that has not changed is not downloaded again
//   notes   whole: the last version of which everything is there, { files, tier }. off: whether the page that was opened last plays without a connection
globalThis.kept = home => {
  const FILES = 'kaiju-files', NOTES = 'kaiju-notes', key = (f, print) => `${home}${f}?is=${print}`, box = name => caches.open(name);
  const printOf = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
  return {
    get: async (f, print) => (await box(FILES)).match(key(f, print)),
    // Only what is really the file in the list is kept. Says whether it was.
    put: async (f, print, r) => { const type = r.headers.get('content-type') ?? 'application/octet-stream', bytes = await r.arrayBuffer(); if (await printOf(bytes) !== print) return false; const c = await box(FILES); if (!await c.match(key(f, print))) await c.put(key(f, print), new Response(bytes, { headers: { 'content-type': type, 'content-length': bytes.byteLength } })); return true; },
    has: async files => { const there = new Set((await (await box(FILES)).keys()).map(r => r.url)); return f => there.has(key(f, files[f][0])); },
    // Throws away what belongs to none of these files.
    tidy: async files => { const c = await box(FILES), good = new Set(Object.entries(files).map(([f, [print]]) => key(f, print))); for (const r of await c.keys()) if (!good.has(r.url)) await c.delete(r); },
    read: async name => (await (await box(NOTES)).match(home + name))?.json(), write: async (name, v) => (await box(NOTES)).put(home + name, new Response(JSON.stringify(v))),
  };
};
