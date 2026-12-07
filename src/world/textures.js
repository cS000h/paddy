// 把 art 层画好的像素格子交给 Phaser 当贴图，并登记人物的动画。
// 贴图的名字：ground:<季节>、obj:<种类>:<样子>、soil:<dry|wet>.<拼接>、crop:<阶段>、cursor:<ok|no>、
// mark:<weeds|bugs>（地里的毛病）、icon:<名字>、person:<外观>（每帧一个编号）、shadow、fx:<名字>。
import * as art from '../art/index.js';
import { GROUND } from '../content/maps/index.js';
import { CROPS } from '../content/items.js';
import { P } from '../art/palette.js';
import { paddyTextures } from './paddy.js';
import { PADDY } from '../content/paddy.js';

const GROUND_CACHE = new Map();
const SEASON_CACHE = new Map();

// 地图底色是固定的，返程不用再画；季节只算真正看到过的那几张。
export function groundGrid(map, season = null) {
  if (!GROUND_CACHE.has(map.id)) {
    const tiles = map.ground.map(row => [...row].map(ch => GROUND[ch].id));
    GROUND_CACHE.set(map.id, art.paintGround(tiles, 7));
  }
  const base = GROUND_CACHE.get(map.id);
  if (season === null) return base;
  const key = map.id + ':' + season;
  if (!SEASON_CACHE.has(key)) SEASON_CACHE.set(key, art.seasonGrid(base, season));
  return SEASON_CACHE.get(key);
}

export function ensureGround(scene, season) {
  const key = 'ground:' + season;
  if (!scene.textures.exists(key))
    scene.textures.addCanvas(key, gridToCanvas(groundGrid(scene.map, season)));
  return key;
}

export function gridToCanvas(grid) {
  const canvas = document.createElement('canvas');
  canvas.width = grid.w;
  canvas.height = grid.h;
  canvas.getContext('2d').putImageData(new ImageData(grid.bytes(), grid.w, grid.h), 0, 0);
  return canvas;
}

const speck = (w, h, color) => {
  const g = new art.Grid(w, h);
  return g.rect(0, 0, w, h, color);
};

// 一团柔和的雾或烟：中间浓、边上淡，用稀疏的点过渡。
function puff(size, color) {
  const g = new art.Grid(size, size);
  const c = size / 2 - 0.5;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c) / c;
      if (d < 1) g.wash(x, y, color, Math.max(0, 0.75 * (1 - d * d)));
    }
  return g;
}

