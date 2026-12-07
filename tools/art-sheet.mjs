// 不开浏览器，直接把素材和整张场景合成图片，方便改画的时候反复看。
//   npm run art:sheet   → .cache/scene.png（整张地图）、.cache/scene-*.png（局部放大）、.cache/sprites.png（人物和小图）
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as art from '../src/art/index.js';
import { P } from '../src/art/palette.js';
import {
  feastCups,
  feastTableSize,
  feastPlates,
  feastDinerBowl,
  feastRoundTable,
  feastSteam,
  feastStool,
} from '../src/art/feast-table.js';
import { feastDishArt } from '../src/art/feast-food.js';
import { MAPS, GROUND } from '../src/content/maps/index.js';
import { gridToPng, enlarge } from './png.mjs';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.cache');
mkdirSync(out, { recursive: true });
const { Grid, TILE } = art;

/** 带透明度地贴图（影子是半透明的）。 */
function over(dst, src, dx, dy) {
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const c = src.data[y * src.w + x];
      const a = (c >>> 24) / 255;
      if (!a || !dst.inside(dx + x, dy + y)) continue;
      const u = dst.get(dx + x, dy + y);
      const ch = s => Math.round(((u >>> s) & 255) * (1 - a) + ((c >>> s) & 255) * a);
      dst.set(dx + x, dy + y, ((255 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)) >>> 0);
    }
}
const crop = (g, x, y, w, h) => {
  const o = new Grid(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) o.data[j * w + i] = g.get(x + i, y + j);
  return o;
};
const frame = (sheet, col, row) =>
  crop(sheet, col * art.FRAME_W, row * art.FRAME_H, art.FRAME_W, art.FRAME_H);

const map = MAPS.yard;
const scene = art.paintGround(
  map.ground.map(row => [...row].map(ch => GROUND[ch].id)),
  7,
);

// 摆几格示范用的地：干的、湿的、各个阶段的菜
const soil = art.soilSet();
const crops = art.cropFrames();
const demo = new Map();
for (let x = 7; x <= 12; x++)
  for (let y = 20; y <= 22; y++)
    demo.set(`${x},${y}`, { wet: y !== 22, stage: y === 22 ? -1 : (x - 7) % 4 });
for (const [key, plot] of demo) {
  const [x, y] = key.split(',').map(Number);
  const has = (dx, dy) => demo.has(`${x + dx},${y + dy}`);
  const mask =
    (has(0, -1) ? 1 : 0) | (has(1, 0) ? 2 : 0) | (has(0, 1) ? 4 : 0) | (has(-1, 0) ? 8 : 0);
  over(scene, soil[`${plot.wet ? 'moist' : 'dry'}.${mask}`], x * TILE, y * TILE);
}

// 物件和人按“脚下的位置”从上到下画，下面的盖住上面的
const draws = [];
for (const [kind, x, y] of map.objects) {
  const s = art.objectSprite(kind, art.variantAt(x, y));
  draws.push({
    y: (y + 1) * TILE,
    x,
    run: () => over(scene, s.grid, x * TILE + 8 - s.ax, (y + 1) * TILE - s.ay),
  });
}
for (const [key, plot] of demo) {
  if (plot.stage < 0) continue;
  const [x, y] = key.split(',').map(Number);
  draws.push({
    y: (y + 1) * TILE - 1,
    x,
    run: () => over(scene, crops[plot.stage], x * TILE, y * TILE - 2),
  });
}
const sheets = Object.fromEntries(art.LOOK_NAMES.map(n => [n, art.personSheet(n)]));
const stand = (look, x, y, row, col = 0) =>
  draws.push({
    y: (y + 1) * TILE - 2,
    x,
    run: () => {
      over(scene, art.personShadow(), x * TILE + 1, (y + 1) * TILE - 6);
      over(scene, frame(sheets[look], col, row), x * TILE, (y + 1) * TILE - art.FRAME_H - 1);
    },
  });
stand('hero', 8, 11, 0);
stand('hero', 13, 19, 2, 1);
stand('shi', 23, 22, 2);
stand('gui', 30, 10, 0);
stand('gui', 29, 14, 1, 1);
draws.sort((a, b) => a.y - b.y || a.x - b.x).forEach(d => d.run());
over(scene, art.cursor(true), 13 * TILE, 20 * TILE);

writeFileSync(path.join(out, 'scene.png'), gridToPng(scene));
const windows = {
  yard: [24, 24, 320, 240],
  neighbour: [300, 30, 330, 240],
  field: [70, 250, 330, 200],
  creek: [440, 150, 264, 300],
};
for (const [name, [x, y, w, h]] of Object.entries(windows))
  writeFileSync(
    path.join(out, `scene-${name}.png`),
    gridToPng(enlarge(crop(scene, x, y, w, h), 3)),
  );

