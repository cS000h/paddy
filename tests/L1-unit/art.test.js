// L1 素材：程序画的图是确定的、尺寸对、只用调色板里的颜色，地图用到的物件都有画法。
import { CROPS } from '../../src/content/items.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as art from '../../src/art/index.js';
import { daylight } from '../../src/art/daylight.js';
import { roomLight, roomExposure, lightSources } from '../../src/art/room-light.js';
import { WEATHER_TYPES } from '../../src/content/weather.js';
import { P, SHADOW } from '../../src/art/palette.js';
import { MAPS, GROUND, OBJECTS } from '../../src/content/maps/index.js';
import { PEOPLE, ON_MAP } from '../../src/content/people.js';
import { ITEMS } from '../../src/content/items.js';
import { RECIPES, QUALITY } from '../../src/content/recipes.js';
import { COOKED_ITEMS } from '../../src/art/cooked-food.js';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const palette = new Set([...Object.values(P), SHADOW]);
const tiles = MAPS.yard.ground.map(row => [...row].map(ch => GROUND[ch].id));

test('每样食材有熟料，每道菜的成品可分，锅中有动作', () => {
  assert.deepEqual(
    [...COOKED_ITEMS].sort(),
    Object.keys(ITEMS)
      // 极品照寻常的画；各种鱼下锅都算「鱼」（kin），熟料照鱼画
      .filter(k => ITEMS[k].cook && !ITEMS[k].fine && !ITEMS[k].kin)
      .sort(),
  );
  const plates = new Map();
  for (const [base, method, items, spices = []] of RECIPES) {
    const s = { base, method, items, spices };
    const plate = art.cookingFrame(s, 0, true);
    assert.deepEqual(offPalette(plate), [], base);
    const hash = createHash('sha256').update(plate.bytes()).digest('hex');
    assert.ok(!plates.has(hash), base + ' / ' + plates.get(hash));
    plates.set(hash, base);
    if (method !== 'mix') {
      const grades = Object.keys(QUALITY).map(quality =>
        createHash('sha256')
          .update(art.cookingFrame({ ...s, quality }, 0, true).bytes())
          .digest('hex'),
      );
      assert.equal(new Set(grades).size, grades.length, base + '的各档火候');
    }
    const first = art.cookingFrame(s, 0);
    const moving = art.cookingFrame(s, 4);
    assert.deepEqual([moving.w, moving.h], [64, 50]);
    assert.deepEqual(offPalette(moving), [], base);
    assert.notDeepEqual(first.data, moving.data, base);
  }
});

function offPalette(grid) {
  const strays = new Set();
  for (const c of grid.data) if (c !== 0 && !palette.has(c)) strays.add(c.toString(16));
  return [...strays];
}

test('七种天气图标已登记，像素来自调色板', () => {
  const icons = ['sunny', 'cloudy', 'overcast', 'rain', 'storm', 'snow', 'fog'];
  const hashes = new Set();
  for (const code of icons) {
    const id = 'weather_' + code;
    assert.ok(art.UI_ICONS.includes(id));
    const icon = art.uiIcon(id);
    assert.deepEqual([icon.w, icon.h], [16, 16]);
    assert.deepEqual(offPalette(icon), []);
    assert.ok(icon.data.some(Boolean));
    hashes.add(createHash('sha256').update(icon.bytes()).digest('hex'));
  }
  assert.equal(hashes.size, icons.length);
});

test('同一个种子画出来的图一模一样（存档里不用存图，换台机器看到的也一样）', () => {
  assert.deepEqual(art.paintGround(tiles, 7).data, art.paintGround(tiles, 7).data);
  assert.notDeepEqual(art.paintGround(tiles, 7).data, art.paintGround(tiles, 8).data);
  for (const kind of ['tree.broad', 'haystack', 'rock'])
    assert.deepEqual(art.objectSprite(kind, 2).grid.data, art.objectSprite(kind, 2).grid.data);
});

