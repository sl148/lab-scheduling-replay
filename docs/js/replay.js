// Results page: planning time of every planner, then the same batch of plates in two copies of the lab (our planner
// and the chosen baseline) on one clock, then both schedules as Gantt charts with the replay's time marked.
import { loadIndex, loadLab, Timeline, hm, hours1 } from './lab.js';
import { LabView } from './scene.js';
import { drawGantt } from './gantt.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const state = { t: 0, playing: false, speed: 0.5, views: [], charts: [], max: 1, last: null, lab: null, vs: 'optic' };
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ORDER = ['ours', 'optic', 'tfd', 'cp4tp', 'aries', 'schedulestream'];
const KINDS = [['c', 'robot arms'], ['lh', 'liquid handlers'], ['tc', 'thermocyclers'], ['inc', 'incubators']];

const secs = (s) => (s < 0.01 ? 'under 0.01 s' : s < 1 ? s.toFixed(2) + ' s' : s < 10 ? s.toFixed(1) + ' s' : Math.round(s) + ' s');

async function start() {
  const index = await loadIndex();
  const sel = $('#batch');
  for (const r of index) sel.appendChild(new Option(`${r.plates} plates (${r.steps} steps)`, r.id));
  sel.value = params.get('lab') || 'lab-12';
  if (!sel.value) sel.value = index[0].id;
  const vs = $('#vs');
  vs.value = params.get('vs') || 'optic';
  if (!vs.value) vs.value = 'optic';
  const go = () => {
    const q = new URLSearchParams({ lab: sel.value, vs: vs.value });
    history.replaceState(null, '', '?' + q);
    show(sel.value, vs.value);
  };
  sel.addEventListener('change', go);
  vs.addEventListener('change', go);
  $('#speed').addEventListener('change', (e) => { state.speed = Number(e.target.value); });
  $('#play').addEventListener('click', () => setPlaying(!state.playing));
  $('#restart').addEventListener('click', () => { state.t = 0; setPlaying(true); });
  $('#scrub').addEventListener('input', (e) => { state.t = Number(e.target.value); });
  await show(sel.value, vs.value);
  new ResizeObserver(() => state.lab && drawCharts()).observe($('#gantt-ours'));
  requestAnimationFrame(frame);
}

function used(lab, key) {
  const agents = new Set(lab.plans[key].intervals.map((iv) => iv.agent));
  const all = [...lab.machines, ...lab.carriers];
  return KINDS.map(([k, name]) => {
    const have = all.filter((m) => m.kind === k);
    return `${have.filter((m) => agents.has(m.id)).length} of ${have.length} ${name}`;
  }).join(', ');
}

function planningTable(lab, vs) {
  const tb = $('#ptime tbody');
  tb.replaceChildren();
  for (const key of ORDER) {
    const r = lab.runs[key];
    const tr = document.createElement('tr');
    if (key === 'ours' || key === vs) tr.className = 'shown';
    const first = r.plans[0], best = r.plans[r.plans.length - 1];
    const stop = `after ${secs(r.end_s)}: ${r.end}`;
    const cells = first
      ? [r.label, secs(first[0]), hours1(first[1]) + ' h', secs(best[0]), hours1(best[1]) + ' h', stop]
      : [r.label, 'no schedule', '—', '—', '—', stop];
    cells.forEach((t, k) => {
      const td = document.createElement(k ? 'td' : 'th');
      if (!k) td.scope = 'row';
      td.textContent = t;
      tr.appendChild(td);
    });
    tb.appendChild(tr);
  }
  $('#pt-note').textContent = `Machines used: our planner ${used(lab, 'ours')}; ${lab.plans[vs].label} ${used(lab, vs)}. ` +
    'The two planners shown below are in bold.';
}

function drawCharts() {
  const lab = state.lab;
  const xmax = Math.max(lab.plans.ours.makespan, lab.plans[state.vs].makespan);
  state.charts = [drawGantt($('#gantt-ours'), lab, 'ours', xmax), drawGantt($('#gantt-vs'), lab, state.vs, xmax)];
}

async function show(id, vs) {
  setPlaying(false);
  state.views.forEach((v) => v.view.dispose());
  state.views = [];
  const lab = await loadLab(id);
  state.lab = lab;
  state.vs = vs;
  state.t = 0;
  state.max = Math.max(lab.plans.ours.makespan, lab.plans[vs].makespan);
  const scrub = $('#scrub');
  scrub.max = String(Math.ceil(state.max));
  for (const [slot, key] of [['ours', 'ours'], ['vs', vs]]) {
    const panel = document.querySelector(`[data-plan="${slot}"]`);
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
  const name = lab.plans[vs].label;
  $('#finish-ours').textContent = hours1(lab.plans.ours.makespan);
  $('#finish-vs').textContent = hours1(lab.plans[vs].makespan);
  $('#vs-name').textContent = name;
  $('#plates-n').textContent = String(lab.plates);
  $('#g-ours-h').textContent = `Our planner: done in ${hours1(lab.plans.ours.makespan)} h`;
  $('#g-vs-h').textContent = `${name}: done in ${hours1(lab.plans[vs].makespan)} h`;
  planningTable(lab, vs);
  drawCharts();
  const at = Number(params.get('t'));
  if (at > 0) { state.t = Math.min(state.max, at); params.delete('t'); setPlaying(false); } else setPlaying(!reduced);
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
  for (const c of state.charts) c.cursor(t);
  requestAnimationFrame(frame);
}

start().catch((err) => {
  const box = $('#error');
  box.hidden = false;
  box.textContent = 'The results could not load: ' + err.message;
});
