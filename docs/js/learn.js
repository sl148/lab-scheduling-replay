// Chapter 2, planning + execution: a hang fails in the lab, the scene freezes, simulation tries many variations of it,
// a VLM reads the runs and rewrites the skill, the lab retries and succeeds; then three arms run the whole job.
// Everything is drawn from one clock (t, seconds), so any moment can be shown by setting t. Illustration, not recorded runs.

const NS = 'http://www.w3.org/2000/svg';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
};
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const lerp = (a, b, p) => a + (b - a) * p;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const rad = (d) => (d * Math.PI) / 180;
// Small deterministic random numbers, so every loop shows the same variations.
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// ---------- timeline (seconds) ----------
const T = {
  failEnd: 6.8, freezeEnd: 8.0, send: [8.0, 9.2], spawn: [9.2, 10.0], runs: [10.0, 15.6],
  feed: [15.6, 16.6], code: [16.4, 21.5], back: [21.5, 22.7], reset: 22.2, succ: 22.7, succEnd: 30.7,
  all: [31.7, 44.0], end: 45.0,
};
const STEPS = [
  { t: 0, name: 'Fails in the lab' },
  { t: T.send[0], name: 'Many variations' },
  { t: T.feed[0], name: 'VLM fixes the skill' },
  { t: T.back[0], name: 'Succeeds' },
  { t: T.all[0], name: 'Three arms' },
];

// ---------- one episode: pick a pipette from the rack and hang it ----------
// Scene units: 600 x 360, table at y = 300. A pipette is drawn from its top (x, y), turned by th degrees
// (positive = tip swings toward the arm).
const L = 120, TABLE = 300, RACK_TOP = 172, D = 8;
const POLICY = { v1: { g: 8, w: 6 }, v2: { g: 48, w: 3.5 } }; // grasp point from the top, finger half-gap when closed

function episode(cfg, j, ok, policy, s) {
  const { g, w } = POLICY[policy];
  const rx = cfg.rack[j], sx = cfg.slots[j], hy = cfg.hy, bx = cfg.bx;
  const restTop = hy - 28;
  const K = [ // s, x, y, closed
    [0, bx - 110, 140, 0], [1.2, rx, RACK_TOP + g - 60, 0], [1.8, rx, RACK_TOP + g, 0], [2.1, rx, RACK_TOP + g, 1],
    [2.8, rx, RACK_TOP + g - 90, 1], [4.6, sx, restTop + g - 60, 1], [5.6, sx, restTop + g, 1], [6.0, sx, restTop + g, 0],
    [6.6, sx, restTop + g - 50, 0], [8, bx - 110, 140, 0],
  ];
  let i = 0;
  while (i < K.length - 2 && s > K[i + 1][0]) i++;
  const [s0, x0, y0, c0] = K[i], [s1, x1, y1] = K[i + 1];
  const p = ease(seg(s, s0, s1));
  const grip = { x: lerp(x0, x1, p), y: lerp(y0, y1, p), gap: c0 && s < 6.0 ? w : 10 };
  if (s >= 2.1 && s < 6.0) grip.gap = w;
  let pip;
  if (s < 2.1) pip = { x: rx, y: RACK_TOP, th: 0 };
  else if (ok) pip = s < 6.0 ? { x: grip.x, y: grip.y - g, th: 0 } : { x: sx, y: restTop, th: 0 };
  else {
    // Held at the bulb: the pipette swings as the arm carries it, reaches the hanger tilted, hits the plate and falls.
    const tilt = (u) => 24 * ease(seg(u, 2.2, 4.4)) + 7 * Math.sin((u - 2.2) * 5.5) * Math.exp(-(u - 2.2) * 0.5) * seg(u, 2.2, 2.6);
    const knock = 5.15;
    if (s < knock) {
      const th = tilt(s);
      pip = { x: grip.x + g * Math.sin(rad(th)), y: grip.y - g * Math.cos(rad(th)), th };
    } else {
      const gk = keyAt(K, knock);
      const th0 = tilt(knock), q = seg(s, knock, knock + 0.9);
      const th = lerp(th0, 90, 1 - Math.pow(1 - q, 2));
      let y = lerp(gk.y - g, TABLE - 4, q * q), x = lerp(gk.x, gk.x + 26, q);
      const low = y + L * Math.cos(rad(th));
      if (low > TABLE - 2) y -= low - (TABLE - 2);
      if (q >= 1) { y = TABLE - 4; x = gk.x + 26; }
      pip = { x, y, th };
      if (s >= knock && s < 6.0) grip.gap = w;
    }
  }
  return { grip, pip };
}
function keyAt(K, s) {
  let i = 0;
  while (i < K.length - 2 && s > K[i + 1][0]) i++;
  const p = ease(seg(s, K[i][0], K[i + 1][0]));
  return { x: lerp(K[i][1], K[i + 1][1], p), y: lerp(K[i][2], K[i + 1][2], p) };
}

