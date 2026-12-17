// Home page: headline numbers, the lab floor in 3D (plates waiting in the store), and the three recipes.
import { loadIndex, loadLab, Timeline, hours1 } from './lab.js';
import { LabView } from './scene.js';

const $ = (s) => document.querySelector(s);
const MACHINE = { lh: 'Liquid handler', cf: 'Centrifuge', se: 'Plate sealer', tc: 'Thermocycler', inc: 'Incubator', wash: 'Plate washer', rd: 'Plate reader' };
const CLASS = { PCR: 'pcr', ELISA: 'elisa', CELL: 'cell' };
const NAME = { PCR: 'PCR plate', ELISA: 'ELISA plate', CELL: 'Cell plate' };

async function start() {
  const index = await loadIndex();
  const row = index.find((r) => r.id === 'lab-12') || index[0];
  $('#hl-plates').textContent = String(row.plates);
  $('#hl-ours').textContent = hours1(row.makespan.ours);
  $('#hl-optic').textContent = hours1(row.makespan.optic);

  const lab = await loadLab(row.id);
  const view = new LabView($('#floor .view'), lab, new Timeline(lab, 'ours'), { label: 'The lab floor with its machines, carriers and plates' });
  const loop = () => { view.update(0); requestAnimationFrame(loop); };
  loop();

  const box = $('#recipes');
  for (const type of ['PCR', 'ELISA', 'CELL']) {
    const job = lab.jobs.find((j) => j.type === type);
    const h = document.createElement('h3');
    h.textContent = NAME[type];
    box.appendChild(h);
    const line = document.createElement('div');
    line.className = 'recipe';
    job.steps.forEach((s, k) => {
      if (k) { const a = document.createElement('span'); a.className = 'arrow'; a.textContent = '→'; a.setAttribute('aria-hidden', 'true'); line.appendChild(a); }
      const chip = document.createElement('span');
      chip.className = 'chip ' + CLASS[type];
      chip.textContent = s.name;
      const sm = document.createElement('small');
      const extra = s.temp ? `, ${s.temp} °C` : s.paired ? ', with a second PCR plate' : s.lot ? `, needs ${s.lot.startsWith('mix') ? 'master mix' : 'antibody'}` : '';
      sm.textContent = `${MACHINE[s.kind]}, ${s.minutes} min${extra}`;
      chip.appendChild(sm);
      line.appendChild(chip);
    });
    box.appendChild(line);
  }
}

start().catch((err) => {
  const box = $('#error');
  box.hidden = false;
  box.textContent = 'The page could not load its data: ' + err.message;
});
