import { tea } from '../content/maps/village.js';
import { wareOf } from '../content/table.js';
import { carryFrame, carryWareOffset, POSES, wareArt } from '../art/index.js';
import { gridToCanvas } from './textures.js';

export const walking = actor =>
  actor.sprite.visible && (actor.moving || actor.commuting || actor.leaving || actor.path.length);

/** 主角和乡邻用同样的身体、器皿和手的前景。 */
export function createCarryLayers(scene, ware) {
  const layer = () =>
    scene.add
      .image(0, 0, '__DEFAULT')
      .setOrigin(0.5, 30 / 32)
      .setVisible(false);
  const body = layer();
  const hands = layer();
  let shown = false;
  const hide = (actor, restore = true) => {
    if (!shown) return;
    shown = false;
    if (restore && actor.sprite.active) actor.sprite.setAlpha(1);
    body.setVisible(false);
    hands.setVisible(false);
    ware.setVisible(false).setOrigin(0.5, 1);
  };
  return {
    show(actor) {
      const { sprite, look, dir, py } = actor;
      const pose = POSES[Number(sprite.frame.name) % POSES.length] ?? 'stand';
      const key = ['carry', look, dir, pose].join(':');
      if (!scene.textures.exists(key + ':body')) {
        const frames = carryFrame(look, dir, pose);
        scene.textures.addCanvas(key + ':body', gridToCanvas(frames.body));
        scene.textures.addCanvas(key + ':hands', gridToCanvas(frames.hands));
      }
      shown = true;
      sprite.setAlpha(0);
      body
        .setTexture(key + ':body')
        .setPosition(sprite.x, sprite.y)
        .setDepth(py)
        .setVisible(true);
      hands
        .setTexture(key + ':hands')
        .setPosition(sprite.x, sprite.y)
        .setDepth(py + 0.5)
        .setVisible(dir !== 'up');
      const { x, y } = carryWareOffset(dir, pose, ware.width);
      ware
        .setScale(1)
        .setOrigin(0, 0)
        .setPosition(sprite.x - 8 + x, sprite.y - 30 + y)
        .setDepth(py + (dir === 'up' ? -0.25 : 0.25))
        .setVisible(true);
    },
    hide,
    destroy(actor) {
      hide(actor);
      body.destroy();
      hands.destroy();
    },
  };
}

export function createCarryActors(scene) {
  const { game } = scene.deps;
  const layers = new Map();
  let menu, open;
  function sync() {
    const { today } = game.ask('almanac');
    const view = today?.id === 'qiushe' ? game.ask('banquet') : null;
    menu = new Map((view?.menu ?? []).map(d => [d.by, d]));
    open = view?.open;
  }
  sync();
  const off = game.onCommit(sync);
  const dish = id => menu.get(id);
  const carrying = actor =>
    dish(actor.id) &&
    actor.plan?.map === tea.id &&
    actor.sprite.visible &&
    !scene.feast.seated(actor) &&
    (walking(actor) || (scene.map.id === tea.id && !open));

  function frame() {
    for (const actor of scene.villagers) {
      let entry = layers.get(actor);
      const work = actor.work.image?.visible;
      if (!carrying(actor) || work) {
        entry?.layers.hide(actor, !work);
        continue;
      }
      if (!entry) {
        const ware = scene.add.image(0, 0, '__DEFAULT').setVisible(false);
        entry = { ware, layers: createCarryLayers(scene, ware) };
        layers.set(actor, entry);
      }
      const d = dish(actor.id);
      const name = d.common ? 'wok_held' : (wareOf(d) ?? 'plate') + '_held';
      const key = 'held:' + name;
      if (!scene.textures.exists(key))
        scene.textures.addCanvas(key, gridToCanvas(wareArt(name).grid));
      if (entry.ware.texture.key !== key) entry.ware.setTexture(key);
      entry.layers.show(actor);
    }
  }
  const draw = () => scene.guard(frame);
  scene.events.on('postupdate', draw);
  return {
    dish,
    carrying,
    destroy() {
      off();
      scene.events.off('postupdate', draw);
      for (const [actor, { ware, layers: layersOf }] of layers) {
        layersOf.destroy(actor);
        ware.destroy();
      }
    },
  };
}
