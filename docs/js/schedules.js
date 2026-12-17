// Schedules page: both planners' schedules as Gantt charts on one time axis, and a table of all batch sizes.
import { loadIndex, loadLab, hm, hours1, cssVar, ASSAY_VAR } from './lab.js';

const d3 = window.d3;
const $ = (s) => document.querySelector(s);
const ROWS = ['lh1', 'lh2', 'cf1', 'se1', 'tc1', 'tc2', 'inc1', 'inc2', 'inc3', 'wash1', 'rd1', 'c1', 'c2'];
let current = null;

async function start() {
  const index = await loadIndex();
  const sel = $('#batch');
  for (const r of index) sel.appendChild(new Option(`${r.plates} plates (${r.steps} steps)`, r.id));
  sel.value = new URLSearchParams(location.search).get('lab') || 'lab-12';
  sel.addEventListener('change', () => { history.replaceState(null, '', '?lab=' + sel.value); show(sel.value); });
  const tb = $('#sizes tbody');
  for (const r of index) {
    const tr = document.createElement('tr');
    [String(r.plates), String(r.steps), hours1(r.makespan.ours), hours1(r.makespan.cp4tp),
     (r.makespan.cp4tp / r.makespan.ours).toFixed(1) + '×'].forEach((t) => {
      const td = document.createElement('td'); td.textContent = t; tr.appendChild(td);
    });
    tb.appendChild(tr);
  }
  await show(sel.value);
  new ResizeObserver(() => current && draw(current)).observe($('#gantt-ours'));
}

async function show(id) {
  current = await loadLab(id);
  draw(current);
}

function draw(lab) {
  const xmax = Math.max(lab.plans.ours.makespan, lab.plans.cp4tp.makespan);
  for (const key of ['ours', 'cp4tp']) {
    gantt(document.querySelector(`#gantt-${key}`), lab, key, xmax);
    document.querySelector(`#mk-${key}`).textContent = hours1(lab.plans[key].makespan);
  }
}

function gantt(el, lab, key, xmax) {
  el.replaceChildren();
  const plan = lab.plans[key];
  const type = new Map(lab.jobs.map((j) => [j.plate, j.type]));
  const label = new Map([...lab.machines, ...lab.carriers].map((m) => [m.id, m.label]));
  const width = Math.max(300, el.clientWidth);
  const rowH = 18, gap = 4, top = 4, axisH = 26;
  const svg = d3.select(el).append('svg').attr('role', 'img')
    .attr('aria-label', `${plan.label}: schedule for ${lab.plates} plates, one row per machine, time in hours`);
  const defs = svg.append('defs');
  const pat = defs.append('pattern').attr('id', `stripes-${key}`).attr('width', 6).attr('height', 6)
    .attr('patternUnits', 'userSpaceOnUse').attr('patternTransform', 'rotate(45)');
  pat.append('rect').attr('width', 6).attr('height', 6).style('fill', cssVar('--neutral-light'));
  pat.append('rect').attr('width', 3).attr('height', 6).style('fill', cssVar('--neutral'));
  const probe = svg.append('text');
  let lw = 0;
  for (const m of ROWS) { probe.text(label.get(m)); lw = Math.max(lw, probe.node().getComputedTextLength()); }
  probe.remove();
  const left = Math.ceil(lw) + 10, right = 14;
  const height = top + ROWS.length * (rowH + gap) + axisH;
  svg.attr('viewBox', `0 0 ${width} ${height}`).attr('height', height);
  const x = d3.scaleLinear().domain([0, xmax / 60]).range([left, width - right]);
  const y = (m) => top + ROWS.indexOf(m) * (rowH + gap);
  svg.append('g').attr('transform', `translate(0,${top + ROWS.length * (rowH + gap)})`)
    .call(d3.axisBottom(x).ticks(Math.max(2, Math.floor((width - left - right) / 70))).tickFormat((v) => v + ' h')
      .tickSize(-(ROWS.length * (rowH + gap))));
  svg.append('g').selectAll('text').data(ROWS).join('text')
    .attr('x', left - 8).attr('y', (m) => y(m) + rowH / 2).attr('dy', '0.35em').attr('text-anchor', 'end').text((m) => label.get(m));
  const color = (iv) => {
    if (iv.kind === 'temp') return `url(#stripes-${key})`;
    if (iv.kind === 'prep') return cssVar('--neutral');
    return cssVar(ASSAY_VAR[type.get(iv.plate || iv.plates[0])]);
  };
  const tip = d3.select(el).append('div').attr('class', 'tip').attr('hidden', '');
  svg.append('g').selectAll('rect').data(plan.intervals).join('rect')
    .attr('x', (iv) => x(iv.start / 60))
    .attr('y', (iv) => y(iv.agent) + (iv.kind === 'move' ? 3 : 0))
    .attr('width', (iv) => Math.max(1, x(iv.end / 60) - x(iv.start / 60) - (iv.end - iv.start > 10 ? 1 : 0)))
    .attr('height', (iv) => (iv.kind === 'move' ? rowH - 6 : rowH))
    .attr('rx', 2)
    .style('fill', color)
    .on('pointermove', (ev, iv) => {
      const box = el.getBoundingClientRect();
      tip.attr('hidden', null).selectAll('*').remove();
      const who = iv.plates ? iv.plates.join(' + ').toUpperCase() : iv.plate ? iv.plate.toUpperCase() : iv.kind === 'prep' ? 'Reagent' : 'Incubator';
      tip.append('b').text(who);
      tip.append('div').text(iv.what);
      tip.append('div').attr('class', 'muted').text(`${label.get(iv.agent)}, ${hm(iv.start)}–${hm(iv.end)} (${Math.round(iv.end - iv.start)} min)`);
      const tw = tip.node().offsetWidth, px = ev.clientX - box.left, py = ev.clientY - box.top;
      tip.style('left', Math.min(Math.max(0, px + 12), box.width - tw) + 'px').style('top', (py + 14) + 'px');
    })
    .on('pointerleave', () => tip.attr('hidden', ''));
}

start().catch((err) => {
  const box = $('#error');
  box.hidden = false;
  box.textContent = 'The schedules could not load: ' + err.message;
});
