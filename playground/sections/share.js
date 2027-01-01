// What one can do with a recorded replay: look at it, save it, and post it on X, Instagram or Reddit. clip.js makes the video.
// No page can put a file straight into one of these apps, for that each of them wants a server and the player's account. So on a phone its own list of apps opens with the video in it,
// and on a computer the video is saved and the place where one writes a post opens beside it, for the player to drop it there. Nothing is sent anywhere by the game itself.
import { ask } from '../dialog.js';
import { part } from '../choice.js';

const HOME = 'https://jaegervskaiju.com', SVG = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`, filled = d => SVG(`<path d="${d}" fill="currentColor"/>`), lines = d => SVG(`<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</g>`);
// `post`: where one writes a post, with the names of the fighters already in it where the place allows that.
const PLACES = {
  x: { name: 'X', icon: filled('M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L2 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z'), post: t => `https://x.com/intent/post?${new URLSearchParams({ text: `${t}. Play it here:`, url: HOME })}` },
  instagram: { name: 'Instagram', icon: lines('<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><path d="M17.3 6.7h.01"/>'), post: () => 'https://www.instagram.com/' },
  reddit: { name: 'Reddit', icon: lines('<ellipse cx="12" cy="14" rx="8.6" ry="6.4"/><path d="M12 7.6l1.3-4.4 4 1M8.9 13h.01M15.1 13h.01M8.8 16.4c1.9 1.3 4.5 1.3 6.4 0"/><circle cx="18.6" cy="4.6" r="1.4"/>'), post: t => `https://www.reddit.com/submit?${new URLSearchParams({ type: 'IMAGE', title: t })}` },
};
const SAVE = lines('<path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5M4 19.5h16"/>');
// Whether the device itself can hand the video to an app: phones and tablets. On a computer that list hardly ever holds one of these three.
const hands = file => { try { return matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [file] }); } catch { return false; } };

// Opens at once and waits for the video. `making`: a promise of what Clip.end() gives. `title`: who is in it. Resolves when it is closed.
export function shareClip(making, title) {
  const box = document.createElement('div'), says = part('p', 'Finishing the video'); box.className = 'sh'; says.className = 'sh-says'; says.setAttribute('role', 'status'); box.append(says); let url = null, open = true;
  const done = ask({ id: 'share-video', title: 'Share video', parts: [box], yes: 'Close' }).then(() => { open = false; if (url) setTimeout(() => URL.revokeObjectURL(url), 60000); });      // a browser may still be saving it
  making.then(({ file, seconds }) => {
    if (!open) return; url = URL.createObjectURL(file); const film = document.createElement('video'), row = document.createElement('div'), sheet = hands(file), tell = t => { says.textContent = t; }; Object.assign(film, { src: url, controls: true, loop: true, muted: true, autoplay: true, playsInline: true }); film.setAttribute('aria-label', `The video: ${title}`);
    const save = () => { const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove(); }, button = (id, name, icon, f) => { const b = part('button', ''); b.type = 'button'; b.id = `sh-${id}`; b.innerHTML = icon; b.append(part('span', name)); b.onclick = f; row.append(b); return b; }; row.className = 'sh-row';
    button('save', 'Save video', SAVE, () => { save(); tell('Saved to your downloads.'); });
    for (const [id, { name, icon, post }] of Object.entries(PLACES)) button(id, name, icon, async () => {
      const by = () => { window.open(post(title), '_blank', 'noopener'); save(); tell(`The video is in your downloads. Add it to ${id === 'instagram' ? 'a new post on Instagram' : `the post that opened on ${name}`}.`); }; if (!sheet) return by();
      tell(`Choose ${name} in the list.`); try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') by(); else tell(''); }
    });
    tell(sheet ? '' : `${Math.round(seconds)} seconds, ${(file.size / 1e6).toFixed(0)} MB`); box.replaceChildren(film, row, says); film.play().catch(() => {});
  }, e => { console.warn(e); says.textContent = 'This browser could not make the video.'; }); return done;
}
