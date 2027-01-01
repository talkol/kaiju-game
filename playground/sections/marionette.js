// Marionette: pose the chosen fighter by hand, alone in a studio. How he is posed is in posing.js, which the control mode of a fight uses too.
import { Stage } from '../stage.js';
import { TIERS } from '../tiers.js';
import * as Fighter from '../fighter.js';
import { chosen } from '../chosen.js';
import { waiting } from '../waiting.js';
import { controls, grid, posing, style } from './posing.js';

const PAGE = `
<div class="stage"><canvas id="mr-picture" tabindex="0" aria-label="The fighter. Drag him to pose him, drag beside him to turn the view."></canvas><p id="wait" role="status">Loading</p></div>${controls()}`;

export async function open(main) {
  await style(); main.innerHTML = PAGE; let closed = false;
  const { say, prepare } = waiting(main), canvas = main.querySelector('#mr-picture'), stage = new Stage(canvas);
  const P = posing(main, { canvas, scene: stage.scene, draw: () => stage.draw(), resize: () => stage.resize(), active: () => true }), close = () => { closed = true; P.close(); stage.end(); delete window.marionette; };
  try { await stage.start({ webgl: new URLSearchParams(location.search).has('webgl') }); } catch (e) { console.error(e); say('This browser cannot draw 3D pictures here. Try a current Safari, Chrome, Edge or Firefox.', true); return close; }
  try {
    const want = chosen(), tier = TIERS[want.tier] ? want.tier : 'high', people = await Fighter.list(), who = people.find(p => p.id === want.fighter && p.ready) || people.find(p => p.ready), at = prepare(`Preparing ${TIERS[tier].name}`, { file: 800 }, { unpack: 300 }), [f, moves] = await Promise.all([Fighter.load(who.id, tier, d => at.done('file', d)), Fighter.moves(who.id)]); if (closed) return close;
    stage.show(f); stage.set({ tier, backdrop: 'studio', camera: P.view.camera, look: want.look, eye: 'work' }); stage.scene.add(grid()); P.take(f, moves); say('');
  } catch (e) { console.error(e); say(`This fighter did not load. ${e.message}`, true); return close; }
  stage.renderer.setAnimationLoop(now => P.frame(now));
  window.marionette = { upright: P.upright, S: P.S, view: P.view, poser: P.poser, puppet: P.puppet, stage, shapes: P.shapes, look: P.look, pick: P.pick, change: P.change, wake: P.wake, get shape() { return P.shape; } };      // for the tests and the console. `S.shapes = true` draws the shapes with which his parts feel each other
  return close;
}
