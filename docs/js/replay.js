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
  addEventListener('scroll', () => requestAnimationFrame(mapFromScroll), { passive: true });
  addEventListener('resize', () => { delete $('#map').dataset.placed; mapFromScroll(); });
  const io = new IntersectionObserver((es) => es.forEach((x) => x.isIntersecting && x.target.classList.add('in')), { threshold: 0.4 });
  document.querySelectorAll('.chapter').forEach((c) => io.observe(c));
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
    if (!quick) $('#ch1').scrollIntoView({ behavior: 'smooth', block: 'start' });
    S.plan.tp = 0; S.plan.r = 0; S.plan.running = true;
  }
}

// Jump to a part (from the chapter bar, Skip or Replay).
function jump(seg) {
  if (seg === 'intro') { playIntro(reduced); return; }
  const go = (el) => el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  if (seg === 'ch2') { go($('#ch2')); return; }
  S.gen++; intro(true, S.gen); S.introDone = true; S.plan.frozen = false;
  if (seg === 'plan') { hideResults(); S.plan.tp = 0; S.plan.r = 0; S.plan.running = true; go($('#ch1')); }
  else if (S.replay.shown) { S.replay.t = 0; setPlaying(true); go($('#results')); }
  else { S.plan.tp = S.plan.end; finishPlanning(true); }
}

// The chapter bar: Overview | 1 Planning (race, lab replay) | 2 + Execution (coming next), sized by real seconds.
function drawBar(now) {
  const R = S.replay;
  const dur = { intro: S.introMs / 1000, plan: unlapse(S.plan.end || LIMIT), lab: 6 };
  const frac = {
    intro: S.introQuick ? 1 : Math.min(1, (now - S.introT0) / S.introMs),
    plan: R.shown ? 1 : Math.min(1, unlapse(S.plan.tp) / dur.plan),
    lab: R.shown ? R.t / R.max : 0,
    ch2: 0,
  };
  const total = dur.intro + dur.plan + dur.lab;
  const cur = R.shown || frac.intro >= 1 ? 1 : 0;
  const grow = [dur.intro, dur.plan + dur.lab, total * 0.22];
  document.querySelectorAll('.chap').forEach((c, i) => { c.style.flexGrow = String(grow[i]); c.classList.toggle('cur', i === cur); });
  let done = 0;
  for (const b of document.querySelectorAll('.seg')) {
    const k = b.dataset.seg;
    if (dur[k]) { b.style.flexGrow = String(dur[k]); done += dur[k] * frac[k]; }
    b.querySelector('.fill').style.width = (100 * frac[k]) + '%';
  }
  const ms = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  $('#sb-time').textContent = `${ms(done)} / ${ms(total)}`;
}