export function buildTextures(scene, map) {
  const add = (key, grid) =>
    scene.textures.exists(key)
      ? scene.textures.get(key)
      : scene.textures.addCanvas(key, gridToCanvas(grid));
  // 贴图管理器跨场景共用，只清上一张地图的四季底图，拾物用的同名前缀不动。
  for (let season = 0; season < 4; season++) {
    const key = 'ground:' + season;
    if (scene.textures.exists(key)) scene.textures.remove(key);
  }
  const ground = ensureGround(scene, scene.deps.game.ask('clock').season);

  const anchors = {};
  for (const [kind, x, y] of map.objects) {
    const variant = art.variantAt(x, y);
    const key = `obj:${kind}:${variant}`;
    if (anchors[key]) continue;
    // 平常的样子，加上它随状态换的几副样子（键是“物件@样子”）
    for (const look of [null, ...art.objectLooks(kind)]) {
      const name = look ? key + '@' + look : key;
      const sprite = art.objectSprite(kind, variant, look);
      add(name, sprite.grid);
      for (let season = 0; season < 4; season++)
        add(name + ':' + season, art.seasonGrid(sprite.grid, season));
      anchors[name] = { ox: sprite.ax / sprite.grid.w, oy: sprite.ay / sprite.grid.h };
    }
  }

  for (const [key, grid] of Object.entries(art.soilSet())) add('soil:' + key, grid);
  for (const kind of art.EMOTES) add('emote:' + kind, art.emote(kind));
  for (const kind of art.feastFoodKinds)
    for (const burnt of [false, true])
      add('feast:morsel:' + kind + ':' + burnt, art.feastMorsel(kind, burnt));
  add('feast-resting', art.feastRestingChopsticks());
  add('feast-rim:plate', art.feastPlateRim());
  add('feast-rim:pot', art.feastPlateRim(true));
  add('feast-bowl:offer', art.feastBowlRim());
  add('feast-bowl:given', art.feastBowlRim(true));
  add('feast-lift-shadow', art.feastLiftShadow());
  for (const phase of [0, 1]) add('feast:steam:' + phase, art.feastSteam(phase));
  for (const id of Object.keys(CROPS))
    art.cropSet(id).forEach((g, stage) => {
      add(`crop:${id}:${stage}`, g);
      add(`crop:${id}:${stage}:wilted`, art.wiltedCrop(g, stage));
    });
  art.cropFrames().forEach((grid, stage) => add('crop:' + stage, grid));
  for (const name of art.PLOT_MARKS) add('mark:' + name, art.plotMark(name));
  add('cursor:ok', art.cursor(true));
  add('cursor:no', art.cursor(false));
  for (const name of ['hoe', 'seed', 'can', 'hand']) add('icon:' + name, art.icon(name));
  add('shadow', art.personShadow());
  if (map.id === PADDY.map) paddyTextures(add);

  add('fx:dirt', speck(2, 2, P.d2));
  add('fx:clod', speck(2, 2, P.d0));
  add('fx:drop', speck(1, 2, P.w3));
  add('fx:splash', speck(2, 1, P.w0));
  add('fx:seed', speck(1, 1, P.h0));
  add('fx:leaf', speck(2, 2, P.g3));
  add('fx:petal', speck(2, 1, P.p2));
  add('fx:glint', speck(3, 1, P.w0));
  for (const name of art.STIR_FX)
    art.stirFrames(name).forEach((g, i) => add(`stir:${name}:${i}`, g));
  add('fx:smoke', puff(9, P.l1));
  add('fx:steam', puff(7, P.l0));
  add('fx:lantern', art.lanternGlobe());
  for (const [name, grid] of Object.entries(art.critters())) add('fx:' + name, grid);
  // 做活时的小东西：灶膛里的火苗、火星、木屑、铜钱
  add('fx:flame', flame());
  add('fx:ember', speck(1, 1, P.c0));
  add('fx:chip', speck(2, 1, P.h1));
  add('fx:coin', speck(2, 2, P.y1).set(1, 1, P.y2));
  add('fx:hen', art.hen());
  return { anchors, ground };
}

// 一簇火苗：外红、里黄、芯白，下宽上尖
function flame() {
  const g = new art.Grid(7, 9);
  g.poly(
    [
      [0, 8],
      [1, 4],
      [3, 0],
      [5, 4],
      [6, 8],
    ],
    P.c1,
  );
  g.poly(
    [
      [1, 8],
      [2, 5],
      [3, 2],
      [4, 5],
      [5, 8],
    ],
    P.y1,
  );
  return g.vline(3, 5, 8, P.y0).set(3, 7, P.l0);
}

/** 人物贴图里某个朝向、某个姿势是第几帧。 */
export const frameOf = (dir, pose) =>
  art.DIRS.indexOf(dir) * art.POSES.length + art.POSES.indexOf(pose);

// 穿上时才生成这一套动作。
export function ensurePerson(scene, look) {
  const key = 'person:' + look;
  if (scene.textures.exists(key)) return;
  const base = look.split('/')[0];
  const safe = art.LOOK_NAMES.includes(base) ? look : 'hero';
  const texture = scene.textures.addCanvas(key, gridToCanvas(art.personSheet(safe)));
  art.DIRS.forEach((dir, row) =>
    art.POSES.forEach((pose, col) =>
      texture.add(
        row * art.POSES.length + col,
        0,
        col * art.FRAME_W,
        row * art.FRAME_H,
        art.FRAME_W,
        art.FRAME_H,
      ),
    ),
  );
  art.DIRS.forEach((dir, row) => {
    const frame = col => ({ key: 'person:' + look, frame: row * art.POSES.length + col });
    if (scene.anims.exists(`${look}:walk:${dir}`)) return;
    scene.anims.create({
      key: `${look}:walk:${dir}`,
      frames: [1, 2, 3, 0].map(frame),
      frameRate: 8,
      repeat: -1,
    });
  });
}
