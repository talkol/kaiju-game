// The settings, behind the button beside the X: sound on or off, and the difficulty. They hold in every mode and stay for the next visit. In Spectate the computer plays both fighters, so there is a difficulty for each, and neither is the player's own. Fight alone also has how far time slows down in control mode. The simulation rests while the dialog is open.
import { ask } from './dialog.js';
import { choice, part } from './choice.js';
import { chosen, choose } from './chosen.js';
import { DIFFICULTIES, SLOWDOWNS } from './difficulty.js';
import { audible, turn } from './sound.js';

function row(name, items, now, picked) {
  const box = document.createElement('section'), title = part('h3', name), list = document.createElement('div'); title.id = 'set-' + name.toLowerCase().replace(/ /g, '-'); list.className = 'dg-choice'; list.setAttribute('role', 'radiogroup'); list.setAttribute('aria-labelledby', title.id);
  const mark = choice(list, items.map(([id, text]) => ({ id, parts: [part('strong', text)] })), id => { mark(id); picked(id); }); mark(now); box.append(title, list); return box;
}
const button = document.getElementById('game-settings');
const level = (name, key, all = DIFFICULTIES) => row(name, Object.entries(all).map(([id, d]) => [id, d.name]), chosen()[key], v => choose({ [key]: v }));
if (button) button.onclick = async () => {
  const { mode } = chosen();
  await ask({ id: 'set', title: 'Settings', yes: 'Done', parts: [
    row('Sound', [['on', 'On'], ['off', 'Off']], audible() ? 'on' : 'off', v => turn(v === 'on')),
    ...mode === 'spectate' ? [level('Jaeger difficulty', 'jaegerDifficulty'), level('Kaiju difficulty', 'kaijuDifficulty')] : [level('Difficulty', 'difficulty')],
    ...mode === 'fight' ? [level('Control time slowdown', 'slowdown', SLOWDOWNS)] : [],
  ] }); button.focus({ preventScroll: true });
};