// Small tween for SVG geometry (CSS cannot animate these attributes everywhere).
function tween(ms, from, to, apply) {
  if (ms <= 0 || reduced) { apply(to); return; }
  const t0 = performance.now();
  const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  const step = (now) => {
    const p = Math.min(1, (now - t0) / ms), e = ease(p), v = {};
    for (const k in to) v[k] = from[k] + (to[k] - from[k]) * e;
    apply(v);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Focus 1 = Planning; focus 2 = Planning + Execution. The dark highlight stretches from one to the other, the tags
// follow its centre, and a return arrow appears between the two boxes.
const FOCUS = {
  1: { w: 190, c: 360, tw: 150, tag: 'Focus 1 · now', nb: 'Must be', rest: 'fast · scalable · flexible' },
  2: { w: 435, c: 482.5, tw: 160, tag: 'Focus 2 · next', nb: 'Re-plan', rest: 'while the lab runs' },
};
function setFocus(n, instant) {
  const svg = $('#pipe'), f = FOCUS[n], prev = S.focusGeo || { w: 190, c: 360, tw: 150 };
  const hl = svg.querySelector('.hl'), tag = svg.querySelector('.focus-tag'), neck = svg.querySelector('.neck');
  const [tagRect, tagText] = [tag.querySelector('rect'), tag.querySelector('text')], neckText = neck.querySelector('text');
  const boxes = svg.querySelectorAll('.box'), mid = svg.querySelector('.arrow[data-k="1"]');
  boxes[1].classList.add('lit');
  boxes[2].classList.toggle('lit', n === 2);
  mid.classList.toggle('lit', n === 2);
  mid.setAttribute('marker-end', n === 2 ? 'url(#head-lit)' : 'url(#head)');
  svg.classList.toggle('f2', n === 2);
  const swapText = () => {
    tagText.textContent = f.tag;
    neckText.querySelector('.nb').textContent = f.nb;
    neckText.querySelector('.rest').textContent = f.rest;
  };
  if (instant) swapText();
  else {
    tagText.classList.add('swap'); neckText.classList.add('swap');
    setTimeout(() => { swapText(); tagText.classList.remove('swap'); neckText.classList.remove('swap'); }, 260);
  }
  tween(instant ? 0 : 650, prev, { w: f.w, c: f.c, tw: f.tw }, (v) => {
    hl.setAttribute('width', v.w);
    tagRect.setAttribute('x', v.c - v.tw / 2); tagRect.setAttribute('width', v.tw); tagText.setAttribute('x', v.c);
    neck.setAttribute('transform', `translate(${v.c - 360} 0)`);
  });
  S.focusGeo = { w: f.w, c: f.c, tw: f.tw };
}

// The header map: the loop in small, with a highlight that slides to the chapter on screen.
function setMap(state) {
  const map = $('#map');
  if (map.dataset.state === String(state) && map.dataset.placed) return;
  map.dataset.state = String(state); map.dataset.placed = '1';
  const mbs = [...map.querySelectorAll('.mb')], ars = [...map.querySelectorAll('.ar')];
  const [a, b] = state === 0 ? [0, 3] : state === 1 ? [1, 1] : [1, 2];
  const left = mbs[a].offsetLeft, right = mbs[b].offsetLeft + mbs[b].offsetWidth;
  const hl = map.querySelector('.hl');
  hl.style.left = left + 'px'; hl.style.width = (right - left) + 'px';
  mbs.forEach((m, i) => m.classList.toggle('lit', state > 0 && i >= a && i <= b));
  ars.forEach((r, i) => r.classList.toggle('lit', state > 0 && i >= a && i < b));
}
function mapFromScroll() {
  if (!$('#map').classList.contains('on')) return;
  const y = innerHeight * 0.5, top = (id) => $(id).getBoundingClientRect().top;
  const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  setMap(atEnd || top('#ch2') < y ? 2 : top('#ch1') < y ? 1 : 0);
}

// The intro diagram shrinks and flies into the header map.
function flyToMap() {
  const svg = $('#pipe'), map = $('#map');
  const src = svg.getBoundingClientRect(), dst = map.getBoundingClientRect();
  const land = () => { map.classList.add('on'); delete map.dataset.placed; mapFromScroll(); };
  if (reduced || !dst.width || !svg.animate) { land(); return; }
  const ghost = svg.cloneNode(true);
  ghost.removeAttribute('id'); ghost.setAttribute('aria-hidden', 'true');
  ghost.classList.add('ghost');
  // the ghost keeps #pipe's look through a wrapper with the same id-free styles
  const wrap = document.createElement('div');
  wrap.className = 'ghost-wrap';
  Object.assign(wrap.style, { position: 'fixed', left: src.left + 'px', top: src.top + 'px', width: src.width + 'px', zIndex: 50,
    pointerEvents: 'none', transformOrigin: '0 0' });
  wrap.appendChild(ghost);
  document.body.appendChild(wrap);
  const k = dst.width / src.width;
  const dx = dst.left - src.left, dy = dst.top + dst.height / 2 - (src.top + (src.height * k) / 2);
  wrap.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(${k})`, opacity: 0.15 }],
    { duration: 800, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' }).onfinish = () => wrap.remove();
  setTimeout(land, 520);
}

// The automation loop, drawn step by step; then focus 1 (planning), focus 2 (planning + execution), back to focus 1,
// and the diagram flies into the header map. Resolves when done (at once if quick).
function intro(quick, g) {
  const svg = $('#pipe'), box = $('#intro');
  const boxes = [...svg.querySelectorAll('.box')], arrows = [...svg.querySelectorAll('.arrow:not(.back)')];
  boxes.forEach((b) => b.classList.remove('on', 'lit'));
  svg.classList.remove('looped', 'focus', 'f2'); box.classList.remove('focus');
  S.focusGeo = null; setFocus(1, true); boxes.forEach((b) => b.classList.remove('lit'));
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
  steps.push([800, () => { svg.classList.add('focus'); box.classList.add('focus'); setFocus(1, true); }]);
  steps.push([2600, () => setFocus(2, quick)]);
  steps.push([2600, () => setFocus(1, quick)]);
  steps.push([1300, () => (quick ? null : flyToMap())]);
  steps.push([900, () => {}]);
  S.introMs = steps.reduce((s, [w]) => s + w, 0); S.introT0 = performance.now(); S.introQuick = quick;
  if (quick) {
    steps.forEach(([, f]) => f());
    const map = $('#map'); map.classList.add('on'); delete map.dataset.placed; mapFromScroll();
    return Promise.resolve();
  }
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
