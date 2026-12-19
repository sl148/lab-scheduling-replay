// Chapter 2, planning + execution: a hang fails, the scene freezes and is sent to simulation, the same skill runs on
// many varied scenes, Gemini reads the runs and rewrites the skill, the retry succeeds; then both arms run a whole job.
// The clips are MuJoCo simulation runs (js/learn-clips.js); the rewrite between them is drawn, an illustration.
// Everything follows one clock (t, seconds), so any moment can be shown by setting t (?lt=12.5 shows it, paused).

import C from './learn-clips.js';

const NS = 'http://www.w3.org/2000/svg';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const lerp = (a, b, p) => a + (b - a) * p;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const div = (cls, parent, text) => {
  const e = document.createElement('div');
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
};
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
};

// ---------- timeline (seconds), from the clips' lengths ----------
const T = (() => {
  const fail = [0, C.fail.dur], freeze = [fail[1], fail[1] + 1.0];
  const grid = [freeze[1], freeze[1] + C.grid.dur + 0.5];
  const feed = [grid[1], grid[1] + 0.6], code = [feed[1] - 0.2, feed[1] + 3.4];
  const back = [code[1], code[1] + 0.8], ok = [back[1], back[1] + C.ok.dur + 0.7];
  const whole = [ok[1], ok[1] + C.whole.dur + 0.4], msg = [whole[1], whole[1] + 0.6];
  return { fail, freeze, grid, feed, code, back, ok, whole, msg, end: msg[1] + 1.2 };   // it stops on the closing line
})();
// The clip each part of the clock plays, with its start. One at a time.
const PLAYS = [['fail', T.fail[0]], ['grid', T.grid[0]], ['ok', T.ok[0]], ['whole', T.whole[0]]];

// The rewrite (drawn: the kind of change, not a recorded one).
const CODE = [
  [' ', 'def hang(arm, pipette, stand):'],
  [' ', '    peg = stand.free_peg()'],
  ['-', '    grasp = pipette.point("bulb")'],
  ['+', '    grasp = pipette.point("shaft", below="collar")'],
  [' ', '    arm.pick(pipette, at=grasp)'],
  ['-', '    arm.move_above(peg)'],
  ['+', '    arm.move_above(peg, keep="vertical", speed=0.5)'],
  ['+', '    arm.check(pipette.tilt < 3)'],
  [' ', '    arm.lower(until="collar_contact")'],
  [' ', '    arm.release()'],
];
const KINDS = [['pick', 'pick'], ['hang', 'hang'], ['place', 'place, insert']];

function clip(c, parent) {
  const v = document.createElement('video');
  v.className = 'lvid';
  v.muted = true;
  v.defaultMuted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.disablePictureInPicture = true;
  for (const a of ['muted', 'playsinline']) v.setAttribute(a, '');
  v.setAttribute('aria-hidden', 'true');
  v.poster = c.poster;
  v.src = c.src;
  parent.appendChild(v);
  return v;
}

// A frame's label: the step's number, its name and a note.
function caption(parent, name) {
  const c = div('lcap', parent), k = document.createElement('i'), b = document.createElement('b'), s = document.createElement('span');
  b.textContent = name;
  c.append(k, b, s);
  return (n, name2, note, cur) => {
    k.textContent = n ? String(n) : '';
    k.hidden = !n;
    b.textContent = name2;
    s.textContent = note ? ` · ${note}` : '';
    c.classList.toggle('cur', !!cur);
    c.hidden = !n && !name2;
  };
}

// An arrow between the frames with a short label: right is lab to simulation, left the way back. Horizontal beside
// the frames; vertical when they stack on a phone.
function arrow(parent, label, dir) {
  const a = div(`larrow ${dir}`, parent);
  const r = dir === 'right';
  const h = el('svg', { viewBox: '0 0 96 28', class: 'ashape h', 'aria-hidden': 'true' }, a);
  el('line', { x1: r ? 6 : 90, y1: 14, x2: r ? 80 : 16, y2: 14, class: 'ashaft' }, h);
  el('path', { d: r ? 'M92 14 l-13 -7.5 v15 z' : 'M4 14 l13 -7.5 v15 z', class: 'ahead' }, h);
  const v = el('svg', { viewBox: '0 0 24 48', class: 'ashape v', 'aria-hidden': 'true' }, a);
  el('line', { x1: 12, y1: r ? 4 : 44, x2: 12, y2: r ? 32 : 16, class: 'ashaft' }, v);
  el('path', { d: r ? 'M12 46 l-7 -13 h14 z' : 'M12 2 l-7 13 h14 z', class: 'ahead' }, v);
  div('alabel', a, label);
  return a;
}