// 人物和小图的总览
const sheet = new Grid(16 * 6 * 3 + 8, 32 * 4 + 44);
for (let i = 0; i < sheet.data.length; i++) sheet.data[i] = 0xffcfe0d5 >>> 0;
art.LOOK_NAMES.forEach((n, i) => over(sheet, sheets[n], i * 98, 0));
['hoe', 'seed', 'can', 'hand', 'coin'].forEach((n, i) => over(sheet, art.icon(n), 4 + i * 20, 134));
crops.forEach((c, i) => over(sheet, c, 110 + i * 20, 134));
[0, 5, 10, 15].forEach((m, i) => {
  over(sheet, soil[`dry.${m}`], 200 + i * 18, 134);
  over(sheet, soil[`moist.${m}`], 200 + i * 18, 152);
});
writeFileSync(path.join(out, 'sprites.png'), gridToPng(enlarge(sheet, 4)));

// 物品图标的总览：按登记的顺序一行 12 个，垫着宣纸的颜色
const perRow = 12;
const icons = new Grid(perRow * 20 + 4, Math.ceil(art.ITEM_ICONS.length / perRow) * 20 + 4);
for (let i = 0; i < icons.data.length; i++) icons.data[i] = 0xffe3f1f6 >>> 0;
art.ITEM_ICONS.forEach((id, i) =>
  over(icons, art.itemIcon(id), 4 + (i % perRow) * 20, 4 + Math.floor(i / perRow) * 20),
);
writeFileSync(path.join(out, 'items.png'), gridToPng(enlarge(icons, 5)));

// 人心：先看七个记号，再看痕迹（欠条和钱匣各并排两种），最后两行是六项、心烦与人情账。
{
  const marks = ['borrow', 'repay', 'dun', 'shrug', 'basket', 'whisper', 'sneak'];
  const traces = [
    ['iou'],
    ['iou', 'crossed'],
    ['doorBasket'],
    ['coinString'],
    ['cashBox', 'closed'],
    ['cashBox', 'open'],
    ['footprints'],
  ];
  const stats = ['renqing', 'chijia', 'danliang', 'yueli', 'xuewen', 'tige'];
  const ledger = ['stress_low', 'stress_mid', 'stress_high', 'debt_owe', 'debt_owed', 'heard'];
  const rows = [
    marks.map(art.emote),
    traces.map(([kind, look]) => art.objectSprite(kind, 0, look).grid),
    stats.map(id => art.uiIcon('attr_' + id)),
    ledger.map(art.uiIcon),
  ];
  const cell = 24;
  const plate = new Grid(8 * cell + 16, 6 * cell + 15);
  plate.data.fill(P.paper1);
  rows.forEach((row, r) => {
    row.forEach((sprite, col) => {
      const x = 4 + col * cell;
      const y = 4 + r * (cell + 1);
      plate.rect(x, y, cell - 1, cell - 1, [P.m1, P.e1, P.paper0, P.paper0][r]);
      over(plate, sprite, x + ((cell - sprite.w) >> 1), y + ((cell - sprite.h) >> 1));
    });
  });
  const tempers = art.UI_ICONS.filter(id => id.startsWith('temper_'));
  tempers.forEach((id, i) => {
    const pair = Math.floor((i % 8) / 2);
    const x = 4 + (i % 8) * cell + pair * 3;
    const y = 106 + Math.floor(i / 8) * 25;
    plate.rect(x, y, cell, cell - 1, pair % 2 ? P.g0 : P.paper0);
    over(plate, art.uiIcon(id), x + 4, y + 4);
  });
  writeFileSync(path.join(out, 'renxin.png'), gridToPng(enlarge(plate, 3)));

  const strip = new Grid(art.EMOTES.length * 19 + 8, 20);
  strip.data.fill(P.m1);
  art.EMOTES.forEach((id, i) => over(strip, art.emote(id), 4 + i * 19, 4));
  const split = art.EMOTES.indexOf('borrow') * 19;
  strip.vline(split, 3, 16, P.g6);
  writeFileSync(path.join(out, 'renxin-emotes.png'), gridToPng(enlarge(strip, 4)));
}
// 水田分层贴图与三件器物；长桌样图单独由 #107 登记。
{
  const sample = new Grid(139, 134);
  sample.data.fill(P.paper1);
  art.PADDY_WATERS.forEach((water, i) => {
    over(sample, art.paddyGround(water, i), 4 + i * 19, 4);
  });
  for (const [i, stage] of art.PADDY_CROPS.entries()) {
    for (let variant = 0; variant < 3; variant++) {
      const x = 4 + variant * 16;
      const y = 25 + i * 17;
      const water = stage === 'ripe' || stage === 'stubble' ? 'dry' : 'shallow';
      over(sample, art.paddyGround(water, variant), x, y);
      over(sample, art.paddyCrop(stage, variant, variant % 2), x, y);
    }
  }
  sample.rect(65, 4, 70, 49, P.m1).rect(65, 58, 70, 70, P.j1);
  [art.seedlingTray(), art.threshingTub(), art.riceMortar()].forEach(({ grid }, i) => {
    over(sample, grid, 69 + i * 21, 16);
  });
  writeFileSync(path.join(out, 'paddy.png'), gridToPng(enlarge(sample, 5)));
}

