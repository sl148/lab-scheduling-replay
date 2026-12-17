// Results page, in two acts. 1) Planning: the two planners' recorded runs replayed on a sped-up clock, with the best
// schedule found so far plotted against planning time. 2) When both have stopped: the same batch in two copies of the
// lab on one clock, and both schedules as Gantt charts with the replay's time marked.
// URL: ?lab=lab-12&vs=optic, plus p=SECONDS (freeze planning there) or t=MINUTES (skip to the results, paused at t).
// Planning plays as a time-lapse that speeds up: planning time tp = A (Q^r - 1) after r real seconds (300 s at r = 5).
import { loadIndex, loadLab, Timeline, hm, hours1 } from './lab.js';
import { LabView } from './scene.js';
import { drawGantt } from './gantt.js';

const d3 = window.d3;
const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const LIMIT = 300;
const Q = 3.86, A = 1 / (Q - 1);
const lapse = (r) => A * (Math.pow(Q, r) - 1);
const unlapse = (tp) => Math.log(tp / A + 1) / Math.log(Q);   // real seconds of time-lapse to reach tp

const S = {
  lab: null, vs: 'optic', last: null,
  plan: { tp: 0, r: 0, running: false, end: 0, frozen: false },
  replay: { t: 0, playing: false, speed: 1, max: 1, views: [], charts: [], shown: false },
  plot: null,
  gen: 0, introT0: 0, introMs: 1, introQuick: true,
};

const secs = (s) => (s < 0.01 ? '<0.01 s' : s < 10 ? s.toFixed(s < 1 ? 2 : 1) + ' s' : Math.round(s) + ' s');
const clock = (s) => (s < 100 ? s.toFixed(1) : Math.round(s)) + ' s';

async function start() {
  const index = await loadIndex();
  const id = index.some((r) => r.id === params.get('lab')) ? params.get('lab') : 'lab-12';
  const vs = ['optic', 'tfd', 'cp4tp'].includes(params.get('vs')) ? params.get('vs') : 'optic';
  $('#skip').addEventListener('click', () => jump('lab'));
  $('#again').addEventListener('click', () => jump('plan'));
  document.querySelectorAll('.seg').forEach((b) => b.addEventListener('click', () => jump(b.dataset.seg)));
  $('#play').addEventListener('click', () => setPlaying(!S.replay.playing));
  $('#restart').addEventListener('click', () => { S.replay.t = 0; setPlaying(true); });
  $('#scrub').addEventListener('input', (e) => { S.replay.t = Number(e.target.value); });
  new ResizeObserver(() => { if (S.lab) { buildPlot(); drawPlot(S.plan.tp); if (S.replay.shown) drawCharts(); } }).observe($('#plot'));
  const quick = reduced || params.has('t') || params.has('p') || params.has('nointro');
  await show(id, vs);
  requestAnimationFrame(frame);
  await playIntro(quick, false);
}

// Plays the overview, then starts planning (unless something else was chosen meanwhile).
async function playIntro(quick, reset = true) {
  const g = ++S.gen;
  if (reset) {
    hideResults(); S.plan.running = false; S.plan.tp = 0; S.plan.r = 0; S.plan.frozen = false;
    if (S.lab) { drawColumns(0); drawPlot(0); }
  }
  if (!quick) window.scrollTo({ top: 0, behavior: 'smooth' });
  await intro(quick, g);
  if (g !== S.gen) return;
  S.introDone = true;
  if (!S.plan.frozen && !S.replay.shown) {
    if (!quick) $('#planning').scrollIntoView({ behavior: 'smooth', block: 'start' });
    S.plan.tp = 0; S.plan.r = 0; S.plan.running = true;
  }
}

// Jump to a section (from the progress bar, Skip or Replay).
function jump(seg) {
  if (seg === 'intro') { playIntro(reduced); return; }
  S.gen++; intro(true, S.gen); S.introDone = true; S.plan.frozen = false;
  if (seg === 'plan') {
    hideResults(); S.plan.tp = 0; S.plan.r = 0; S.plan.running = true;
    $('#planning').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  } else if (S.replay.shown) {
    S.replay.t = 0; setPlaying(true);
    $('#results').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  } else { S.plan.tp = S.plan.end; finishPlanning(true); }
}