// Show second `want` of a clip: playing while the clock moves through it (the clock then follows the clip, see
// follow), else held on that frame. A clip at its end is held there, never restarted.
function drive(v, want, active, moving, dur) {
  if (v.readyState < 1) return;
  const end = Math.max(0, Math.min(v.duration, dur) - 0.05), tgt = clamp(want, 0, end);
  if (active && moving && !v.noPlay && tgt < end) {
    if (v.paused) {
      if (Math.abs(v.currentTime - tgt) > 0.15) v.currentTime = tgt;
      const p = v.play();
      if (p) p.catch(() => { v.noPlay = true; });
    } else if (Math.abs(v.currentTime - tgt) > 1.0) v.currentTime = tgt;   // a jump, such as Replay
  } else {
    if (!v.paused) v.pause();
    if (!v.seeking && Math.abs(v.currentTime - tgt) > (moving ? 0.12 : 0.04)) v.currentTime = tgt;
  }
}

export function mountLearn(root) {
  root.classList.add('lstage');

  // ---------- left: the lab, one frame (its label and outcome inside) ----------
  const lMedia = div('lmedia', root);
  const vids = {};
  for (const k of ['fail', 'ok', 'whole']) vids[k] = clip(C[k], lMedia);
  const frost = div('lfrost', lMedia);
  div('', frost, '❄ Paused');
  const lCap = caption(lMedia, 'Hang fails');
  const badge = div('lbadge', lMedia);

  // ---------- between them: the two hand-offs ----------
  const arrows = div('larrows', root);
  const toSim = arrow(arrows, 'failed scene', 'right'), toLab = arrow(arrows, 'new skill', 'left');

  // ---------- right: simulation, one frame ----------
  const rMedia = div('lmedia sim', root);
  vids.grid = clip(C.grid, rMedia);
  const tiles = div('ltiles', rMedia);
  const tileEls = C.grid.tiles.map(() => {
    const d = div('ltile', tiles);
    div('lmark', d);
    return d;
  });
  const sparks = C.grid.tiles.map(() => div('lspark', rMedia));

  // VLM and the code change (drawn)
  const cv = el('svg', { viewBox: '0 0 640 360', class: 'ldraw lcode', 'aria-hidden': 'true' }, rMedia);
  const grad = el('linearGradient', { id: 'gemini-grad', x1: 0, y1: 0, x2: 1, y2: 1 }, el('defs', {}, cv));
  [['0', '#4285f4'], ['0.55', '#9b72cb'], ['1', '#d96570']].forEach(([o, c]) => el('stop', { offset: o, 'stop-color': c }, grad));
  const vlm = el('g', { class: 'vlm', transform: 'translate(92 192)' }, cv);
  const ring = el('circle', { class: 'ring', r: 46 }, vlm);
  const star = el('path', { class: 'gemini', fill: 'url(#gemini-grad)',   // the Gemini sparkle: four points, curved sides
    d: 'M0 -33 C2.6 -12 12 -2.6 33 0 C12 2.6 2.6 12 0 33 C-2.6 12 -12 2.6 -33 0 C-12 -2.6 -2.6 -12 0 -33 Z' }, vlm);
  el('text', { class: 'vname', y: 72 }, vlm).textContent = 'Gemini';
  const code = el('g', { class: 'code', transform: 'translate(176 50)' }, cv);
  el('rect', { class: 'cbg', x: 0, y: 0, width: 450, height: 294, rx: 12 }, code);
  const cTitle = el('text', { class: 'ctitle', x: 16, y: 26 }, code);
  const lines = CODE.map(([k, txt]) => {
    const g = el('g', { class: `cl ${k === '-' ? 'del' : k === '+' ? 'add' : ''}` }, code);
    const bg = el('rect', { class: 'lbg', x: 6, y: -14, width: 438, height: 20, rx: 3 }, g);
    const sign = el('text', { class: 'sign', x: 14, y: 0 }, g);
    sign.textContent = k === ' ' ? '' : k;
    const tx = el('text', { class: 'ltxt', x: 26, y: 0 }, g);
    tx.textContent = txt;
    const strike = el('line', { class: 'strike', x1: 26, y1: -4, x2: 26, y2: -4 }, g);
    return { k, txt, g, bg, sign, tx, strike, len: txt.length };
  });

  // the whole job's steps, as run (a Gantt chart drawn as the film reaches them)
  const J = C.whole, gv = el('svg', { viewBox: '0 0 640 360', class: 'ldraw lgantt', 'aria-hidden': 'true' }, rMedia);
  const gx = (s) => 92 + (s / J.span) * (612 - 92);
  const rowY = [80, 156];
  rowY.forEach((y, i) => {
    el('text', { class: 'glabel', x: 78, y: y + 20 }, gv).textContent = `Arm ${i + 1}`;
    el('rect', { class: 'gtrack', x: gx(0), y, width: gx(J.span) - gx(0), height: 30, rx: 6 }, gv);
  });
  const bars = J.steps.map((st) => ({
    st, r: el('rect', { class: `gbar ${st.kind}${st.ok ? '' : ' bad'}`, x: gx(st.t0), y: rowY[st.arm] + 2, height: 26, rx: 4, width: 0 }, gv),
  }));
  const tick = J.span > 120 ? 30 : J.span > 50 ? 20 : 10;
  for (let s = 0; s <= J.span + 0.01; s += tick) {
    el('line', { class: 'gtick', x1: gx(s), x2: gx(s), y1: 200, y2: 206 }, gv);
    el('text', { class: 'gtext', x: gx(s), y: 222 }, gv).textContent = `${s} s`;
  }
  const lg = el('g', { transform: 'translate(92 290)' }, gv);
  [...KINDS, ['bad', 'failed step']].forEach(([k, name], i) => {
    const g = el('g', { transform: `translate(${i * 138} 0)` }, lg);
    el('rect', { class: `gbar ${k === 'bad' ? 'place bad' : k}`, x: 0, y: -11, width: 16, height: 14, rx: 3 }, g);
    el('text', { class: 'gtext start', x: 22, y: 1 }, g).textContent = name;
  });
  const gcur = el('line', { class: 'gcur', y1: 68, y2: 200 }, gv);

  const rCap = caption(rMedia, '');

  // the closing line, over both frames
  const fin = div('lfinal', root), finT = div('', fin);
  const em = document.createElement('em');
  em.textContent = 'Agentic robotics';
  finT.append(em, ' meets simulation and code generation');

  // ---------- one moment ----------
  function render(t, moving) {
    fin.style.opacity = String(seg(t, ...T.msg));
    for (const [k, a] of PLAYS) drive(vids[k], t - a, t >= a && t < a + C[k].dur, moving, C[k].dur);
    const shown = t < T.ok[0] ? 'fail' : t < T.whole[0] ? 'ok' : 'whole';
    for (const k of ['fail', 'ok', 'whole']) vids[k].classList.toggle('on', k === shown);

    // left frame: the failed hang, frozen while simulation works, the retry, the whole job
    if (shown === 'fail') lCap(1, 'Hang fails', '', t < T.freeze[0]);
    else if (shown === 'ok') lCap(4, 'Hang succeeds', '', true);
    else lCap(5, 'Whole job', '', true);
    const failShown = t >= C.fail.event && t < T.ok[0], okShown = t >= T.ok[0] + C.ok.event && t < T.whole[0];
    badge.className = `lbadge ${okShown ? 'ok' : 'bad'}${failShown || okShown ? ' on' : ''}`;
    badge.textContent = okShown ? '✓' : '✕';
    const fo = t >= T.freeze[0] && t < T.back[1] ? Math.min(seg(t, T.freeze[0], T.freeze[0] + 0.5), 1 - seg(t, T.back[1] - 0.3, T.back[1])) : 0;
    frost.style.opacity = String(fo);
    vids.fail.style.filter = fo > 0.02 ? `grayscale(${fo.toFixed(2)}) brightness(${(1 - 0.25 * fo).toFixed(2)})` : '';
    // the hand-offs: lit while they happen, kept coloured once done
    toSim.className = `larrow right${t >= T.freeze[0] && t < T.grid[0] + 0.8 ? ' on' : t >= T.grid[0] + 0.8 ? ' done' : ''}`;
    toLab.className = `larrow left${t >= T.back[0] && t < T.ok[0] + 0.8 ? ' on' : t >= T.ok[0] + 0.8 ? ' done' : ''}`;

    // right frame: the varied scenes, the rewrite, the whole job's steps
    const gOn = t >= T.grid[0] - 0.1 && t < T.code[0] + 0.6;
    const go = gOn ? (1 - 0.7 * seg(t, T.feed[0] - 0.2, T.feed[0] + 0.3)) * (1 - seg(t, T.code[0], T.code[0] + 0.6)) : 0;
    vids.grid.style.opacity = String(go);
    tiles.style.opacity = String(go);
    const gt = t - T.grid[0];
    C.grid.tiles.forEach((tl, i) => {
      const done = gt >= tl.at;
      tileEls[i].className = `ltile${done ? (tl.ok ? ' ok' : ' bad') : ''}`;
      tileEls[i].firstChild.textContent = done ? (tl.ok ? '✓' : '✕') : '';
      const pf = seg(t, T.feed[0] + i * 0.05, T.feed[0] + i * 0.05 + 0.6), sp = sparks[i];
      sp.style.opacity = pf > 0 && pf < 1 ? '1' : '0';
      if (pf > 0 && pf < 1) {
        const e = ease(pf), x0 = (i % 3) * 33.33 + 16.67, y0 = Math.floor(i / 3) * 33.33 + 16.67;
        sp.style.left = `${lerp(x0, 14.4, e)}%`;
        sp.style.top = `${lerp(y0, 53.3, e) - Math.sin(Math.PI * e) * 8}%`;
        sp.className = `lspark ${tl.ok ? 'ok' : 'bad'}`;
      }
    });
    if (t >= T.whole[0]) rCap(5, 'Steps per arm', '', true);
    else if (t < T.freeze[0]) rCap(0, '', '', false);
    else if (t < T.feed[0]) rCap(2, 'Variations', '', true);
    else if (t < T.back[0]) rCap(3, 'Skill rewrite', '', true);
    else rCap(3, 'Skill rewrite', '', false);

    // VLM and code
    const vOn = seg(t, T.feed[0] - 0.2, T.feed[0] + 0.3) * (1 - seg(t, T.whole[0], T.whole[0] + 0.4));
    cv.style.opacity = String(vOn);
    const cOn = seg(t, T.code[0], T.code[0] + 0.5);
    code.style.opacity = String(cOn);
    const spinning = t >= T.feed[0] && t < T.code[1] - 0.6;
    ring.setAttribute('transform', `rotate(${spinning ? ((t - T.feed[0]) * 220).toFixed(1) : 0})`);
    star.setAttribute('transform', `scale(${spinning ? (1 + 0.06 * Math.sin((t - T.feed[0]) * 6)).toFixed(3) : 1})`);
    vlm.setAttribute('class', `vlm ${spinning ? 'busy' : ''}`);
    const edits = lines.filter((l) => l.k !== ' ');
    const e0 = T.code[0] + 0.7, per = (T.code[1] - 0.9 - e0) / edits.length;
    let y = 56;
    lines.forEach((l) => {
      let hh = 1, p = 1;
      if (l.k !== ' ') {
        const k = edits.indexOf(l);
        p = seg(t, e0 + k * per, e0 + (k + 0.85) * per);
        if (l.k === '+') hh = ease(seg(p, 0, 0.25));
      }
      l.g.setAttribute('transform', `translate(0 ${y.toFixed(1)})`);
      l.g.style.opacity = l.k === '+' ? String(hh) : l.k === '-' && p >= 1 ? '0.55' : '1';
      if (l.k === '+') l.tx.textContent = l.txt.slice(0, Math.round(l.len * seg(p, 0.2, 1)));
      if (l.k === '-') {
        if (!l.w) l.w = l.tx.getComputedTextLength();
        l.strike.setAttribute('x2', 26 + l.w * ease(seg(p, 0.1, 0.9)));
      }
      l.bg.style.opacity = l.k === ' ' ? '0' : String(l.k === '-' ? seg(p, 0, 0.2) : hh);
      l.sign.style.opacity = l.bg.style.opacity;
      y += 22 * hh;
    });
    cTitle.textContent = t >= T.code[1] - 0.6 ? 'hang  v1 → v2' : 'hang  v1';

    // the whole job's steps
    const sNow = clamp((t - T.whole[0]) * J.speed, 0, J.span);
    gv.style.opacity = String(seg(t, T.whole[0], T.whole[0] + 0.5));
    bars.forEach(({ st, r }) => {
      r.setAttribute('width', Math.max(0, gx(clamp(sNow, st.t0, st.t1)) - gx(st.t0)).toFixed(1));
    });
    gcur.setAttribute('x1', gx(sNow)); gcur.setAttribute('x2', gx(sNow));
  }

  // The clock waits while the clip it needs is still loading (at most a few seconds, see startLearn).
  function waiting(t) {
    const p = PLAYS.find(([k, a]) => t >= a && t < a + C[k].dur);
    return !!p && vids[p[0]].readyState < 3 && !vids[p[0]].noPlay;
  }
  // While a clip plays, the clock is the clip's own: the labels, marks and chart never run ahead of a slow video.
  // A clip that plays but stops advancing for 2.5 s lets the clock go on without it (it is then shown by seeking).
  function follow(t, now) {
    const p = PLAYS.find(([k, a]) => t >= a && t < a + C[k].dur);
    if (!p) return null;
    const v = vids[p[0]];
    if (v.noPlay || v.paused || v.seeking || v.readyState < 2) return null;
    if (v.currentTime !== v.lastT) { v.lastT = v.currentTime; v.lastAt = now; }
    else if (now - (v.lastAt ?? now) > 2500) { v.noPlay = true; return null; }
    return p[1] + v.currentTime;
  }
  const pauseAll = () => Object.values(vids).forEach((v) => v.pause());
  const rewind = () => Object.values(vids).forEach((v) => { v.pause(); v.lastAt = undefined; if (v.readyState >= 1) v.currentTime = 0; });

  return { render, waiting, follow, pauseAll, rewind, T };
}