// ---------- a scene: table, rack, hanger, pipettes, one arm ----------
function makeScene(parent, cfg) {
  const g = el('g', { class: 'scene' }, parent);
  el('line', { class: 'table', x1: 20, y1: TABLE, x2: 580, y2: TABLE }, g);
  const rackL = Math.min(...cfg.rack) - 16, rackR = Math.max(...cfg.rack) + 16;
  el('rect', { class: 'rack', x: rackL, y: TABLE - 42, width: rackR - rackL, height: 42, rx: 4 }, g);
  el('rect', { class: 'post', x: cfg.hx, y: cfg.hy - 10, width: 10, height: TABLE - cfg.hy + 10, rx: 2 }, g);
  const plateL = Math.min(...cfg.slots) - 24;
  el('rect', { class: 'plate', x: plateL, y: cfg.hy, width: cfg.hx - plateL + 4, height: 6, rx: 2 }, g);
  for (const sx of cfg.slots) el('rect', { class: 'slot', x: sx - 3.5, y: cfg.hy - 0.5, width: 7, height: 7 }, g);
  const pips = cfg.rack.map(() => {
    const p = el('g', { class: 'pip' }, g);
    el('rect', { class: 'bulb', x: -4.5, y: 0, width: 9, height: 22, rx: 4 }, p);
    el('rect', { class: 'collar', x: -7, y: 23, width: 14, height: 4, rx: 1 }, p);
    el('path', { class: 'glass', d: `M-2 27 H2 V${L - 12} L0.4 ${L} H-0.4 L-2 ${L - 12} Z` }, p);
    return p;
  });
  // rack front drawn over the pipette tips
  el('rect', { class: 'rack-front', x: rackL, y: TABLE - 30, width: rackR - rackL, height: 30, rx: 3 }, g);
  const arm = el('g', { class: 'arm' }, g);
  el('rect', { class: 'base', x: cfg.bx - 30, y: TABLE - 20, width: 60, height: 20, rx: 5 }, arm);
  el('line', { class: 'col', x1: cfg.bx, y1: TABLE - 20, x2: cfg.bx, y2: 250 }, arm);
  const up = el('line', { class: 'link' }, arm), fore = el('line', { class: 'link' }, arm);
  el('circle', { class: 'joint', cx: cfg.bx, cy: 250, r: 9 }, arm);
  const jE = el('circle', { class: 'joint', r: 8 }, arm);
  const wrist = el('line', { class: 'wrist' }, arm), palm = el('line', { class: 'palm' }, arm);
  const fl = el('rect', { class: 'finger', width: 3.5, height: 24, rx: 1.5 }, arm), fr = el('rect', { class: 'finger', width: 3.5, height: 24, rx: 1.5 }, arm);
  const L1 = 200, L2 = 200;
  return {
    g, cfg,
    set(state) {
      cfg.rack.forEach((rx, j) => {
        const p = state.pips[j];
        pips[j].setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)}) rotate(${p.th.toFixed(2)})`);
        pips[j].style.opacity = p.o ?? 1;
      });
      const G = state.grip, W = { x: G.x, y: G.y - 30 }, S = { x: cfg.bx, y: 250 };
      let dx = W.x - S.x, dy = W.y - S.y, d = Math.hypot(dx, dy);
      d = Math.min(d, L1 + L2 - 1);
      const a = Math.atan2(dy, dx), b = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
      const e1 = { x: S.x + L1 * Math.cos(a - b), y: S.y + L1 * Math.sin(a - b) }, e2 = { x: S.x + L1 * Math.cos(a + b), y: S.y + L1 * Math.sin(a + b) };
      const E = e2; // the base stands right of every target: this is always elbow up
      void e1;
      const set = (n, o) => { for (const k in o) n.setAttribute(k, o[k].toFixed ? o[k].toFixed(2) : o[k]); };
      set(up, { x1: S.x, y1: S.y, x2: E.x, y2: E.y });
      set(fore, { x1: E.x, y1: E.y, x2: W.x, y2: W.y });
      set(jE, { cx: E.x, cy: E.y });
      set(wrist, { x1: W.x, y1: W.y, x2: W.x, y2: W.y + 8 });
      set(palm, { x1: W.x - 14, y1: W.y + 8, x2: W.x + 14, y2: W.y + 8 });
      set(fl, { x: G.x - G.gap - 3.5, y: W.y + 8 });
      set(fr, { x: G.x + G.gap, y: W.y + 8 });
    },
  };
}

const restPose = (cfg, j) => ({ x: cfg.rack[j], y: RACK_TOP, th: 0 });
const hungPose = (cfg, j) => ({ x: cfg.slots[j], y: cfg.hy - 28, th: 0 });
const HOME = (cfg) => ({ x: cfg.bx - 110, y: 140, gap: 10 });

// A scene that runs its pipettes one after another: run k starts at starts[k] (in episode seconds) and ends ok[k].
function sceneState(cfg, s, starts, ok, policy) {
  const pips = cfg.rack.map((_, j) => restPose(cfg, j));
  let grip = HOME(cfg);
  starts.forEach((s0, k) => {
    if (s < s0) return;
    const r = episode(cfg, k, ok[k], policy, Math.min(s - s0, D));
    pips[k] = r.pip;
    if (s - s0 < D) grip = r.grip;
  });
  return { pips, grip };
}

// ---------- the stage ----------
const LAB = { bx: 470, rack: [124, 106, 88], slots: [300, 265, 230], hx: 350, hy: 150 };
const W = 1240, H = 400, RX = 640; // right panel starts at x = RX
const CODE = [
  [' ', 'def hang(arm, pipette, hanger):'],
  [' ', '    slot = hanger.free_slot()'],
  ['-', '    grasp = pipette.point("bulb")'],
  ['+', '    grasp = pipette.point("shaft", below="collar")'],
  [' ', '    arm.pick(pipette, at=grasp)'],
  ['-', '    arm.move_above(slot)'],
  ['+', '    arm.move_above(slot, keep="vertical", speed=0.5)'],
  ['+', '    arm.check(pipette.tilt < 3)'],
  [' ', '    arm.lower(until="collar_contact")'],
  [' ', '    arm.release()'],
];

export function mountLearn(root) {
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'learn-svg', role: 'img',
    'aria-label': 'Left, the lab: a robot arm grasps a pipette at the bulb, it swings and falls instead of hanging. The scene freezes. ' +
      'Right, simulation: sixteen variations of the scene run the same skill quickly, most fail. A VLM reads the runs and rewrites the hang skill: ' +
      'grasp the shaft below the collar, keep it vertical, check the tilt. Back in the lab the arm now hangs the pipette. Then three arms hang nine pipettes.' });
  root.appendChild(svg);

  // panels
  const left = el('g', { class: 'panel left' }, svg);
  el('rect', { class: 'pbg', x: 0, y: 0, width: 600, height: H, rx: 16 }, left);
  const lTitle = el('text', { class: 'ptitle', x: 22, y: 34 }, left);
  const lSub = el('text', { class: 'psub', x: 22, y: 56 }, left);
  const labG = el('g', { class: 'labscene', transform: 'translate(0 40)' }, left);
  const lab = makeScene(labG, LAB);
  const badge = el('g', { class: 'badge' }, left);
  const badgeR = el('rect', { x: 0, y: 16, height: 30, rx: 15 }, badge), badgeT = el('text', { y: 36 }, badge);
  const frost = el('g', { class: 'frost' }, left);
  el('rect', { x: 0, y: 0, width: 600, height: H, rx: 16 }, frost);
  const frostChip = el('g', {}, frost);
  el('rect', { x: 180, y: 352, width: 240, height: 34, rx: 17 }, frostChip);
  el('text', { x: 300, y: 374 }, frostChip).textContent = '❄ Paused · sent to simulation';

  const right = el('g', { class: 'panel right', transform: `translate(${RX} 0)` }, svg);
  el('rect', { class: 'pbg', x: 0, y: 0, width: 600, height: H, rx: 16 }, right);
  el('text', { class: 'ptitle', x: 22, y: 34 }, right).textContent = 'Simulation';
  const rSub = el('text', { class: 'psub', x: 22, y: 56 }, right);
  const idle = el('text', { class: 'idle', x: 300, y: 210 }, right);
  idle.textContent = 'Waiting for a failure';
  const tally = el('text', { class: 'tally', x: 578, y: 34 }, right);

  // 16 variations of the failed scene: arm, rack and hanger moved, hanger height changed
  seed = 11;
  const cells = [];
  const grid = el('g', { class: 'grid' }, right);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const i = r * 4 + c;
    const bx = 450 + rnd() * 60, hy = 125 + rnd() * 50, hx = bx - 105 - rnd() * 40, rack = [Math.max(bx - 370, 70 + rnd() * 90)];
    const cfg = { bx, rack, slots: [hx - 40 - rnd() * 60], hx, hy };
    const x = 16 + c * 143, y = 70 + r * 80;
    const cg = el('g', { class: 'cell', transform: `translate(${x} ${y})` }, grid);
    const frame = el('rect', { class: 'cframe', x: 0, y: 0, width: 135, height: 72, rx: 8 }, cg);
    const clip = el('clipPath', { id: `lc${i}` }, cg);
    el('rect', { x: 0, y: 0, width: 135, height: 72, rx: 8 }, clip);
    const wrapClip = el('g', { 'clip-path': `url(#lc${i})` }, cg);
    const inner = el('g', { transform: 'translate(4 -5) scale(0.21)' }, wrapClip);
    const sc = makeScene(inner, cfg);
    const dots = [0, 1, 2, 3].map((k) => el('circle', { class: 'dot', cx: 10 + k * 10, cy: 66, r: 3 }, cg));
    // v1 succeeds on about a fifth of the runs (short carries swing less); the order is fixed by the seed
    const ok = [0, 1, 2, 3].map(() => rnd() < 0.2);
    cells.push({ cg, frame, sc, cfg, dots, ok, off: rnd() * 0.5, x, y });
  }

  // VLM and code
  const vlm = el('g', { class: 'vlm', transform: 'translate(92 190)' }, right);
  const ring = el('circle', { class: 'ring', r: 46 }, vlm);
  el('circle', { class: 'core', r: 34 }, vlm);
  el('path', { class: 'eye', d: 'M-20 0 Q0 -16 20 0 Q0 16 -20 0 Z' }, vlm);
  el('circle', { class: 'pupil', r: 5.5 }, vlm);
  el('text', { class: 'vname', y: 70 }, vlm).textContent = 'VLM';
  const vcap = el('text', { class: 'vcap', y: 90 }, vlm);
  const code = el('g', { class: 'code', transform: 'translate(176 70)' }, right);
  el('rect', { class: 'cbg', x: 0, y: 0, width: 408, height: 300, rx: 12 }, code);
  const cTitle = el('text', { class: 'ctitle', x: 16, y: 26 }, code);
  const lines = CODE.map(([k, txt]) => {
    const g = el('g', { class: `cl ${k === '-' ? 'del' : k === '+' ? 'add' : ''}` }, code);
    const bg = el('rect', { class: 'lbg', x: 6, y: -14, width: 396, height: 20, rx: 3 }, g);
    const sign = el('text', { class: 'sign', x: 14, y: 0 }, g);
    sign.textContent = k === ' ' ? '' : k;
    const tx = el('text', { class: 'ltxt', x: 26, y: 0 }, g);
    tx.textContent = txt;
    const strike = el('line', { class: 'strike', x1: 26, y1: -4, x2: 26, y2: -4 }, g);
    return { k, txt, g, bg, sign, tx, strike, len: txt.length };
  });

  // tokens that fly between panels, and the results streaming into the VLM
  const fly = el('g', { class: 'fly' }, svg);
  const snap = el('g', { class: 'snap' }, fly);
  el('rect', { x: -46, y: -28, width: 92, height: 56, rx: 8 }, snap);
  el('text', { x: 0, y: 5 }, snap).textContent = 'failed scene';
  const chip = el('g', { class: 'chip' }, fly);
  el('rect', { x: -52, y: -16, width: 104, height: 32, rx: 16 }, chip);
  el('text', { x: 0, y: 5 }, chip).textContent = 'hang  v2';
  const sparks = cells.map(() => el('circle', { class: 'spark', r: 4 }, fly));

  // three arms, the whole job, over both panels
  const all = el('g', { class: 'all' }, svg);
  el('rect', { class: 'abg', x: 0, y: 0, width: W, height: H, rx: 16 }, all);
  el('text', { class: 'ptitle', x: 22, y: 34 }, all).textContent = 'The whole job · 3 arms, 9 pipettes, hang v2';
  const allCount = el('text', { class: 'tally', x: W - 22, y: 34 }, all);
  el('rect', { class: 'gpick', x: 22, y: 46, width: 14, height: 12, rx: 3 }, all);
  el('text', { class: 'psub', x: 42, y: 57 }, all).textContent = 'pick';
  el('rect', { class: 'ghang', x: 84, y: 46, width: 14, height: 12, rx: 3 }, all);
  el('text', { class: 'psub', x: 104, y: 57 }, all).textContent = 'carry and hang';
  const arms = [0, 1, 2].map((i) => {
    const g = el('g', { transform: `translate(${20 + i * 405} 38) scale(0.66)` }, all);
    const sc = makeScene(g, LAB);
    el('text', { class: 'aname', x: 300, y: 340 }, g).textContent = `Arm ${i + 1}`;
    return { sc, off: i * 0.6 };
  });
  const gantt = el('g', { class: 'gantt', transform: 'translate(0 290)' }, all);
  const EP = 3.4; // seconds per pipette in the overview
  const SPAN = 11.6, gx = (s) => 90 + (s / SPAN) * (W - 130);
  const bars = arms.map((a, i) => {
    el('text', { class: 'glabel', x: 76, y: 14 + i * 32 }, gantt).textContent = `Arm ${i + 1}`;
    el('line', { class: 'gtrack', x1: gx(0), y1: 9 + i * 32, x2: gx(SPAN), y2: 9 + i * 32 }, gantt);
    return [0, 1, 2].map((k) => {
      const s0 = a.off + k * EP;
      return {
        pick: el('rect', { class: 'gpick', x: gx(s0), y: 0 + i * 32, height: 18, rx: 4 }, gantt),
        hang: el('rect', { class: 'ghang', x: gx(s0 + EP * 0.35), y: 0 + i * 32, height: 18, rx: 4 }, gantt),
        s0,
      };
    });
  });
  const gcur = el('line', { class: 'gcur', y1: -6, y2: 92 }, gantt);

  // ---------- render one moment ----------
  function render(t) {
    // left panel: v1 run, freeze, reset, v2 run
    let st, lv = 'v1';
    if (t < T.reset) st = sceneState(LAB, Math.min(t, T.failEnd), [0], [false], 'v1');
    else { lv = 'v2'; st = sceneState(LAB, clamp(t - T.succ, 0, D), [0], [true], 'v2'); }
    lab.set(st);
    labG.style.opacity = String(1 - 0.85 * Math.max(0, 1 - Math.abs(t - T.reset) / 0.3) * (t > T.back[0] ? 1 : 0));
    lTitle.textContent = 'In the lab';
    lSub.textContent = `skill: hang ${lv}`;
    const frozen = t >= T.failEnd && t < T.reset + 0.3;
    const fo = frozen ? Math.min(seg(t, T.failEnd, T.failEnd + 0.5), 1 - seg(t, T.reset, T.reset + 0.3)) : 0;
    frost.style.opacity = String(fo);
    labG.style.filter = fo > 0.05 ? `grayscale(${fo})` : '';
    const failShown = t >= 5.9 && t < T.reset, okShown = t >= T.succ + 5.9 && t < T.all[0] + 0.5;
    badge.style.opacity = failShown || okShown ? '1' : '0';
    badge.setAttribute('class', `badge ${okShown ? 'ok' : 'bad'}`);
    badgeT.textContent = okShown ? '✓ Hung' : '✕ Hang failed';
    const bw = okShown ? 92 : 132;
    badgeR.setAttribute('x', 578 - bw); badgeR.setAttribute('width', bw); badgeT.setAttribute('x', 578 - bw / 2);

    // snapshot to simulation
    const ps = seg(t, ...T.send);
    snap.style.opacity = ps > 0 && ps < 1 ? '1' : '0';
    if (ps > 0 && ps < 1) {
      const e = ease(ps), x = lerp(300, RX + 300, e), y = lerp(200, 200, e) - Math.sin(Math.PI * e) * 90;
      snap.setAttribute('transform', `translate(${x} ${y}) scale(${1 + 0.3 * Math.sin(Math.PI * e)})`);
    }

    // right panel
    const active = t >= T.send[1] - 0.2 && t < T.all[0] + 0.5;
    idle.style.opacity = active || t >= T.back[0] ? '0' : '1';
    const gridOn = t >= T.spawn[0] && t < T.code[0] + 0.6;
    grid.style.opacity = gridOn ? String((1 - 0.75 * seg(t, T.feed[0] - 0.2, T.feed[0] + 0.2)) * (1 - seg(t, T.code[0], T.code[0] + 0.6))) : '0';
    let runs = 0, wins = 0;
    const speed = 6.4; // episode seconds per second: simulation runs much faster than the lab
    cells.forEach((c, i) => {
      const pop = ease(seg(t, T.spawn[0] + i * 0.04, T.spawn[0] + i * 0.04 + 0.35));
      c.cg.setAttribute('transform', `translate(${c.x + 67.5 * (1 - pop)} ${c.y + 36 * (1 - pop)}) scale(${pop})`);
      const sTot = Math.max(0, t - T.runs[0] - c.off) * speed; // episode seconds run so far
      const k = Math.min(3, Math.floor(sTot / D)), s = Math.min(sTot - k * D, D);
      const done = Math.min(4, Math.floor(sTot / D));
      const c1 = { ...c.cfg, rack: c.cfg.rack, slots: c.cfg.slots };
      const r = t < T.runs[0] ? sceneState(c1, 0, [0], [c.ok[0]], 'v1') : (() => {
        const e = episode(c1, 0, c.ok[k], 'v1', done >= 4 ? D : s);
        return { pips: [e.pip], grip: e.grip };
      })();
      c.sc.set(r);
      c.dots.forEach((d, q) => d.setAttribute('class', `dot ${q < done ? (c.ok[q] ? 'ok' : 'bad') : ''}`));
      const last = done > 0 ? c.ok[done - 1] : null;
      const flash = done > 0 && done < 4 ? 1 - seg(sTot - done * D, 0, 3) : done === 4 ? 0.4 : 0;
      c.frame.setAttribute('class', `cframe ${last === null ? '' : last ? 'ok' : 'bad'}`);
      c.frame.style.strokeOpacity = String(0.35 + 0.65 * flash);
      runs += done; wins += c.ok.slice(0, done).filter(Boolean).length;
      // results stream into the VLM
      const pf = seg(t, T.feed[0] + i * 0.03, T.feed[0] + i * 0.03 + 0.6);
      const sp = sparks[i];
      sp.style.opacity = pf > 0 && pf < 1 ? '1' : '0';
      if (pf > 0 && pf < 1) {
        const e = ease(pf), x0 = RX + c.x + 67, y0 = c.y + 36, x1 = RX + 92, y1 = 190;
        sp.setAttribute('cx', lerp(x0, x1, e)); sp.setAttribute('cy', lerp(y0, y1, e) - Math.sin(Math.PI * e) * 30);
        sp.setAttribute('class', `spark ${c.ok.filter(Boolean).length > 1 ? 'ok' : 'bad'}`);
      }
    });
    const showTally = t >= T.runs[0] && t < T.back[1];
    tally.style.opacity = showTally ? '1' : '0';
    tally.textContent = `${runs} runs · ${wins} hung`;
    rSub.textContent = t < T.feed[0] ? (t >= T.spawn[0] ? '16 variations of the failed scene, sped up' : '') :
      t < T.back[1] ? 'the VLM reads every run and rewrites the skill' : t < T.all[0] ? 'skill: hang v2 sent to the lab' : '';

    // VLM
    const vOn = seg(t, T.feed[0] - 0.2, T.feed[0] + 0.3) * (1 - seg(t, T.all[0], T.all[0] + 0.4));
    vlm.style.opacity = String(vOn);
    const spinning = t >= T.feed[0] && t < T.code[1] - 0.6;
    const ang = spinning ? (t - T.feed[0]) * 220 : 0;
    ring.setAttribute('transform', `rotate(${ang.toFixed(1)})`);
    vlm.setAttribute('class', `vlm ${spinning ? 'busy' : ''}`);
    vcap.textContent = t < T.code[0] + 0.3 ? `reads ${runs} runs` : spinning ? 'rewriting hang()' : 'hang v2';

    // code card: v1, then deletions struck and additions typed
    const cOn = seg(t, T.code[0], T.code[0] + 0.5) * (1 - seg(t, T.all[0], T.all[0] + 0.4));
    code.style.opacity = String(cOn);
    const edits = lines.filter((l) => l.k !== ' ');
    const e0 = T.code[0] + 0.7, per = (T.code[1] - 0.9 - e0) / edits.length;
    let y = 58;
    lines.forEach((l) => {
      let h = 1, p = 1;
      if (l.k !== ' ') {
        const k = edits.indexOf(l);
        p = seg(t, e0 + k * per, e0 + (k + 0.85) * per);
        if (l.k === '+') h = ease(seg(p, 0, 0.25));
      }
      l.g.setAttribute('transform', `translate(0 ${y.toFixed(1)})`);
      l.g.style.opacity = l.k === '+' ? String(h) : l.k === '-' && p >= 1 ? '0.55' : '1';
      if (l.k === '+') l.tx.textContent = l.txt.slice(0, Math.round(l.len * seg(p, 0.2, 1)));
      if (l.k === '-') {
        if (!l.w) l.w = l.tx.getComputedTextLength();
        l.strike.setAttribute('x2', 26 + l.w * ease(seg(p, 0.1, 0.9)));
      }
      l.bg.style.opacity = l.k === ' ' ? '0' : String(l.k === '-' ? seg(p, 0, 0.2) : h);
      l.sign.style.opacity = l.bg.style.opacity;
      y += 22 * h;
    });
    cTitle.textContent = t >= T.code[1] - 0.6 ? 'hang  v1 → v2' : 'hang  v1';

    // the new skill flies back to the lab
    const pb = seg(t, ...T.back);
    chip.style.opacity = pb > 0 && pb < 1 ? '1' : '0';
    if (pb > 0 && pb < 1) {
      const e = ease(pb), x = lerp(RX + 380, 300, e), y = lerp(90, 160, e) - Math.sin(Math.PI * e) * 80;
      chip.setAttribute('transform', `translate(${x} ${y})`);
    }

    // three arms
    const pa = seg(t, T.all[0], T.all[0] + 0.6) * (1 - seg(t, T.end - 1, T.end));
    all.style.opacity = String(pa);
    all.style.display = pa > 0 ? '' : 'none';
    if (pa > 0) {
      const s = Math.max(0, t - T.all[0] - 0.4); // overview seconds
      let hung = 0;
      arms.forEach((a, i) => {
        const starts = [0, 1, 2].map((k) => a.off + k * EP);
        const state = sceneState(LAB, 0, [], [], 'v2');
        starts.forEach((s0, k) => {
          const u = (s - s0) * (D / EP);
          if (u < 0) return;
          const r = episode(LAB, k, true, 'v2', Math.min(u, D));
          state.pips[k] = r.pip;
          if (u < D) state.grip = r.grip;
          if (u >= 6.0) hung++;
        });
        a.sc.set(state);
        bars[i].forEach((b) => {
          const pickEnd = b.s0 + EP * 0.35, end = b.s0 + EP;
          b.pick.setAttribute('width', Math.max(0, gx(clamp(s, b.s0, pickEnd)) - gx(b.s0) - 1));
          b.hang.setAttribute('width', Math.max(0, gx(clamp(s, pickEnd, end)) - gx(pickEnd) - 1));
        });
      });
      gcur.setAttribute('x1', gx(Math.min(s, SPAN))); gcur.setAttribute('x2', gx(Math.min(s, SPAN)));
      allCount.textContent = `${hung} / 9 hung`;
    }
  }

  return { render, T, STEPS };
}

// ---------- page wiring: autoplay while on screen, step chips, play/pause ----------
export function startLearn() {
  const root = document.querySelector('#learn-stage');
  if (!root) return;
  const L2 = mountLearn(root);
  const chips = document.querySelector('#learn-steps');
  const btn = document.querySelector('#learn-play');
  const S = { t: reduced ? T.back[1] + D : 0, playing: !reduced, visible: false, last: 0 };
  const lt = new URLSearchParams(location.search).get('lt'); // ?lt=12.5 shows that moment, paused
  if (lt !== null) { S.t = clamp(Number(lt) || 0, 0, T.end); S.playing = false; }
  STEPS.forEach((st, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'lstep';
    b.innerHTML = `<span class="ln">${i + 1}</span>${st.name}`;
    b.addEventListener('click', () => { S.t = st.t; if (!S.playing) L2.render(S.t); paint(); });
    chips.appendChild(b);
  });
  const paint = () => {
    const k = STEPS.reduce((a, st, i) => (S.t >= st.t ? i : a), 0);
    chips.querySelectorAll('.lstep').forEach((b, i) => { b.classList.toggle('cur', i === k); b.classList.toggle('past', i < k); });
    btn.textContent = S.playing ? 'Pause' : 'Play';
    window.__ch2Progress = S.t / T.end;
  };
  btn.addEventListener('click', () => { S.playing = !S.playing; paint(); });
  document.querySelector('#learn-again').addEventListener('click', () => { S.t = 0; S.playing = true; paint(); });
  new IntersectionObserver((es) => es.forEach((x) => { S.visible = x.isIntersecting; }), { threshold: 0.25 }).observe(root);
  const frame = (now) => {
    const dt = Math.min(0.1, (now - (S.last || now)) / 1000);
    S.last = now;
    if (S.playing && S.visible) {
      S.t += dt;
      if (S.t >= T.end) S.t = 0;
    }
    L2.render(S.t);
    paint();
    requestAnimationFrame(frame);
  };
  L2.render(S.t); paint();
  requestAnimationFrame(frame);
}
