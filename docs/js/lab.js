// Shared helpers: loading a lab, colors, time formatting, and the state of a recorded plan at any time t (minutes).

export async function loadIndex() {
  const r = await fetch('data/index.json');
  if (!r.ok) throw new Error('data/index.json: ' + r.status);
  return r.json();
}

export async function loadLab(id) {
  const r = await fetch(`data/${id}.json`);
  if (!r.ok) throw new Error(`data/${id}.json: ` + r.status);
  return r.json();
}

export const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const ASSAY_VAR = { PCR: '--pcr', ELISA: '--elisa', CELL: '--cell' };
export const ASSAY_NAME = { PCR: 'PCR', ELISA: 'ELISA', CELL: 'Cell' };

export const hm = (min) => {
  const m = Math.max(0, Math.round(Number(min)));
  return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0');
};
export const hours1 = (min) => (Number(min) / 60).toFixed(1);

const byStart = (a, b) => a.start - b.start;

// The state of one planner's schedule at any moment.
export class Timeline {
  constructor(lab, key) {
    this.lab = lab;
    this.plan = lab.plans[key];
    this.makespan = this.plan.makespan;
    this.type = new Map(lab.jobs.map((j) => [j.plate, j.type]));
    this.stepName = new Map(lab.jobs.flatMap((j) => j.steps.map((s) => [s.step, s.name])));
    this.work = new Map();      // machine -> its jobs (steps, preparations, temperature changes)
    this.moves = new Map();     // carrier -> its moves
    this.plateMoves = new Map(); // plate -> the moves that carry it
    this.plateDone = new Map(); // plate -> time its last step ends
    this.lastStep = new Map(lab.jobs.map((j) => [j.plate, j.steps[j.steps.length - 1].step]));
    for (const iv of this.plan.intervals) {
      if (iv.kind === 'move') {
        push(this.moves, iv.agent, iv);
        push(this.plateMoves, iv.plate, iv);
      } else {
        push(this.work, iv.agent, iv);
        if (iv.kind === 'step') {
          const steps = iv.steps || [iv.step], plates = iv.plates || [iv.plate];
          steps.forEach((s, k) => { if (this.lastStep.get(plates[k]) === s) this.plateDone.set(plates[k], iv.end); });
        }
      }
    }
    for (const m of [this.work, this.moves, this.plateMoves]) for (const v of m.values()) v.sort(byStart);
    this.doneTimes = [...this.plateDone.values()].sort((a, b) => a - b);
  }

  activeJob(machine, t) {
    for (const iv of this.work.get(machine) || []) {
      if (iv.start > t) break;
      if (t < iv.end) return iv;
    }
    return null;
  }

  // Incubator temperature at t: {temp, to (while changing)}.
  temperature(machine, t) {
    let temp = this.lab.start_temp;
    for (const iv of this.work.get(machine) || []) {
      if (iv.kind !== 'temp') continue;
      if (iv.end <= t) temp = iv.temp_to;
      else if (iv.start <= t) return { temp: iv.temp_from, to: iv.temp_to };
    }
    return { temp };
  }

  // Where a carrier is: {from, to, f} (f = 0..1 along the way), and the move it is making, if any.
  carrier(c, t) {
    const ms = this.moves.get(c) || [];
    let prev = null;
    for (const iv of ms) {
      if (iv.start <= t && t < iv.end) return { from: iv.src, to: iv.dst, f: (t - iv.start) / (iv.end - iv.start), move: iv };
      if (iv.end <= t) prev = iv;
      if (iv.start > t) {
        // between moves: drive (outside the model, which counts no empty driving) to the next pick-up just before it
        const here = prev ? prev.dst : 'store';
        const lead = Math.min(3, iv.start - (prev ? prev.end : 0));
        const f = lead > 0 ? (t - (iv.start - lead)) / lead : 1;
        return f > 0 ? { from: here, to: iv.src, f: Math.min(1, f), move: null } : { from: here, to: here, f: 0, move: null };
      }
    }
    const here = prev ? prev.dst : 'store';
    return { from: here, to: here, f: 0, move: null };
  }

  // Where a plate is: {mode: 'store' | 'carried' | 'at' | 'done', place, carrier}.
  plate(p, t) {
    const done = this.plateDone.get(p);
    if (done !== undefined && t >= done) return { mode: 'done', place: 'done' };
    const ms = this.plateMoves.get(p) || [];
    let place = 'store', since = -1;
    for (const iv of ms) {
      if (iv.start > t) break;
      if (t < iv.end) return { mode: 'carried', carrier: iv.agent };
      place = iv.dst; since = iv.end;
    }
    return { mode: place === 'store' ? 'store' : 'at', place, since };
  }

  doneCount(t) {
    let n = 0;
    for (const d of this.doneTimes) { if (d <= t) n++; else break; }
    return n;
  }
}

function push(map, k, v) {
  if (!map.has(k)) map.set(k, []);
  map.get(k).push(v);
}