test('地面：大小是格子数乘 16，每个像素都画到了', () => {
  const g = art.paintGround(tiles, 7);
  assert.deepEqual([g.w, g.h], [MAPS.yard.width * 16, MAPS.yard.height * 16]);
  assert.ok(g.data.every(c => c !== 0));
  assert.deepEqual(offPalette(g), []);
});

test('物件：规则里登记的每一种都有画法，锚点在图的范围附近，只用调色板的颜色', () => {
  assert.deepEqual([...art.OBJECT_KINDS].sort(), Object.keys(OBJECTS).sort());
  for (const kind of art.OBJECT_KINDS)
    for (let variant = 0; variant < 4; variant++) {
      const s = art.objectSprite(kind, variant);
      assert.ok(
        s.grid.data.some(c => c !== 0),
        `${kind} 是空的`,
      );
      assert.ok(
        s.ax >= 0 && s.ax <= s.grid.w && s.ay >= s.grid.h * 0.5 && s.ay <= s.grid.h + 60,
        `${kind} 的锚点不对`,
      );
      assert.deepEqual(offPalette(s.grid), [], `${kind} 用了调色板以外的颜色`);
    }
});

test('人物：地图上的人都有外观；每张图 6 列 4 行，每帧都有内容，朝左是朝右的镜像', () => {
  for (const id of ['hero', ...ON_MAP]) assert.ok(art.LOOK_NAMES.includes(PEOPLE[id].look));
  for (const look of art.LOOK_NAMES) {
    const sheet = art.personSheet(look);
    assert.deepEqual([sheet.w, sheet.h], [art.FRAME_W * 6, art.FRAME_H * 4]);
    assert.deepEqual(offPalette(sheet), []);
    for (let row = 0; row < 4; row++)
      for (let col = 0; col < 6; col++) {
        let filled = 0;
        for (let y = 0; y < art.FRAME_H; y++)
          for (let x = 0; x < art.FRAME_W; x++)
            if (sheet.get(col * art.FRAME_W + x, row * art.FRAME_H + y)) filled++;
        assert.ok(filled > 120, `${look} 第 ${row} 行第 ${col} 帧太空`);
      }
    for (let y = 0; y < art.FRAME_H; y++)
      for (let x = 0; x < art.FRAME_W; x++)
        assert.equal(
          sheet.get(x, art.FRAME_H + y),
          sheet.get(art.FRAME_W - 1 - x, art.FRAME_H * 2 + y),
        );
  }
});

test('物品图标：每样物品都有一张，16×16，只用调色板的颜色，没有两张是一样的', () => {
  // 极品不另画：照寻常那样画，再描金点星（面板在 panels/icons.js 里换过去）
  const plain = Object.keys(ITEMS).filter(k => !ITEMS[k].fine);
  assert.deepEqual([...art.ITEM_ICONS].sort(), plain.sort());
  const seen = new Map();
  for (const id of art.ITEM_ICONS) {
    const g = art.itemIcon(id);
    assert.deepEqual([g.w, g.h], [16, 16]);
    assert.ok(g.data.filter(c => c !== 0).length >= 40, `${id} 的图标太空`);
    assert.deepEqual(offPalette(g), [], `${id} 用了调色板以外的颜色`);
    const key = g.data.join(',');
    assert.ok(!seen.has(key), `${id} 和 ${seen.get(key)} 的图标一模一样`);
    seen.set(key, id);
  }
  assert.throws(() => art.itemIcon('nothing'), /没有这样物品的图标/);
  for (const [id, item] of Object.entries(ITEMS).filter(([, i]) => i.fine && !i.prize)) {
    const g = art.fineItemIcon(item.fine);
    assert.deepEqual([g.w, g.h], [16, 16]);
    assert.deepEqual(offPalette(g), [], `${id} 用了调色板以外的颜色`);
    assert.ok(!seen.has(g.data.join(',')), `${id} 跟别的图标一模一样`);
    assert.ok(g.data.includes(P.y2), `${id} 没描金边`);
  }
  // 彩头另画（G-13），不描金边；图谱里还有 32×32 的大图和没找到的影子
  const prizes = Object.values(ITEMS).filter(i => i.prize);
  assert.deepEqual(prizes.map(i => i.prize).sort(), [...art.PRIZE_NAMES].sort());
  for (const { id, prize } of prizes) {
    const g = art.prizeIcon(prize);
    assert.deepEqual([g.w, g.h], [16, 16]);
    assert.deepEqual(offPalette(g), [], `${id} 用了调色板以外的颜色`);
    assert.ok(!seen.has(g.data.join(',')), `${id} 跟别的图标一模一样`);
    seen.set(g.data.join(','), id);
    for (const big of [art.prizePicture(prize), art.prizeShadow(prize)]) {
      assert.deepEqual([big.w, big.h], [32, 32]);
      assert.deepEqual(offPalette(big), [], `${id} 的大图用了调色板以外的颜色`);
    }
  }
  for (const t of art.TRACE_NAMES) assert.deepEqual(offPalette(art.prizeTrace(t)), [], t);
});