{
  const sample = new Grid(231, 108);
  sample.data.fill(P.paper1);
  const stool = feastStool();
  const x0 = 76;
  const y0 = 45;
  for (const [x, y] of [
    [-20, -37],
    [13, -38],
    [-65, 5],
    [50, -26],
    [62, 19],
    [30, 48],
  ])
    over(sample, stool, x0 + x - 10, y0 + y - 2);
  over(sample, feastStool(true), x0 - 41, y0 + 44);
  over(sample, feastRoundTable(), x0 - 58, y0 - feastTableSize.originY);
  for (const [x, y] of feastCups) over(sample, feastDinerBowl(), x0 + x - 6, y0 + y - 5);
  const menu = [
    { base: '红烧鱼', items: ['fish'] },
    { base: '糍团', items: ['stickyRice', 'redBean'] },
    { base: '豆子饭', items: ['rice', 'bean'] },
    { base: '南瓜粥', items: ['rice', 'pumpkin'] },
    { base: '炒菌子', items: ['mushroom'] },
    { base: '栗子焖鸡', items: ['chicken'] },
    { base: '烤南瓜', items: ['pumpkin'] },
  ];
  feastPlates.slice(0, menu.length).forEach(([x, y], i) => {
    const dish = feastDishArt(menu[i], 4, 4 - (i % 5));
    over(sample, dish, x0 + x - (dish.w >> 1), y0 + y - (dish.h >> 1));
  });
  over(sample, feastDishArt(undefined, 4, 4, true), x0 - 12, y0 - 15);
  over(sample, feastSteam(0), x0 - 9, y0 - 32);
  for (let frame = 0; frame < 2; frame++) {
    const x = 151 + frame * 38;
    sample.rect(x, 18, 35, 38, P.t1);
    over(sample, feastDishArt(undefined, 4, 2 - frame, true), x + 5, 32);
    over(sample, feastSteam(frame), x + 8, 17);
  }
  writeFileSync(path.join(out, 'feast-table.png'), gridToPng(enlarge(sample, 5)));
}

{
  const looks = ['hero', 'shi', 'hero/feast', 'hero/denim'];
  const dirs = ['down', 'up', 'left', 'right'];
  const poses = ['rest', 'bite', 'reach', 'pass', 'raise'];
  const cellW = 24;
  const cellH = 33;
  const blockW = poses.length * cellW + 4;
  const gap = 8;
  const plate = new Grid(looks.length * (blockW + gap) - gap + 6, dirs.length * cellH + 10);
  plate.data.fill(P.paper1);
  looks.forEach((look, li) => {
    const bx = 3 + li * (blockW + gap);
    if (li > 0) plate.vline(bx - 4, 2, plate.h - 3, P.t2);
    poses.forEach((pose, pi) => {
      const marker = [P.s3, P.c1, P.g5, P.y2, P.w4][pi];
      plate.rect(bx + pi * cellW + 1, 2, cellW - 2, 2, marker);
    });
    dirs.forEach((dir, di) => {
      const y = 6 + di * cellH;
      poses.forEach((pose, pi) => {
        const x = bx + pi * cellW;
        const bg = (di + pi) % 2 === 0 ? P.j1 : P.m1;
        plate.rect(x + 1, y + 1, cellW - 2, cellH - 2, bg);
        over(plate, art.feastSeated(look, dir, pose), x + 1, y + 1);
      });
    });
  });
  writeFileSync(path.join(out, 'feast-seated.png'), gridToPng(enlarge(plate, 8)));
}
{
  const sample = new Grid(6 * 24, 4 * 34);
  sample.data.fill(P.paper1);
  for (const [group, ware] of ['bowl_held', 'wok_held'].entries()) {
    const dish = art.wareArt(ware).grid;
    for (const [row, dir] of art.DIRS.entries()) {
      for (const [col, pose] of art.CARRY_POSES.entries()) {
        const x = (group * 3 + col) * 24 + 4;
        const y = row * 34;
        const { body, hands } = art.carryFrame('hero', dir, pose);
        const offset = art.carryWareOffset(dir, pose, dish.w);
        if (dir === 'up') sample.blit(dish, x + offset.x, y + offset.y);
        sample.blit(body, x, y);
        if (dir !== 'up') sample.blit(dish, x + offset.x, y + offset.y).blit(hands, x, y);
      }
    }
  }
  writeFileSync(path.join(out, 'carry.png'), gridToPng(enlarge(sample, 6)));
}
console.log('写好了：', out);