// The video-style bar: one segment per section, sized by its length in real seconds.
function drawBar(now) {
  const R = S.replay;
  const dur = { intro: S.introMs / 1000, plan: unlapse(S.plan.end || LIMIT), lab: 6 };
  const frac = {
    intro: S.introQuick ? 1 : Math.min(1, (now - S.introT0) / S.introMs),
    plan: R.shown ? 1 : Math.min(1, unlapse(S.plan.tp) / dur.plan),
    lab: R.shown ? R.t / R.max : 0,
  };
  const cur = R.shown ? 'lab' : frac.intro < 1 ? 'intro' : 'plan';
  let done = 0, total = 0;
  for (const b of document.querySelectorAll('.seg')) {
    const k = b.dataset.seg;
    b.style.flexGrow = String(dur[k]);
    b.querySelector('.fill').style.width = (100 * frac[k]) + '%';
    b.classList.toggle('cur', k === cur);
    done += dur[k] * frac[k]; total += dur[k];
  }
  const ms = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  $('#sb-time').textContent = `${ms(done)} / ${ms(total)}`;
}

// The automation loop, drawn step by step: protocol -> schedule -> run -> analyze -> back to the protocol; then the
// schedule is singled out with the bottleneck underneath. Resolves when done (at once if quick).
function intro(quick, g) {
  const svg = $('#pipe'), box = $('#intro');
  const boxes = [...svg.querySelectorAll('.box')], arrows = [...svg.querySelectorAll('.arrow')];
  boxes.forEach((b) => b.classList.remove('on'));
  svg.classList.remove('looped', 'focus'); box.classList.remove('focus');
  for (const a of arrows) {
    const n = a.getTotalLength();
    a.style.strokeDasharray = `${n} ${n}`;
    a.style.strokeDashoffset = quick ? '0' : String(n);
    a.style.markerEnd = quick ? '' : 'none';
  }
  const steps = [];
  boxes.forEach((b, k) => {
    steps.push([k ? 450 : 200, () => b.classList.add('on')]);
    steps.push([450, () => { arrows[k].style.strokeDashoffset = '0'; setTimeout(() => { arrows[k].style.markerEnd = ''; }, 380); }]);
  });
  steps.push([500, () => svg.classList.add('looped')]);
  steps.push([900, () => { svg.classList.add('focus'); box.classList.add('focus'); }]);
  steps.push([3200, () => {}]);
  S.introMs = steps.reduce((s, [w]) => s + w, 0); S.introT0 = performance.now(); S.introQuick = quick;
  if (quick) { steps.forEach(([, f]) => f()); return Promise.resolve(); }
  return new Promise((done) => {
    let k = 0;
    const next = () => {
      if (g !== S.gen || k >= steps.length) { done(); return; }
      const [wait, f] = steps[k++];
      setTimeout(() => { if (g === S.gen) f(); next(); }, wait);
    };
    next();
  });
}

// ------------------------------------------------------------------ act 1: planning
function runsShown() {
  return [['ours', S.lab.runs.ours], ['vs', S.lab.runs[S.vs]]];
}

