// Records what a canvas shows, with the sound, as a video that can be posted. The browser encodes it while it plays, and nothing leaves the device. sections/view-mode.js records replays with it, and sections/share.js says what one can do with the video.
//
// One size for every place (Tal, 1 January 2027). What they ask for, read on 1 January 2027:
//   X          recommends 720 × 1280 for upright videos, 30 or 60 pictures a second, H.264 High, at least 5 Mbit/s, AAC with 128 kbit/s; at most 512 MB. 1080p only for those who pay (docs.x.com, media best practices)
//   Instagram  9:16, 23 to 60 pictures a second, at most 25 Mbit/s and 300 MB, at least 3 seconds, H.264 or HEVC, AAC up to 48 kHz, the table of contents at the front and no edit lists (Meta's rules for Reels), at least 720 wide
//   Reddit     its own pages could not be read; others say MP4 up to 1 GB and 15 minutes
// So 720 × 1280 with 30 pictures a second and 8 Mbit/s, which makes about 10 MB for ten seconds. It is also the size that a phone can record while it plays.
import { plain } from './mp4.js';

export const SIZE = [720, 1280], RATE = 30, LEAST = 3;      // LEAST: seconds, shorter ones Instagram does not take
const PICTURES = 8e6, SOUND = 128e3, SITE = 'jaegervskaiju.com', FONT = '600 30px "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", system-ui, sans-serif';
// Level 3.1 is enough for this size. Some browsers only know the short name.
const kinds = sound => ['avc1.64001F', 'avc1.640020', 'avc1.640028', 'avc1.4D001F', 'avc1.42E01F', 'avc1'].map(v => `video/mp4;codecs=${v}${sound ? ',mp4a.40.2' : ''}`), known = list => list.find(t => globalThis.MediaRecorder?.isTypeSupported?.(t)) ?? null;
// Whether this browser can write such a video. Firefox, for one, only writes WebM, which Instagram does not take.
export const able = () => !!known(kinds(true)) && !!HTMLCanvasElement.prototype.captureStream;

// The name of the site, where neither Instagram nor TikTok puts buttons or text over the picture.
function mark() { const c = document.createElement('canvas'); c.width = 300; c.height = 60; const g = c.getContext('2d'); g.font = FONT; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0, 0, 0, .75)'; g.shadowBlur = 7; g.shadowOffsetY = 1; g.fillStyle = 'rgba(255, 255, 255, .92)'; g.fillText(SITE, 10, 30); return c; }
const MARK = [30, 158];

export class Clip {
  // `source`: the canvas to record. `sound`: what tap() of sound.js gives, or nothing.
  constructor(source, sound = null) { this.source = source; this.sound = sound; const c = this.canvas = document.createElement('canvas'); [c.width, c.height] = SIZE; this.g = c.getContext('2d', { alpha: false }); this.g.imageSmoothingQuality = 'high'; this.mark = mark(); this.parts = []; this.shots = 0; this.on = false; }
  // Takes the picture that is in the canvas now. Only right after it was drawn: later a browser may have thrown it away.
  shot() { this.g.drawImage(this.source, 0, 0, ...SIZE); this.g.drawImage(this.mark, ...MARK); this.track?.requestFrame?.(); this.shots++; }
  // Begins. Resolves once the browser really records, which takes it a moment.
  begin() {
    const asks = !!globalThis.CanvasCaptureMediaStreamTrack?.prototype.requestFrame, track = (asks ? this.canvas.captureStream(0) : this.canvas.captureStream()).getVideoTracks()[0]; this.track = track; const stream = new MediaStream([track, ...this.sound?.stream.getAudioTracks() ?? []]);
    const R = this.recorder = new MediaRecorder(stream, { mimeType: known(kinds(!!this.sound)), videoBitsPerSecond: PICTURES, audioBitsPerSecond: SOUND, videoKeyFrameIntervalDuration: 1000 }); R.ondataavailable = e => { if (e.data.size) this.parts.push(e.data); };
    return new Promise((done, fail) => { R.onstart = () => { this.on = true; done(); }; R.onerror = e => { this.failed = e.error ?? new Error('The browser stopped recording'); fail(this.failed); }; R.start(); this.shot(); });
  }
  #off() { this.on = false; this.sound?.off(); this.sound = null; for (const t of this.recorder?.stream.getTracks() ?? []) t.stop(); }
  // Ends it and gives { file, seconds, pictures }.
  async end(name) {
    const R = this.recorder; try { if (this.failed) throw this.failed; await new Promise(done => { if (R.state === 'inactive') return done(); R.onstop = done; R.onerror = done; R.stop(); }); } finally { this.#off(); }
    const raw = await new Blob(this.parts).arrayBuffer(); this.parts = []; const { bytes, ...facts } = plain(raw); if (bytes.length < 20000) throw new Error('The browser recorded nothing'); return { file: new File([bytes], name, { type: 'video/mp4' }), ...facts };
  }
  // Ends it and keeps nothing.
  drop() { const R = this.recorder; if (R && R.state !== 'inactive') { R.ondataavailable = R.onstop = R.onerror = null; R.stop(); } this.#off(); this.parts = []; }
}