test('地块和图标：64 张土、4 个作物阶段、5 个图标、四种地块记号，都是 16×16', () => {
  const soil = art.soilSet();
  assert.equal(Object.keys(soil).length, 64);
  const small = [...Object.values(soil), ...art.cropFrames(), art.cursor(true), art.cursor(false)];
  for (const name of ['hoe', 'seed', 'can', 'hand', 'coin']) small.push(art.icon(name));
  for (const name of art.PLOT_MARKS) small.push(art.plotMark(name));
  for (const g of small) {
    assert.deepEqual([g.w, g.h], [16, 16]);
    assert.deepEqual(offPalette(g), []);
  }
  assert.notDeepEqual(soil['dry.15'].data, soil['moist.15'].data, '干土和湿土要看得出区别');
  assert.ok(soil['moist.15'].data.includes(P.wet2), '湿土用深泥色');
  assert.ok(!soil['moist.15'].data.includes(P.m2), '草色不能覆盖泥色');
  assert.deepEqual([...art.PLOT_MARKS].sort(), ['bugs', 'drop', 'ripe', 'weeds']);
  for (let mask = 0; mask < 16; mask++) {
    const grids = ['dry', 'thirsty', 'moist', 'soggy'].map(state => soil[state + '.' + mask]);
    assert.equal(new Set(grids.map(g => g.data.join(','))).size, 4);
  }
  // 记号留出正中给作物：中间 6×6 一个像素都不画
  for (const name of ['weeds', 'bugs'])
    for (let y = 5; y < 11; y++)
      for (let x = 5; x < 11; x++) assert.equal(art.plotMark(name).get(x, y), 0, name);
});

test('四季换色与七种作物都只用调色板，四阶段彼此可分', () => {
  for (const id of Object.keys(CROPS)) {
    const frames = art.cropSet(id);
    assert.equal(frames.length, 4);
    for (const [stage, g] of frames.entries()) {
      const wilted = art.wiltedCrop(g, stage);
      assert.deepEqual([wilted.w, wilted.h], [16, 16]);
      assert.deepEqual(offPalette(wilted), []);
      assert.notDeepEqual(wilted.data, g.data);
      assert.equal(g.w, 16);
      for (let season = 0; season < 4; season++) {
        const colored = art.seasonGrid(g, season);
        for (const c of colored.data) assert.ok(c === 0 || Object.values(P).includes(c));
      }
    }
  }
});

test('小屋与村路的每张地面都能画出来且只用调色板', () => {
  for (const map of Object.values(MAPS)) {
    const tiles = map.ground.map(row => [...row].map(ch => GROUND[ch].id));
    const grid = art.paintGround(tiles, 7);
    assert.equal(grid.w, map.width * 16);
    assert.equal(grid.h, map.height * 16);
    assert.deepEqual(offPalette(grid), [], map.id);
  }
});