function buildPlot() {
  const el = $('#plot');
  el.replaceChildren();
  const width = Math.max(320, el.clientWidth), height = 260;
  const m = { l: 52, r: 112, t: 12, b: 36 };
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${width} ${height}`).attr('height', height)
    .attr('role', 'img').attr('aria-label', 'Best schedule found so far, in lab hours, against planning time in seconds');
  const vals = runsShown().flatMap(([, r]) => r.plans.map((p) => p[1] / 60));
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = Math.max(0.2, (hi - lo) * 0.12);
  const y = d3.scaleLinear().domain([lo - pad, hi + pad]).nice().range([height - m.b, m.t]);
  const x = d3.scaleLinear().range([m.l, width - m.r]);
  const gx = svg.append('g').attr('class', 'axis').attr('transform', `translate(0,${height - m.b})`);
  svg.append('g').attr('class', 'axis').attr('transform', `translate(${m.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickFormat((v) => v + ' h').tickSize(-(width - m.l - m.r)));
  svg.append('text').attr('class', 'axis-title').attr('x', width - m.r).attr('y', height - 4).attr('text-anchor', 'end').text('planning time');
  const series = runsShown().map(([slot, r]) => {
    const g = svg.append('g').attr('class', `series ${slot}`);
    return { slot, r, path: g.append('path'), dots: g.append('g'), label: g.append('text').attr('class', 'end-label').text(r.label) };
  });
  S.plot = { svg, x, y, gx, series, width, m, xmax: null };
}

function xmaxFor(tp) {
  if (tp >= S.plan.end) return Math.max(10, S.plan.end);
  const steps = [10, 20, 30, 60, 120, 180, 240, 300];
  return steps.find((s) => s >= tp * 1.1) || LIMIT;
}

function drawPlot(tp) {
  const P = S.plot;
  const xmax = xmaxFor(tp);
  if (xmax !== P.xmax) {
    P.xmax = xmax;
    P.x.domain([0, xmax]);
    P.gx.call(d3.axisBottom(P.x).ticks(Math.min(10, Math.floor((P.width - P.m.l - P.m.r) / 60))).tickFormat((v) => v + ' s'));
  }
  for (const s of P.series) {
    const now = Math.min(tp, s.r.end_s);
    const pts = s.r.plans.filter((p) => p[0] <= now).map((p) => [p[0], p[1] / 60]);
    if (!pts.length) { s.path.attr('d', null); s.dots.selectAll('*').remove(); s.label.attr('hidden', ''); continue; }
    const line = [...pts, [now, pts[pts.length - 1][1]]];
    s.path.attr('d', d3.line().curve(d3.curveStepAfter).x((p) => P.x(p[0])).y((p) => P.y(p[1]))(line));
    s.dots.selectAll('circle').data(pts).join((e) => e.append('circle').attr('r', 4).call((c) => c.append('title')))
      .attr('cx', (p) => P.x(p[0])).attr('cy', (p) => P.y(p[1]))
      .select('title').text((p) => `${s.r.label}: ${hours1(p[1] * 60)} h, found after ${secs(p[0])}`);
    s.label.attr('hidden', null).attr('x', P.x(now) + 8).attr('y', P.y(line[line.length - 1][1])).attr('dy', '0.35em');
  }
}

function endText(r) {
  if (r.end.startsWith('stopped by itself')) return 'Finished planning';
  if (r.end === 'memory limit') return 'Stopped: out of memory';
  if (r.end === 'time limit') return 'Stopped at the time limit';
  return 'Stopped';
}

function drawColumns(tp) {
  const shown = runsShown();
  for (const [slot, r] of shown) {
    const col = document.querySelector(`.pcol[data-slot="${slot}"]`);
    const now = Math.min(tp, r.end_s), done = tp >= r.end_s;
    col.classList.toggle('done', done);
    col.querySelector('.pclock').textContent = clock(now);
    const found = r.plans.filter((p) => p[0] <= now);
    col.querySelector('.big').textContent = found.length ? hours1(found[found.length - 1][1]) + ' h' : '—';
    col.querySelector('.pbest .muted').textContent = done ? 'best schedule' : 'best schedule so far';
    const other = shown.find(([s]) => s !== slot)[1];
    const status = done ? endText(r) + (tp < other.end_s ? ` · waiting for ${other.label}` : '') : 'Planning…';
    const st = col.querySelector('.pstatus');
    if (st.textContent !== status) st.textContent = status;
    const badge = col.querySelector('.badge');
    const mine = r.plans.length ? r.plans[r.plans.length - 1][1] : Infinity;
    const theirs = other.plans.length ? other.plans[other.plans.length - 1][1] : Infinity;
    const win = tp >= S.plan.end && mine < theirs;
    badge.hidden = !win;
    if (win) badge.textContent = isFinite(theirs) ? `${hours1(theirs - mine)} h sooner` : 'only schedule';
  }
}

function finishPlanning(scroll) {
  S.plan.running = false;
  drawColumns(S.plan.tp);
  drawPlot(S.plan.tp);
  showResults(scroll);
}

// ------------------------------------------------------------------ act 2: lab replay and Gantt charts
function drawCharts() {
  const lab = S.lab;
  const xmax = Math.max(lab.plans.ours.makespan, lab.plans[S.vs].makespan);
  S.replay.charts = [drawGantt($('#gantt-ours'), lab, 'ours', xmax), drawGantt($('#gantt-vs'), lab, S.vs, xmax)];
}

function hideResults() {
  setPlaying(false);
  S.replay.views.forEach((v) => v.view.dispose());
  S.replay.views = [];
  S.replay.charts = [];
  document.querySelectorAll('.lab.finished').forEach((p) => p.classList.remove('finished'));
  S.replay.shown = false;
  $('#results').hidden = true;
}

function showResults(scroll) {
  if (S.replay.shown) return;
  const lab = S.lab, vs = S.vs;
  $('#results').hidden = false;
  S.replay.shown = true;
  S.replay.max = Math.max(lab.plans.ours.makespan, lab.plans[vs].makespan);
  S.replay.speed = S.replay.max / 60 / 6;   // lab hours per second: the longer schedule plays in about 6 s
  $('#scrub').max = String(Math.ceil(S.replay.max));
  for (const [slot, key] of [['ours', 'ours'], ['vs', vs]]) {
    const panel = document.querySelector(`[data-plan="${slot}"]`);
    const tl = new Timeline(lab, key);
    const view = new LabView(panel.querySelector('.view'), lab, tl,
      { label: `${lab.plans[key].label}: ${lab.plates} plates replayed on a 3D lab floor` });
    panel.querySelector('.name').textContent = lab.plans[key].label;
    S.replay.views.push({ view, tl, panel });
  }
  const [a, b] = S.replay.views.map((v) => v.view);
  a.controls.addEventListener('change', () => { if (!b.syncing) { a.syncing = true; b.syncFrom(a); a.syncing = false; } });
  b.controls.addEventListener('change', () => { if (!a.syncing) { b.syncing = true; a.syncFrom(b); b.syncing = false; } });
  $('#g-ours-h').textContent = `Schedule · ${hours1(lab.plans.ours.makespan)} h`;
  $('#g-vs-h').textContent = `Schedule · ${hours1(lab.plans[vs].makespan)} h`;
  drawCharts();
  const at = Number(params.get('t'));
  if (at > 0) { S.replay.t = Math.min(S.replay.max, at); params.delete('t'); setPlaying(false); } else { S.replay.t = 0; setPlaying(!reduced); }
  if (scroll && !reduced) $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function setPlaying(on) {
  const R = S.replay;
  if (on && R.t >= R.max) R.t = 0;
  R.playing = on;
  $('#play').textContent = on ? 'Pause' : 'Play';
}

// ------------------------------------------------------------------ setup and the frame loop
async function show(id, vs) {
  hideResults();
  const lab = await loadLab(id);
  S.lab = lab;
  S.vs = vs;
  S.plan.end = Math.max(...runsShown().map(([, r]) => r.end_s));
  for (const [slot, r] of runsShown()) document.querySelector(`.pcol[data-slot="${slot}"] .pname`).textContent = r.label;
  $('#plates-n').textContent = String(lab.plates);
  buildPlot();
  const p = Number(params.get('p'));
  if (params.has('t') || reduced) { S.plan.tp = S.plan.end; finishPlanning(false); return; }
  if (p > 0) { S.plan.tp = Math.min(p, S.plan.end); S.plan.frozen = true; params.delete('p'); }
  else { S.plan.tp = 0; S.plan.r = 0; S.plan.frozen = false; }
  S.plan.running = !!S.introDone;
  drawColumns(S.plan.tp);
  drawPlot(S.plan.tp);
}

function frame(now) {
  drawBar(now);
  const dt = S.last === null ? 0 : (now - S.last) / 1000;
  S.last = now;
  const P = S.plan;
  if (S.lab && P.running) {
    if (!P.frozen) { P.r += dt; P.tp = Math.min(P.end, Math.max(P.tp, lapse(P.r))); }
    drawColumns(P.tp);
    drawPlot(P.tp);
    if (P.tp >= P.end) finishPlanning(true);
  }
  const R = S.replay;
  if (R.shown) {
    if (R.playing) {
      R.t = Math.min(R.max, R.t + dt * R.speed * 60);
      if (R.t >= R.max) setPlaying(false);
    }
    $('#clock').textContent = hm(R.t);
    const scrub = $('#scrub');
    if (document.activeElement !== scrub) scrub.value = String(R.t);
    for (const { view, tl, panel } of R.views) {
      view.update(Math.min(R.t, tl.makespan));
      const n = tl.doneCount(R.t), total = S.lab.plates;
      panel.querySelector('.count').textContent = `${n} of ${total} plates done`;
      panel.querySelector('.progress > div').style.width = (100 * Math.min(1, R.t / tl.makespan)) + '%';
      const banner = panel.querySelector('.banner');
      const fin = R.t >= tl.makespan;
      panel.classList.toggle('finished', fin);
      banner.hidden = !fin;
      if (fin) banner.textContent = `All done · ${hours1(tl.makespan)} h`;
    }
    for (const c of R.charts) c.cursor(R.t);
  }
  requestAnimationFrame(frame);
}

start().catch((err) => {
  const box = $('#error');
  box.hidden = false;
  box.textContent = 'The results could not load: ' + err.message;
});
