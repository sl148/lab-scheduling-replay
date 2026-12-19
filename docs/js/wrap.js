// Takeaways: the intro's lab-automation loop once more, with what the two chapters showed under Planning and
// Execution. It plays only when the page's story arrives (window.__wrapRestart, after chapter 2 ends) and shows a faint
// loop until then; it reports its progress to the master timeline (window.__wrapProgress, __wrapDuration).

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
// [seconds, part]: the boxes and arrows in loop order, the loop back, the two chapters' focus, the two takeaways
const STEPS = [[0.2, 'b0'], [0.5, 'a0'], [0.7, 'b1'], [1.0, 'a1'], [1.2, 'b2'], [1.5, 'a2'], [1.7, 'b3'], [2.1, 'loop'],
  [2.8, 'focus'], [3.5, 't1'], [4.3, 't2']];
const END = 5.6;
const at = Object.fromEntries(STEPS.map(([t, k]) => [k, t]));

export function startWrap() {
  const svg = document.querySelector('#wrap-loop');
  if (!svg) return;
  const boxes = [...svg.querySelectorAll('.box')], arrows = [...svg.querySelectorAll('.arrow[data-k]:not(.loop)')];
  const loop = svg.querySelector('.arrow.loop'), mid = svg.querySelector('.arrow[data-k="1"]'), takes = [...svg.querySelectorAll('.take')];
  const S = { t: reduced ? END : 0, playing: false, visible: false, started: reduced, last: 0 };
  const rest = reduced ? END : 0;
  const apply = (t) => {
    const on = (k) => t >= at[k];
    boxes.forEach((b, i) => b.classList.toggle('on', on(`b${i}`)));
    arrows.forEach((a, i) => a.classList.toggle('on', on(`a${i}`)));
    loop.classList.toggle('on', on('loop'));
    svg.classList.toggle('looped', on('loop'));
    const f = on('focus');
    svg.classList.toggle('focus', f);
    svg.classList.toggle('f2', f);
    boxes[1].classList.toggle('lit', f);
    boxes[2].classList.toggle('lit', f);
    mid.classList.toggle('lit', f);
    mid.setAttribute('marker-end', f ? 'url(#wh-lit)' : 'url(#wh)');
    takes.forEach((g, i) => g.classList.toggle('on', on(`t${i + 1}`)));
    svg.classList.toggle('idle', !S.started);
    window.__wrapProgress = S.started ? t / END : 0;
  };
  window.__wrapDuration = END;
  window.__wrapRestart = () => { S.t = rest; S.started = true; S.playing = !reduced; apply(S.t); };
  window.__wrapReset = () => { S.t = rest; S.started = reduced; S.playing = false; apply(S.t); };
  window.__wrapIdle = () => !S.started;
  new IntersectionObserver((es) => es.forEach((x) => { S.visible = x.isIntersecting; }), { threshold: 0.35 }).observe(svg);
  const frame = (now) => {
    const dt = Math.min(0.1, (now - (S.last || now)) / 1000);
    S.last = now;
    if (S.playing && S.visible && !document.hidden) {
      S.t = Math.min(END, S.t + dt);
      if (S.t >= END) S.playing = false;
    }
    if (S.visible) apply(S.t);   // off screen it holds still
    requestAnimationFrame(frame);
  };
  apply(S.t);
  requestAnimationFrame(frame);
}
