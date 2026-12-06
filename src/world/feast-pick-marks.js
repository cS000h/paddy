const seal = (scene, kind, x, y, depth) =>
  scene.add.image(x, y, 'feast-seal:' + kind).setDepth(depth);

export function feastDishCenter(image) {
  return {
    x: image.x + (12 - image.width * image.originX) * image.scaleX,
    y: image.y + ((image.height === 20 ? 8 : 7) - image.height * image.originY) * image.scaleY,
  };
}

export function feastPickMarks(scene) {
  const nodes = [];
  const lifted = new Map();
  const silent = new Set();
  let arc;
  const add = node => (nodes.push(node), node);
  function clear() {
    arc?.remove();
    arc = null;
    for (const [image, y] of lifted) if (image.active) image.setY(y);
    lifted.clear();
    nodes.splice(0).forEach(node => {
      scene.tweens.killTweensOf(node);
      node.destroy();
    });
  }
  function plate(id, image, kind, given) {
    const { x, y, depth } = image;
    const { x: cx, y: cy } = feastDishCenter(image);
    if (kind || given) {
      lifted.set(image, y);
      image.setY(y - 2);
      add(scene.add.image(cx, cy + 1, 'feast-lift-shadow').setDepth(depth - 0.01));
      if (kind) add(seal(scene, kind, cx - 9, cy - 7, depth + 3)).setName('feast-seal:' + id);
      if (given) add(seal(scene, 'give', cx + (kind ? -1 : -9), cy - 7, depth + 3));
    }
    const key = image.height === 20 ? 'pot' : 'plate';
    const rim = scene.add
      .image(cx, feastDishCenter(image).y, 'feast-rim:' + key)
      .setOrigin(key === 'pot' ? 12 / 25 : 12 / 24, key === 'pot' ? 8 / 20 : 7 / 15)
      .setScale(image.scaleX, image.scaleY)
      .setDepth(depth + 1)
      .setName('feast-rim:' + id);
    add(rim);
  }
  function bowl(id, image, given, source) {
    const { x, y, depth } = image;
    const mark = scene.add
      .image(x, y, 'feast-bowl:' + (given ? 'given' : 'offer'))
      .setOrigin(image.originX, image.originY)
      .setDepth(depth + 2)
      .setName('feast-bowl:' + id);
    add(mark);
    if (!given) {
      scene.tweens.add({ targets: mark, alpha: 0.3, duration: 450, yoyo: true, repeat: -1 });
      return;
    }
    const from = source && feastDishCenter(source);
    if (!from) return;
    const dots = [];
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const px = Math.round(from.x + (x - from.x) * t);
      const py = Math.round(from.y + (y - from.y) * t - 20 * t * (1 - t));
      const dot = scene.add
        .image(px, py, 'feast-arc')
        .setDepth(depth + 1.5)
        .setAlpha(0.2);
      dots.push(add(dot));
    }
    arc = scene.tweens.addCounter({
      from: 0,
      to: 600,
      duration: 600,
      repeat: -1,
      onUpdate(tween) {
        const elapsed = tween.getValue();
        dots.forEach((dot, i) => {
          const phase = (elapsed + 600 - i * 100) % 600;
          dot.setAlpha(0.2 + 0.8 * Math.max(0, 1 - Math.abs(phase - 50) / 110));
        });
      },
    });
  }
  function hush() {
    for (const node of scene.children.list) {
      if (node.texture?.key !== 'emote:dots' || !node.visible) continue;
      silent.add(node);
      node.setVisible(false);
    }
  }
  function restore() {
    for (const node of silent) if (node.active) node.setVisible(true);
    silent.clear();
  }
  return { clear, plate, bowl, hush, restore };
}
