const GAP = 6;

const rect = (left, top, width, height) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

function localRect(node, viewport) {
  if (node.hidden || !node.getClientRects().length) return null;
  const { left, top, right, bottom } = node.getBoundingClientRect();
  const a = viewport.toLocal(left, top);
  const b = viewport.toLocal(right, bottom);
  return {
    left: Math.min(a.x, b.x),
    top: Math.min(a.y, b.y),
    right: Math.max(a.x, b.x),
    bottom: Math.max(a.y, b.y),
  };
}

function place(card, viewport, anchor, controls) {
  const { width, height } = viewport.size();
  const { tile, player, size } = anchor;
  const ground = rect(tile.x - size / 2, tile.y - size / 2, size, size);
  const body = rect(player.x - size * 0.7, player.y - size * 2, size * 1.4, size * 2.2);
  const obstacles = [
    ground,
    body,
    ...controls.map(node => localRect(node, viewport)).filter(Boolean),
  ];
  const w = card.offsetWidth;
  const h = card.offsetHeight;
  const clamp = (value, max) => Math.max(GAP, Math.min(max - GAP, value));
  const xs = [tile.x - w / 2, ...obstacles.flatMap(r => [r.left - w - GAP, r.right + GAP])];
  const ys = [tile.y - h / 2, ...obstacles.flatMap(r => [r.top - h - GAP, r.bottom + GAP])];
  let best;
  let distance = Infinity;
  for (const x of xs) {
    for (const y of ys) {
      const a = rect(clamp(x, width - w), clamp(y, height - h), w, h);
      if (a.right > width - GAP || a.bottom > height - GAP) continue;
      if (
        obstacles.some(
          b => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top,
        )
      )
        continue;
      const dx = Math.max(a.left - ground.right, ground.left - a.right, 0);
      const dy = Math.max(a.top - ground.bottom, ground.top - a.bottom, 0);
      const d = dx ** 2 + dy ** 2;
      if (d < distance) {
        distance = d;
        best = a;
      }
    }
  }
  if (!best) return false;
  card.style.left = best.left + 'px';
  card.style.top = best.top + 'px';
  return true;
}

export function bindFieldPeek(el, viewport, fieldScreen, report) {
  const card = el.fieldPeek;
  const controls = [el.toolbar, el.stick, el.do, el.hint];
  let target;
  let pending = 0;

  function tick() {
    pending = 0;
    if (!target) return;
    try {
      const anchor = fieldScreen(target);
      card.hidden = !anchor;
      if (anchor) {
        let fit = place(card, viewport, anchor, controls);
        if (!fit) {
          card.classList.add('field-short');
          fit = place(card, viewport, anchor, controls);
          if (!fit && card.dataset.expanded === 'true') {
            card.dataset.expanded = 'false';
            card.querySelector('.field-expand').textContent = '展开';
            fit = place(card, viewport, anchor, controls);
          }
        }
        card.style.visibility = fit ? '' : 'hidden';
      }
    } catch (error) {
      report(error, '看地卡位置');
    }
    pending = requestAnimationFrame(tick);
  }

  return {
    show(next) {
      const changed =
        !next || !target || next.map !== target.map || next.x !== target.x || next.y !== target.y;
      target = next;
      if (changed) {
        card.classList.remove('field-short');
        delete card.dataset.expanded;
      }
      if (!target) {
        cancelAnimationFrame(pending);
        pending = 0;
        card.hidden = true;
      } else if (!pending) tick();
    },
    expand() {
      const expanded = card.dataset.expanded === 'true';
      card.dataset.expanded = String(!expanded);
      card.querySelector('.field-expand').textContent = expanded ? '展开' : '收拢';
    },
    destroy: () => cancelAnimationFrame(pending),
  };
}
