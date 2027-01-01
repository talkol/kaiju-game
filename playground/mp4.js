// Turns the MP4 that a browser records into an ordinary one. A browser writes it while it records: many small pieces, and nowhere how long it all is. X, Instagram and Reddit want one table of contents at the front,
// without edit lists. Nothing is encoded again: the same pictures and the same sound are only put in order. No interface, so Node can use this file as it is (tools/test-clip.mjs).
const text = (D, o) => String.fromCharCode(D.getUint8(o), D.getUint8(o + 1), D.getUint8(o + 2), D.getUint8(o + 3));
const big = (D, o) => D.getUint32(o) * 2 ** 32 + D.getUint32(o + 4);

// The boxes between two places of a file: { type, from, body, end }.
export function boxes(D, from = 0, end = D.byteLength) {
  const out = []; while (from + 8 <= end) { let size = D.getUint32(from), head = 8; if (size === 1) { size = big(D, from + 8); head = 16; } else if (size === 0) size = end - from; if (size < head) break; out.push({ type: text(D, from + 4), from, body: from + head, end: Math.min(end, from + size) }); from += size; } return out;
}
const inside = (D, b, skip = 0) => boxes(D, b.body + skip, b.end), find = (D, b, ...path) => path.reduce((b, type) => b && inside(D, b).find(c => c.type === type), b);

// What is in the file, by track: { kind, id, scale, desc, wide, high, samples: [{ at, size, long, shift, key, t }] }. `at` and `size`: where its bytes are. `t`, `long` and `shift` in units of 1 / `scale` seconds.
// Nothing if it is not written in pieces.
export function read(buffer) {
  const D = new DataView(buffer), top = boxes(D), moov = top.find(b => b.type === 'moov'); if (!moov || !top.some(b => b.type === 'moof')) return null; const tracks = new Map(), usual = new Map();
  for (const x of inside(D, find(D, moov, 'mvex') ?? { body: 0, end: 0 })) if (x.type === 'trex') usual.set(D.getUint32(x.body + 4), { long: D.getUint32(x.body + 12), size: D.getUint32(x.body + 16), flags: D.getUint32(x.body + 20) });
  for (const k of inside(D, moov)) {
    if (k.type !== 'trak') continue; const head = find(D, k, 'tkhd'), late = D.getUint8(head.body) === 1, md = find(D, k, 'mdia', 'mdhd'), desc = find(D, k, 'mdia', 'minf', 'stbl', 'stsd'), kind = text(D, find(D, k, 'mdia', 'hdlr').body + 8), id = D.getUint32(head.body + (late ? 20 : 12));
    tracks.set(id, { id, kind, scale: D.getUint32(md.body + (D.getUint8(md.body) === 1 ? 20 : 12)), desc: new Uint8Array(buffer, desc.from, desc.end - desc.from), wide: D.getUint32(head.end - 8), high: D.getUint32(head.end - 4), samples: [], next: 0 });
  }
  for (const m of top) {
    if (m.type !== 'moof') continue; let after = m.from;
    for (const f of inside(D, m)) {
      if (f.type !== 'traf') continue; const h = find(D, f, 'tfhd'), flags = D.getUint32(h.body) & 0xffffff, T = tracks.get(D.getUint32(h.body + 4)), U = { ...usual.get(T.id) }; let o = h.body + 8, base = flags & 0x20000 ? m.from : after; if (flags & 1) { base = big(D, o); o += 8; } if (flags & 2) o += 4; if (flags & 8) { U.long = D.getUint32(o); o += 4; } if (flags & 16) { U.size = D.getUint32(o); o += 4; } if (flags & 32) U.flags = D.getUint32(o);
      const since = find(D, f, 'tfdt'); let t = since ? (D.getUint8(since.body) === 1 ? big(D, since.body + 4) : D.getUint32(since.body + 4)) : T.next, at = base;
      for (const r of inside(D, f)) {
        if (r.type !== 'trun') continue; const has = D.getUint32(r.body) & 0xffffff, many = D.getUint32(r.body + 4); let q = r.body + 8, first = null; if (has & 1) { at = base + D.getInt32(q); q += 4; } if (has & 4) { first = D.getUint32(q); q += 4; }
        for (let i = 0; i < many; i++) { const s = { at, t, long: U.long, size: U.size, shift: 0 }; let w = i || first === null ? U.flags : first; if (has & 0x100) { s.long = D.getUint32(q); q += 4; } if (has & 0x200) { s.size = D.getUint32(q); q += 4; } if (has & 0x400) { w = D.getUint32(q); q += 4; } if (has & 0x800) { s.shift = D.getInt32(q); q += 4; } s.key = !(w & 0x10000); T.samples.push(s); at += s.size; t += s.long; }
      }
      T.next = t; after = at;
    }
  }
  return [...tracks.values()].filter(T => T.samples.length);
}

