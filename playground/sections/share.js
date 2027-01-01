// What one can do with a recorded replay: look at it, save it, and post it on X, Instagram or Reddit. clip.js makes the video.
// No page can put a file straight into one of these apps, for that each of them wants a server and the player's account. So on a phone its own list of apps opens with the video in it,
// and on a computer the player first saves the video, and then there are links to where one writes a post, to add it there (Tal, 1 January 2027). The game itself sends the video nowhere. `from=x` in the link of a post tells the counter (playlog.js) where its readers come from, because most apps do not.
import { ask } from '../dialog.js';
import { part } from '../choice.js';

const HOME = 'https://jaegervskaiju.com/?from=x', count = where => window.playlog?.pick('share', where), SVG = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`, filled = d => SVG(`<path d="${d}" fill="currentColor"/>`), lines = d => SVG(`<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</g>`);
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
    const save = () => { const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove(); }, add = (tag, id, name, icon) => { const b = part(tag, ''); b.id = `sh-${id}`; b.innerHTML = icon; b.append(part('span', name)); row.append(b); return b; }, button = (...a) => { const f = a.pop(), b = add('button', ...a); b.type = 'button'; b.onclick = f; }; row.className = sheet ? 'sh-row' : 'sh-row sh-steps';
    const links = []; button('save', 'Save video', SAVE, () => { save(); count('Saved'); if (sheet) return tell('Saved to your downloads.'); for (const [a, url] of links) Object.assign(a, { href: url, target: '_blank', rel: 'noopener' }); tell('Saved to your downloads. Now open one and add the video there.'); });
    for (const [id, { name, icon, post }] of Object.entries(PLACES)) if (!sheet) { const a = add('a', id, name, icon); a.addEventListener('click', () => a.href && count(name)); links.push([a, post(title)]); } else button(id, name, icon, async () => {
      tell(`Choose ${name} in the list.`); try { await navigator.share({ files: [file] }); count(name); } catch (e) { if (e.name === 'AbortError') return tell(''); window.open(post(title), '_blank', 'noopener'); count(name); save(); tell(`The video is in your downloads. Add it to your post on ${name}.`); }      // the device did not open its list
    });
    tell(sheet ? '' : `Save the video first, then open where you want to post it. ${Math.round(seconds)} seconds, ${(file.size / 1e6).toFixed(0)} MB.`); box.replaceChildren(film, row, says); film.play().catch(() => {});
  }, e => { console.warn(e); says.textContent = 'This browser could not make the video.'; }); return done;
}
