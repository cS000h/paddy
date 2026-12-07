const DRAG_PX = 8;
const SAMPLE_MS = 100;
const FRAME_MS = 1000 / 60;
const MIN_SPEED = 0.5;

export function dragAxis({ x, y }) {
  if (Math.hypot(x, y) <= DRAG_PX) return null;
  return Math.abs(x) > Math.abs(y) ? 'x' : 'y';
}

export function pickScroller(el, axis, readStyle = getComputedStyle) {
  const vertical = axis === 'y';
  for (let node = el; node; node = node.parentElement) {
    const overflows = vertical
      ? node.scrollHeight > node.clientHeight
      : node.scrollWidth > node.clientWidth;
    if (!overflows) continue;
    const style = readStyle(node);
    const overflow = vertical ? style.overflowY : style.overflowX;
    if (overflow === 'auto' || overflow === 'scroll') return node;
  }
  return null;
}

const EXCLUDED = '[data-fish-canvas], [data-fish-hold], [data-toss-hold]';

export function rotatedScroll(root, view) {
  let drag = null;
  let inertia = 0;

  function stopInertia() {
    cancelAnimationFrame(inertia);
    inertia = 0;
  }

  function glide(el, field, speed) {
    const frame = () => {
      inertia = 0;
      if (!view.size().rotated || !el.isConnected || Math.abs(speed) < MIN_SPEED) return;
      const before = el[field];
      el[field] -= speed;
      if (el[field] === before) return;
      speed *= 0.95;
      inertia = requestAnimationFrame(frame);
    };
    inertia = requestAnimationFrame(frame);
  }

  root.addEventListener('pointerdown', event => {
    if (!view.size().rotated || event.pointerType !== 'touch') return;
    stopInertia();
    const target = event.target;
    if (drag || event.defaultPrevented || !target.closest || target.closest(EXCLUDED)) return;
    drag = {
      id: event.pointerId,
      target,
      x: event.clientX,
      y: event.clientY,
      axis: null,
      el: null,
      field: null,
      samples: [{ t: event.timeStamp, x: 0, y: 0 }],
    };
  });

  window.addEventListener('pointermove', event => {
    if (!view.size().rotated || drag?.id !== event.pointerId) return;
    const local = view.toLocalDelta(event.clientX - drag.x, event.clientY - drag.y);
    const t = event.timeStamp;
    const samples = drag.samples;
    const last = samples.at(-1);
    samples.push({ t, x: last.x + local.x, y: last.y + local.y });
    drag.x = event.clientX;
    drag.y = event.clientY;
    // 留一个窗口外的点，首个有效移动也能算出速度。
    while (samples.length > 2 && samples[1].t <= t - SAMPLE_MS) samples.shift();

    if (!drag.axis) {
      const total = samples.at(-1);
      const axis = dragAxis(total);
      if (!axis) return;
      const el = pickScroller(drag.target, axis);
      if (!el) {
        drag = null;
        return;
      }
      drag.axis = axis;
      drag.el = el;
      drag.field = axis === 'y' ? 'scrollTop' : 'scrollLeft';
      el[drag.field] -= total[axis];
      return;
    }
    drag.el[drag.field] -= local[drag.axis];
  });

  function finish(event) {
    if (!view.size().rotated || drag?.id !== event.pointerId) return;
    const { el, field, axis, samples } = drag;
    drag = null;
    if (!el) return;

    // 抬手会紧跟一个 click，拦这一次就够，后续点按照常。
    const swallow = click => {
      if (!view.size().rotated) return;
      click.preventDefault();
      click.stopPropagation();
    };
    root.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => root.removeEventListener('click', swallow, true), 0);

    const last = samples.at(-1);
    const cutoff = event.timeStamp - SAMPLE_MS;
    if (last.t <= cutoff) return;
    const first = samples.find(sample => sample.t >= cutoff) ?? last;
    const previous = samples[samples.indexOf(first) - 1];
    // 松手前停顿计进平均速度，跨过窗口的那段只取窗口内的位移。
    const start = previous
      ? first[axis] - ((first[axis] - previous[axis]) * (first.t - cutoff)) / (first.t - previous.t)
      : first[axis];
    const elapsed = event.timeStamp - Math.max(samples[0].t, cutoff);
    if (elapsed > 0) glide(el, field, ((last[axis] - start) / elapsed) * FRAME_MS);
  }

  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
  view.onChange(({ rotated }) => {
    if (rotated) return;
    drag = null;
    stopInertia();
  });
}