// ---------- page wiring: autoplay while on screen, play/pause, replay ----------
export function startLearn() {
  const root = document.querySelector('#learn-stage');
  if (!root) return;
  const L2 = mountLearn(root);
  const btn = document.querySelector('#learn-play');
  const REST = reduced ? T.ok[0] + C.ok.event + 0.4 : 0;   // the moment shown before it plays
  const S = { t: REST, playing: false, started: false, visible: false, last: 0, held: 0 };
  const lt = new URLSearchParams(location.search).get('lt'); // ?lt=12.5 shows that moment, paused
  if (lt !== null) { S.t = clamp(Number(lt) || 0, 0, T.end); S.playing = false; }
  const paint = () => {
    btn.textContent = S.playing ? 'Pause' : 'Play';
    window.__ch2Progress = S.t / T.end;
    window.__ch2Duration = T.end;
  };
  btn.addEventListener('click', () => {
    if (S.t >= T.end) { restart(); return; }
    S.playing = !S.playing;
    if (S.playing && !S.started) { S.started = true; window.__wrapReset?.(); }
    paint();
  });
  // The page's story (js/replay.js) starts it, rolls it back, or shows it finished; it never starts on sight.
  const restart = () => { L2.rewind(); S.t = 0; S.held = 0; S.playing = true; S.started = true; window.__wrapReset?.(); L2.render(S.t, false); paint(); };
  const reset = () => { L2.rewind(); S.t = REST; S.held = 0; S.playing = false; S.started = false; L2.render(S.t, false); paint(); };
  const finish = () => { S.t = T.end; S.held = 0; S.playing = false; S.started = true; L2.render(S.t, false); paint(); };
  Object.assign(window, { __ch2Restart: restart, __ch2Reset: reset, __ch2Finish: finish, __ch2Idle: () => !S.started });
  document.querySelector('#learn-again').addEventListener('click', restart);
  new IntersectionObserver((es) => es.forEach((x) => { S.visible = x.isIntersecting; }), { threshold: 0.25 }).observe(root);
  document.addEventListener('visibilitychange', () => { if (document.hidden) L2.pauseAll(); });
  const frame = (now) => {
    const dt = Math.min(0.1, (now - (S.last || now)) / 1000);
    S.last = now;
    const moving = S.playing && S.visible && !document.hidden;
    if (moving) {
      const f = L2.follow(S.t, now), wait = f === null && L2.waiting(S.t);
      if (f !== null) { S.t = f; S.held = 0; }
      else if (wait && S.held < 3) S.held += dt;
      else {
        if (!wait) S.held = 0;
        S.t += dt;
      }
      if (S.t >= T.end) { S.t = T.end; S.playing = false; window.__ch2End?.(); }   // stop, the takeaways follow
    }
    if (S.visible || S.wasVisible) L2.render(S.t, moving);   // off screen: one last frame (it pauses the clips), then none
    S.wasVisible = S.visible;
    paint();
    requestAnimationFrame(frame);
  };
  L2.render(S.t, false); paint();
  requestAnimationFrame(frame);
}