// ---- Writing
const join = parts => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const ints = (...v) => { const a = new Uint8Array(v.length * 4), D = new DataView(a.buffer); v.forEach((n, i) => D.setUint32(i * 4, n < 0 ? n + 2 ** 32 : n)); return a; }, shorts = (...v) => { const a = new Uint8Array(v.length * 2), D = new DataView(a.buffer); v.forEach((n, i) => D.setUint16(i * 2, n)); return a; }, letters = s => Uint8Array.from(s, c => c.charCodeAt(0));
const box = (type, ...parts) => { const body = join(parts); return join([ints(body.length + 8), letters(type), body]); }, MATRIX = ints(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
// The same number several times in a row takes one line.
const rows = list => { const out = []; for (const v of list) if (out.at(-1)?.[1] === v) out.at(-1)[0]++; else out.push([1, v]); return out; };
const SECOND = 600, CHUNK = .5;      // units of the whole film, and seconds of one track that lie together in the file

export const seconds = T => T.samples.reduce((n, s) => n + s.long, 0) / T.scale;
// Sound and pictures begin together at 0: what was heard before the first picture goes, and if the pictures begin first, the first sound is that much later. Each sample lasts until the next one.
function begin(tracks) {
  const V = tracks.find(T => T.kind === 'vide'), [one, two, three] = V.samples; if (three && two.t - one.t > 1.5 * (three.t - two.t)) one.t = two.t - (three.t - two.t); const from = one.t / V.scale;      // the first picture stands still while the recorder wakes up, a third of a second: that goes too
  for (const T of tracks) { if (T !== V) T.samples = T.samples.filter(s => (s.t + s.long / 2) / T.scale >= from); T.samples.forEach((s, i) => { const next = T.samples[i + 1]; if (T === V && next) s.long = next.t - s.t; }); }
  const A = tracks.find(T => T.kind === 'soun' && T.samples.length); if (A) { const late = A.samples[0].t / A.scale - from; if (late > .02) A.samples[0].long += Math.round(late * A.scale); } return tracks.filter(T => T.samples.length);
}
export function write(buffer, tracks) {
  const all = begin(tracks.map(T => ({ ...T, samples: T.samples.map(s => ({ ...s })) }))), chunks = [];
  for (const T of all) { let t = 0, c = null; T.chunks = []; for (const s of T.samples) { if (!c || t - c.t >= CHUNK * T.scale) { c = { T, t, samples: [], size: 0 }; T.chunks.push(c); chunks.push(c); } c.samples.push(s); c.size += s.size; t += s.long; } T.long = t; }
  chunks.sort((a, b) => a.t / a.T.scale - b.t / b.T.scale); const whole = Math.max(...all.map(T => T.long / T.scale)), head = box('ftyp', letters('isom'), ints(0x200), letters('isomiso2avc1mp41'));
  const moov = start => {
    let at = start; for (const c of chunks) { c.at = at; at += c.size; } return box('moov', box('mvhd', ints(0, 0, 0, SECOND, Math.round(whole * SECOND), 0x10000), shorts(0x100, 0), ints(0, 0), MATRIX, ints(0, 0, 0, 0, 0, 0, all.length + 1)), ...all.map((T, i) => {
      const film = T.kind === 'vide', long = rows(T.samples.map(s => s.long)), shift = rows(T.samples.map(s => s.shift)), lines = []; T.chunks.forEach((c, n) => { if (lines.at(-1)?.[1] !== c.samples.length) lines.push([n + 1, c.samples.length, 1]); });
      return box('trak', box('tkhd', ints(3, 0, 0, i + 1, 0, Math.round(T.long / T.scale * SECOND), 0, 0), shorts(0, film ? 0 : 1, film ? 0 : 0x100, 0), MATRIX, ints(T.wide, T.high)), box('mdia', box('mdhd', ints(0, 0, 0, T.scale, T.long), shorts(0x55c4, 0)), box('hdlr', ints(0, 0), letters(T.kind), ints(0, 0, 0), letters(film ? 'Pictures\0' : 'Sound\0')),
        box('minf', film ? box('vmhd', ints(1, 0, 0)) : box('smhd', ints(0, 0)), box('dinf', box('dref', ints(0, 1), box('url ', ints(1)))), box('stbl', T.desc, box('stts', ints(0, long.length, ...long.flat())), ...shift.some(r => r[1]) ? [box('ctts', ints(shift.some(r => r[1] < 0) ? 0x1000000 : 0, shift.length, ...shift.flat()))] : [],
          ...film ? [box('stss', (k => ints(0, k.length, ...k))(T.samples.flatMap((s, n) => (s.key ? [n + 1] : []))))] : [], box('stsc', ints(0, lines.length, ...lines.flat())), box('stsz', ints(0, 0, T.samples.length, ...T.samples.map(s => s.size))), box('stco', ints(0, T.chunks.length, ...T.chunks.map(c => c.at)))))));
    }));
  };
  const size = moov(0).length, from = head.length + size + 8, data = chunks.flatMap(c => c.samples.map(s => new Uint8Array(buffer, s.at, s.size))), many = data.reduce((n, d) => n + d.length, 0); return join([head, moov(from), ints(many + 8), letters('mdat'), ...data]);
}
// The file as it should be: { bytes, seconds, pictures }. One that already has its table of contents stays as it is.
export function plain(buffer) { const tracks = read(buffer), V = tracks?.find(T => T.kind === 'vide'); return V ? { bytes: write(buffer, tracks), seconds: seconds(V), pictures: V.samples.length } : { bytes: new Uint8Array(buffer), seconds: 0, pictures: 0 }; }
