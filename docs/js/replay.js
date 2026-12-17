// Replay page: the same batch of plates in two copies of the lab, one following our planner's recorded schedule and
// one following CP4TP's, on one clock.
import { loadIndex, loadLab, Timeline, hm, hours1 } from './lab.js';
import { LabView } from './scene.js';

const $ = (s) => document.querySelector(s);
const state = { t: 0, playing: false, speed: 0.5, views: [], max: 1, last: null, lab: null };
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

async function start() {
  const index = await loadIndex();
  const sel = $('#batch');
  for (const r of index) sel.appendChild(new Option(`${r.plates} plates (${r.steps} steps)`, r.id));
  sel.value = new URLSearchParams(location.search).get('lab') || 'lab-12';
  if (!sel.value) sel.value = index[0].id;
  sel.addEventListener('change', () => { history.replaceState(null, '', '?lab=' + sel.value); show(sel.value); });
  $('#speed').addEventListener('change', (e) => { state.speed = Number(e.target.value); });
  $('#play').addEventListener('click', () => setPlaying(!state.playing));
  $('#restart').addEventListener('click', () => { state.t = 0; setPlaying(true); });
  $('#scrub').addEventListener('input', (e) => { state.t = Number(e.target.value); });
  await show(sel.value);
  requestAnimationFrame(frame);
}

async function show(id) {
  setPlaying(false);
  state.views.forEach((v) => v.view.dispose());
  state.views = [];
  const lab = await loadLab(id);
  state.lab = lab;
  state.t = 0;
  state.max = Math.max(...Object.values(lab.plans).map((p) => p.makespan));
  const scrub = $('#scrub');
  scrub.max = String(Math.ceil(state.max));
  for (const key of ['ours', 'cp4tp']) {
    const panel = document.querySelector(`[data-plan="${key}"]`);
    const tl = new Timeline(lab, key);
    const view = new LabView(panel.querySelector('.view'), lab, tl,
      { label: `${lab.plans[key].label}: ${lab.plates} plates replayed on a 3D lab floor` });
    panel.querySelector('.name').textContent = lab.plans[key].label;
    state.views.push({ key, view, tl, panel });
  }
  // move both cameras together
  const [a, b] = state.views.map((v) => v.view);
  a.controls.addEventListener('change', () => { if (!b.syncing) { a.syncing = true; b.syncFrom(a); a.syncing = false; } });
  b.controls.addEventListener('change', () => { if (!a.syncing) { b.syncing = true; a.syncFrom(b); b.syncing = false; } });
  $('#finish-ours').textContent = hours1(lab.plans.ours.makespan);
  $('#finish-cp4tp').textContent = hours1(lab.plans.cp4tp.makespan);
  $('#plates-n').textContent = String(lab.plates);
  const at = Number(new URLSearchParams(location.search).get('t'));
  if (at > 0) { state.t = Math.min(state.max, at); setPlaying(false); } else setPlaying(!reduced);
}

function setPlaying(on) {
  if (on && state.t >= state.max) state.t = 0;
  state.playing = on;
  $('#play').textContent = on ? 'Pause' : 'Play';
  state.last = null;
}

function frame(now) {
  if (state.playing) {
    if (state.last !== null) state.t = Math.min(state.max, state.t + (now - state.last) / 1000 * state.speed * 60);
    state.last = now;
    if (state.t >= state.max) setPlaying(false);
  }
  const t = state.t;
  $('#clock').textContent = hm(t);
  const scrub = $('#scrub');
  if (document.activeElement !== scrub) scrub.value = String(t);
  for (const { view, tl, panel } of state.views) {
    view.update(Math.min(t, tl.makespan));
    const n = tl.doneCount(t), total = state.lab.plates;
    panel.querySelector('.count').textContent = `${n} of ${total} plates done`;
    panel.querySelector('.progress > div').style.width = (100 * Math.min(1, t / tl.makespan)) + '%';
    const banner = panel.querySelector('.banner');
    if (t >= tl.makespan) {
      banner.hidden = false;
      banner.textContent = `All ${total} plates done at ${hours1(tl.makespan)} h`;
    } else banner.hidden = true;
  }
  requestAnimationFrame(frame);
}

start().catch((err) => {
  const box = $('#error');
  box.hidden = false;
  box.textContent = 'The replay could not load: ' + err.message;
});
