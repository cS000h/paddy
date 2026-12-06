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
  function plate(id, image, picked) {
    const { x, y, depth } = image;
    const { x: cx, y: cy } = feastDishCenter(image);
    if (picked) {
      lifted.set(image, y);
      image.setY(y - 2);
      add(scene.add.image(cx, cy + 1, 'feast-lift-shadow').setDepth(depth - 0.01));
      add(scene.add.image(Math.round(cx), Math.round(cy + 1), 'feast-resting').setDepth(depth + 3));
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
    if (!source) return;
    const from = feastDishCenter(source.image);
    const key = 'feast:morsel:' + source.kind + ':' + source.burnt;
    const bite = add(
      scene.add
        .image(from.x, from.y, key)
        .setName('feast-pass')
        .setDepth(depth + 4),
    );
    arc = scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 1400,
      repeat: -1,
      onUpdate(tween) {
        const t = Math.min(1, tween.getValue() / 0.85);
        bite.setPosition(
          Math.round(from.x + (x - from.x) * t),
          Math.round(from.y + (y - from.y) * t - 48 * t * (1 - t)),
        );
        bite.setAlpha(Math.min(1, (1 - t) * 5));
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
