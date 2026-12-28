// The graphics benchmark: how fast the graphics chip is, in about a second and without loading anything. No browser tells its speed or its memory, so three tiny shaders with a known amount of work are timed.
// Takes no page and no Stage, so the game can run it at its start. quality.js turns the result into frames a second for every tier.
const SIDE = 512, STEPS = 256, READS = 32, MESH = 200e3;      // the picture they draw into, each way; sums for a pixel; texture reads for a pixel; triangles in a draw
const FULL = 'void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }', HEAD = '#version 300 es\nprecision highp float; precision highp int; uniform vec4 a, b; uniform sampler2D t; out vec4 o;\n';
const TESTS = {
  // Eight operations a step: four products and four sums. Each needs the result of the one before, so none can be left out.
  flops: { work: SIDE * SIDE * STEPS * 8, count: 3, vertex: FULL, pixel: `void main() { vec4 v = gl_FragCoord.xyxy * a; for (int i = 0; i < ${STEPS}; i++) v = v * a + b; o = v; }` },
  // Reads all over a texture of 16 MB, each at a place that depends on the one before.
  texels: { work: SIDE * SIDE * READS, count: 3, vertex: FULL, pixel: `void main() { vec2 p = gl_FragCoord.xy / ${SIDE}.; vec4 v = vec4(0); for (int i = 0; i < ${READS}; i++) { v += textureLod(t, p, 0.); p += v.xy * a.xy * .01 + vec2(.031, .017); } o = v * b; }` },
  // Small triangles, turned as a joint would turn them. Most are too small to cover a pixel, as in a detailed model seen from afar.
  triangles: { work: MESH, count: MESH * 3, vertex: `void main() { int k = gl_VertexID / 3, c = gl_VertexID % 3; vec4 p = vec4(float(k % 500) / 250. - 1., float(k / 500) / 200. - 1., 0, 1) + vec4(c == 1, c == 2, 0, 0) * .003; mat4 m = mat4(1); m[0] += a * .001; m[1] += b * .001; for (int i = 0; i < 4; i++) p = m * p; gl_Position = vec4(p.xy, 0, p.w); }`, pixel: 'void main() { o = b; }' },
};

// Returns { flops, texels, triangles }, each per second, and `buffer`: the bytes of the largest graphics buffer the browser allows, or null without WebGPU. Safari on an iPhone works that out from the phone's memory, so it may tell how much there is. Not checked yet, so no rule uses it.
// `stopped()` true ends it early, with null.
export async function bench({ stopped = () => false, long = 280, batch = 30 } = {}) {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance', antialias: false, depth: false }); if (!gl) throw new Error('This browser has no WebGL 2.'); const out = {};
  try {
    const target = gl.createTexture(), big = gl.createTexture(), dot = new Uint8Array(4), N = 2048, noise = new Uint32Array(N * N); let seed = 7; for (let i = 0; i < noise.length; i++) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; noise[i] = seed; }
    gl.bindTexture(gl.TEXTURE_2D, target); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SIDE, SIDE); gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer()); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0); gl.viewport(0, 0, SIDE, SIDE);
    gl.bindTexture(gl.TEXTURE_2D, big); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(noise.buffer)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);      // so that no draw can be skipped because the next one covers it
    for (const [name, T] of Object.entries(TESTS)) {
      const P = gl.createProgram(); for (const [kind, text] of [[gl.VERTEX_SHADER, T.vertex], [gl.FRAGMENT_SHADER, T.pixel]]) { const s = gl.createShader(kind); gl.shaderSource(s, kind === gl.VERTEX_SHADER ? HEAD.replace('out vec4 o;', '') + text : HEAD + text); gl.compileShader(s); gl.attachShader(P, s); }
      gl.linkProgram(P); if (!gl.getProgramParameter(P, gl.LINK_STATUS)) throw new Error(`The test "${name}" does not run here. ${gl.getProgramInfoLog(P) || ''}`); gl.useProgram(P); gl.uniform4f(gl.getUniformLocation(P, 'a'), .9991, .9987, .9979, .9983); gl.uniform4f(gl.getUniformLocation(P, 'b'), .0011, .0017, .0013, .0019);
      // Batches of about `batch` ms, because Safari's clock only counts whole milliseconds. Reading a pixel back waits until all is drawn. The best batch counts: a chip needs a moment to reach full speed, and other programs can only slow it down.
      const run = n => { const t = performance.now(); for (let i = 0; i < n; i++) gl.drawArrays(gl.TRIANGLES, 0, T.count); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); return performance.now() - t; }; let n = 1, top = 0; run(1);
      for (const t = performance.now(); performance.now() - t < long;) { const ms = run(n); if (ms >= batch / 2) top = Math.max(top, n * T.work / ms * 1000); n = Math.max(1, Math.min(n * 8, Math.round(n * batch / Math.max(ms, 1)))); await new Promise(r => setTimeout(r)); if (stopped()) return null; if (gl.isContextLost()) throw new Error('The graphics chip gave up.'); }
      out[name] = top || null; gl.deleteProgram(P);
    }
    out.buffer = (await navigator.gpu?.requestAdapter().catch(() => null))?.limits.maxBufferSize ?? null; return stopped() ? null : out;
  } finally { gl.getExtension('WEBGL_lose_context')?.loseContext(); }      // gives the memory back at once
}