test('调色板：名字不重名；素材和画面里写到的每个颜色名都在调色板里', () => {
  // 对象字面量里重名时，后写的会悄悄盖掉前面的：湿土 m0–m2 曾被草地的 m0–m2 盖掉，浇过的地画成了浅草色
  const source = readFileSync(new URL('../../src/art/palette.js', import.meta.url), 'utf8');
  const start = source.indexOf('const table = {');
  const names = [...source.slice(start, source.indexOf('};', start)).matchAll(/(\w+):\s*'#/g)];
  assert.ok(names.length > 100, '读到了调色板里的颜色');
  const seen = new Set();
  const twice = names.map(m => m[1]).filter(n => seen.has(n) || !seen.add(n));
  assert.deepEqual(twice, []);
  // 写错或改了名的颜色是 undefined，画出来是一个透明的洞，别的测试不一定看得出来
  const missing = new Set();
  for (const dir of ['../../src/art/', '../../src/world/']) {
    for (const file of readdirSync(new URL(dir, import.meta.url)).filter(f => f.endsWith('.js'))) {
      const code = readFileSync(new URL(dir + file, import.meta.url), 'utf8');
      for (const [, name] of code.matchAll(/\bP\.([A-Za-z]\w*)/g))
        if (!Object.hasOwn(P, name)) missing.add(`${file}: P.${name}`);
    }
  }
  assert.deepEqual([...missing], []);
});

test('头顶的记号：每种都画得出来，只用调色板，彼此不一样；走到跟前和说话后用到的都有', async () => {
  const { GREET, AFTER } = await import('../../src/content/resident-work.js');
  const seen = new Set();
  for (const kind of art.EMOTES) {
    const g = art.emote(kind);
    assert.equal(g.w, 13);
    assert.equal(g.h, 12);
    assert.deepEqual(offPalette(g), [], kind);
    const hash = createHash('sha256').update(g.bytes()).digest('hex');
    assert.ok(!seen.has(hash), kind);
    seen.add(hash);
  }
  for (const kind of [...Object.values(GREET), ...Object.values(AFTER)])
    assert.ok(art.EMOTES.includes(kind), kind);
});

test('窗光随时辰和天气投影，夜灯照近处，室外留白不受局部灯光影响', () => {
  const map = MAPS.cottage;
  const clear = daylight(720, 'sunny', true),
    rain = daylight(720, 'rain', true),
    night = daylight(1320, 'rain', true);
  assert.notEqual(clear.tint, rain.tint);
  assert.notEqual(clear.tint, daylight(720, 'sunny').tint);
  for (const weather of Object.keys(WEATHER_TYPES)) {
    const early = daylight(480, weather, true),
      late = daylight(1020, weather, true);
    assert(early.slope > 0 && late.slope < 0);
    assert.equal(daylight(1320, weather, true).direct, 0);
  }
  assert(rain.direct === 0 && clear.direct > 0.9 && night.lamp > clear.lamp);
  const win = map.objects.find(([k]) => k === 'roomWindow');
  const x = (win[1] + 0.5) * 16,
    y = (win[2] + 1) * 16 + 22;
  const lit = roomLight(map, 16, clear),
    overcast = roomLight(map, 16, rain);
  const alpha = (g, x, y) => g.get(x, y) >>> 24;
  assert(alpha(lit, x - 4, y) > alpha(lit, x, y) + 45);
  assert(alpha(lit, x - 4, y) > alpha(overcast, x - 4, y) + 45);
  assert.equal(alpha(lit, 0, 0), 0);
  const sources = lightSources(map, 16),
    lamp = sources.find(s => s.kind === 'lamp');
  const sky = roomExposure(map, 16, night, sources);
  assert((sky.get(lamp.x, lamp.y) & 255) > (sky.get(0, 0) & 255) + 65);
  assert.equal(sky.get(0, 0), sky.get(10, 10));
});

test('A-40 补画：帽子戴在头上露出眼睛、高髻让给帽子；挂钩六样木钉对齐；碗锅、展陈、图标都画得出', () => {
  const eyes = art.personFrame('hero', 'down', 'stand');
  for (const hat of art.HAT_IDS) {
    const on = art.personFrame('hero/plain/topknot/1/' + hat, 'down', 'stand');
    assert.deepEqual(offPalette(on), []);
    // 眼睛那一行（y=11）不被帽子压住
    for (let x = 0; x < 16; x++) assert.equal(on.get(x, 11), eyes.get(x, 11), hat + ' 压住了眼睛');
    // 额头往下照旧（帽子只占第 10 行以上），朝左是朝右的镜像
    for (let y = 10; y < 32; y++)
      for (let x = 0; x < 16; x++)
        assert.equal(
          on.get(x, y),
          art.personFrame('hero/plain/topknot/1', 'down', 'stand').get(x, y),
        );
    const left = art.personFrame('hero/plain/plain/0/' + hat, 'left', 'stand');
    const right = art.personFrame('hero/plain/plain/0/' + hat, 'right', 'stand');
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 16; x++) assert.equal(left.get(x, y), right.get(15 - x, y));
    assert.deepEqual([art.hatIcon(hat).w, art.hatIcon(hat).h], [16, 16]);
  }
  const hooks = ['empty', 'coat', 'full', 'douli', 'straw', 'coatStraw'].map(
    look => art.objectSprite('hook', 0, look).grid,
  );
  for (const g of hooks)
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < g.w; x++) assert.equal(g.get(x, y), hooks[0].get(x, y), '木钉那排动了');
  for (const name of art.WARE_NAMES) {
    const { grid } = art.wareArt(name);
    assert.ok(grid.w <= 14 && grid.h <= 12, name + ' 超过 12×10（加描边）');
    assert.deepEqual(offPalette(grid), []);
  }
  assert.deepEqual(art.DISPLAY_NAMES.sort(), [
    'camphorWood',
    'cicadaShell',
    'oldCoin',
    'pinecone',
    'shard',
  ]);
  for (const name of art.DISPLAY_NAMES) assert.deepEqual(offPalette(art.displayArt(name).grid), []);
  assert.deepEqual(offPalette(art.yardFixArt('stoneDeck')), []);
});

