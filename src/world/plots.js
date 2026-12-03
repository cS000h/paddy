import { DEPTH } from './depth.js';
// 把规则里的田地画出来：翻过的土（干湿、和邻格拼成一片）、作物的阶段、长的草和生的虫。
import { TILE } from './logic.js';

/** 一格地四邻里哪几边也是翻过的地：上 1、右 2、下 4、左 8。 */
const maskOf = (has, x, y) =>
  (has.has(`${x},${y - 1}`) ? 1 : 0) |
  (has.has(`${x + 1},${y}`) ? 2 : 0) |
  (has.has(`${x},${y + 1}`) ? 4 : 0) |
  (has.has(`${x - 1},${y}`) ? 8 : 0);

function create(scene, p) {
  const bottom = (p.y + 1) * TILE;
  const at = (key, depth) =>
    scene.add
      .image(p.x * TILE, p.y * TILE, key)
      .setOrigin(0)
      .setDepth(depth)
      .setVisible(false);
  return {
    soil: at('soil:dry.0', DEPTH.soil).setVisible(true),
    // 草贴着土长，人走过去会盖住它；虫趴在叶子上，画在作物上面
    weeds: at('mark:weeds', DEPTH.weeds),
    crop: scene.add
      .image(p.x * TILE + 8, bottom - 2, 'crop:0')
      .setOrigin(0.5, 1)
      .setDepth(bottom - 3),
    bugs: at('mark:bugs', bottom - 2),
    mark: at('mark:drop', bottom - 1),
    stage: -2,
  };
}

export function refreshPlots(scene) {
  const list = scene.deps.game.ask('farm.plots', scene.map.id);
  const has = new Set(list.map(p => p.x + ',' + p.y));
  for (const [key, sprites] of scene.plots) {
    if (has.has(key)) continue;
    for (const part of ['soil', 'weeds', 'crop', 'bugs', 'mark']) sprites[part].destroy();
    scene.plots.delete(key);
  }
  for (const p of list) {
    const key = p.x + ',' + p.y;
    if (!scene.plots.has(key)) scene.plots.set(key, create(scene, p));
    const sprites = scene.plots.get(key);
    sprites.info = p;
    sprites.soil.setTexture(`soil:${p.soil}.${maskOf(has, p.x, p.y)}`);
    sprites.weeds.setVisible(p.weeds);
    sprites.bugs.setVisible(p.bugs);
    sprites.crop.setVisible(p.stage >= 0);
    const wilted = !p.paused && p.soil === 'dry';
    if (p.crop) sprites.crop.setTexture(`crop:${p.crop}:${p.stage}${wilted ? ':wilted' : ''}`);
    sprites.crop.setAlpha(p.paused ? 0.52 : 1);
    const thirsty = p.crop && !p.paused && !p.ripe && (wilted || p.soil === 'thirsty');
    sprites.mark.setVisible(!!(p.ripe || thirsty)).setTexture(p.ripe ? 'mark:ripe' : 'mark:drop');
    sprites.mark.setAlpha(p.soil === 'thirsty' ? 0.68 : 1);
    if (p.stage > sprites.stage && sprites.stage !== -2) scene.effects.pop(sprites.crop);
    sprites.stage = p.stage;
  }
}

export function animatePlotMarks(scene, time) {
  for (const { mark, info } of scene.plots.values()) {
    if (!mark.visible) continue;
    const wave = Math.sin(time / 540 + info.x);
    mark.y = info.y * TILE - 8 + (info.ripe ? 0 : wave);
    if (info.ripe) mark.setAlpha(0.78 + 0.22 * wave);
  }
}
