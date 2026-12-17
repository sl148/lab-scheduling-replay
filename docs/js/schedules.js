// Method & data page: lab time of every planner's schedule for every batch size.
import { loadIndex, hours1 } from './lab.js';

const $ = (s) => document.querySelector(s);

async function start() {
  const index = await loadIndex();
  const tb = $('#sizes tbody');
  for (const r of index) {
    const m = r.makespan;
    const tr = document.createElement('tr');
    [String(r.plates), String(r.steps), hours1(m.ours), hours1(m.optic), hours1(m.tfd), hours1(m.cp4tp),
     (m.optic / m.ours).toFixed(2) + '×'].forEach((t) => {
      const td = document.createElement('td'); td.textContent = t; tr.appendChild(td);
    });
    tb.appendChild(tr);
  }
}

start().catch((err) => {
  const box = $('#error');
  box.hidden = false;
  box.textContent = 'The data could not load: ' + err.message;
});