test('做活的动作帧和锄地帧跟着外观戴上帽子', () => {
  const differs = (a, b) => a.data.some((c, i) => c !== b.data[i]);
  for (const name of ['chop', 'stir', 'cast']) {
    const f = Math.floor(art.ACTS[name].frames / 2);
    assert.ok(differs(art.actFrame(name, f, 'hero/plain/plain/0/douli'), art.actFrame(name, f)));
  }
  assert.ok(
    differs(
      art.farmFrame('hero/plain/plain/0/straw', 'hoe', 'right', 1),
      art.farmFrame('hero', 'hoe', 'right', 1),
    ),
  );
});

test('水田六态与三种田底逐格可画，移栽器具和稻把只用调色板', () => {
  for (const stage of art.PADDY_CROPS)
    for (let i = 0; i < 3; i++) {
      const g = art.paddyCrop(stage, i, i % 2);
      assert.deepEqual([g.w, g.h], [16, 16]);
      assert.deepEqual(offPalette(g), []);
      assert.notEqual(
        g.data.every(x => x === 0),
        true,
      );
    }
  for (const water of art.PADDY_WATERS) {
    const g = art.paddyGround(water);
    assert.ok(g.data.every(Boolean), '不能露出旧的水田底图');
    assert.deepEqual(offPalette(g), []);
  }
  for (const g of [
    art.seedlingTray().grid,
    art.threshingTub().grid,
    art.riceMortar().grid,
    art.riceSheaf(),
  ])
    assert.deepEqual(offPalette(g), []);
});
