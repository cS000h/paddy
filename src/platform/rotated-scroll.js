// 竖持手机时画面转了 90 度，浏览器仍按物理屏幕方向处理触摸平移，容易划不动面板。
// 旋转态把指尖位移换回画面坐标后再滚动。钓鱼和掷圈靠按住、松手操作，由各自控件接收。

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
    const vertical = field === 'scrollTop';
    let position = el[field];
    let previous;
    const frame = now => {
      inertia = 0;
      if (!view.size().rotated || !el.isConnected || Math.abs(speed) < MIN_SPEED) return;
      if (previous !== undefined) {
        const dt = now - previous;
        const scale = dt / FRAME_MS;
        const limit = vertical
          ? el.scrollHeight - el.clientHeight
          : el.scrollWidth - el.clientWidth;
        // 保留不足一像素的位移，避免高刷屏上浏览器取整后提前停住。
        const next = position - speed * scale;
        position = Math.max(0, Math.min(limit, next));
        el[field] = position;
        if (position === 0 || position === limit) return;
        speed *= 0.95 ** scale;
      }
      previous = now;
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

    // 松手后的点击可能延迟派发，拦到点击到达或下一次按下为止。
    const swallow = click => {
      if (!view.size().rotated) return;
      click.preventDefault();
      click.stopPropagation();
    };
    root.addEventListener('click', swallow, { capture: true, once: true });
    root.addEventListener('pointerdown', () => root.removeEventListener('click', swallow, true), {
      capture: true,
      once: true,
    });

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
