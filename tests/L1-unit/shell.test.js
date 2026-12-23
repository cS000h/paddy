import { selectSeed, noSeed, seedLabel, seedNotes } from '../../src/shell/seeds.js';
// L1 外壳里不依赖浏览器的部分：输入意图、外壳状态、寻路和“点一下该做什么”。
import { captionDuration, plotWords } from '../../src/shell/words.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startSheet, cycleSheet, pickTemper, locked, FIRST_SHEET } from '../../src/shell/settle.js';
import { ORIGINS } from '../../src/content/settle.js';
import { TEMPERS } from '../../src/content/traits.js';
import { createGame } from '../../src/port/game.js';
import { createIntents } from '../../src/shell/intents.js';
import { createShellState } from '../../src/shell/state.js';
import {
  findPath,
  standBeside,
  fieldTool,
  facing,
  dirTo,
  tileOf,
  skyTint,
  exitToward,
  fitView,
} from '../../src/world/logic.js';
import { MAPS, walkable } from '../../src/content/maps/index.js';
import { newGame, must } from '../helpers.js';
import { ENERGY_LINES } from '../../src/content/body.js';
import { hintFor } from '../../src/world/interactions.js';
import { createChatter } from '../../src/world/chatter.js';

function chatterScene() {
  const villagers = ['shi', 'gui'].map((id, x) => ({
    id,
    tile: { x, y: 0 },
    present: true,
    path: [],
    sprite: { active: true, visible: true },
    work: {},
    turnTo() {},
  }));
  const heard = [];
  const scene = {
    villagers,
    player: { tile: { x: 0, y: 0 } },
    map: {},
    textures: { exists: () => false },
    deps: {
      game: { ask: () => ({ day: 1 }), onCommit: () => () => {} },
      shell: { paused: () => false, toast: text => heard.push(text) },
    },
  };
  return { scene, heard, chatter: createChatter(scene, () => []) };
}

test('村民接话等前一句读完，同一句只出现一回', () => {
  const { heard, chatter, scene } = chatterScene();
  chatter.frame(20_000);
  assert.equal(heard.length, 1);
  const ms = captionDuration(heard[0]);
  chatter.frame(2400);
  assert.equal(heard.length, 1);
  chatter.frame(ms - 2400 - 10);
  assert.equal(heard.length, 1);
  chatter.frame(20);
  assert.equal(heard.length, 2);
  assert.ok(scene.villagers.every(v => v.work.wait * 1000 >= ms + captionDuration(heard[1])));
  chatter.frame(4000);
  assert.equal(heard.length, 2);
});

test('走远、打开小窗或村民走开时，余下的接话取消', () => {
  const interruptions = [
    s => {
      s.player.tile.x = 40;
    },
    s => {
      s.deps.shell.paused = () => true;
    },
    s => {
      s.villagers[0].path.push({ x: 4, y: 0 });
    },
  ];
  for (const interrupt of interruptions) {
    const { heard, chatter, scene } = chatterScene();
    chatter.frame(20_000);
    interrupt(scene);
    chatter.frame(5000);
    assert.equal(heard.length, 1);
  }
});

test('外壳状态和输入意图：一个听众出错，别的照常收到；没人接错时通知完再抛出', () => {
  const errors = [];
  const shell = createShellState({ onError: (e, where) => errors.push([e.message, where]) });
  const seen = [];
  shell.subscribe(() => {
    throw new Error('面板坏了');
  });
  shell.subscribe(state => seen.push(state.tool));
  shell.set({ tool: 'can' });
  assert.deepEqual(seen, ['can']);
  assert.deepEqual(errors, [['面板坏了', 'shell']]);

  const intents = createIntents({ onError: (e, where) => errors.push([e.message, where]) });
  const acted = [];
  intents.on('act', () => {
    throw new Error('世界坏了');
  });
  intents.on('act', () => acted.push(1));
  intents.emit('act');
  assert.deepEqual(acted, [1]);
  assert.deepEqual(errors.at(-1), ['世界坏了', 'intent:act']);

  const loud = createShellState();
  const after = [];
  loud.subscribe(() => {
    throw new Error('没人接');
  });
  loud.subscribe(() => after.push(1));
  assert.throws(() => loud.set({ tool: 'can' }), /没人接/);
  assert.deepEqual(after, [1], '抛出之前，别的听众已经收到了');
});

test('意图：几个设备同时报方向，取最用力的那个；长度不超过 1', () => {
  const intents = createIntents();
  assert.deepEqual(intents.move(), { x: 0, y: 0 });
  intents.setMove('keys', 1, 0);
  intents.setMove('stick', 0.3, 0.2);
  assert.deepEqual(intents.move(), { x: 1, y: 0 });
  intents.setMove('keys', 1, 1);
  assert.ok(Math.abs(Math.hypot(intents.move().x, intents.move().y) - 1) < 1e-9);
  intents.setMove('keys', 0, 0);
  assert.deepEqual(intents.move(), { x: 0.3, y: 0.2 });
  intents.release();
  assert.deepEqual(intents.move(), { x: 0, y: 0 });
});

test('意图：一次性的意图可以订阅和取消，不认识的意图会报错', () => {
  const intents = createIntents();
  const seen = [];
  const off = intents.on('tap', p => seen.push(p));
  intents.emit('tap', { x: 3, y: 4 });
  off();
  intents.emit('tap', { x: 5, y: 6 });
  assert.deepEqual(seen, [{ x: 3, y: 4 }]);
  assert.throws(() => intents.emit('jump'), /不认识的意图/);
});

test('外壳状态：有变化才通知；有小窗就算暂停；工具可以循环切换', () => {
  const shell = createShellState();
  let calls = 0;
  shell.subscribe(() => calls++);
  shell.set({ tool: 'hoe' });
  assert.equal(calls, 0, '没变化不通知');
  shell.set({ tool: 'can' });
  assert.equal(calls, 1);
  assert.equal(shell.paused(), false);
  shell.set({ modal: { kind: 'sleep' } });
  assert.equal(shell.paused(), true);
  // 徒手仍用于自动采收，手动切换只在三件底栏工具之间循环。
  shell.stepTool(1);
  assert.equal(shell.get().tool, 'hoe');
  shell.stepTool(-1);
  assert.equal(shell.get().tool, 'can');
  shell.stepTool(-1);
  assert.equal(shell.get().tool, 'seed');
});

test('寻路：绕开挡路的东西；走不到返回 null；起点就是终点返回空', () => {
  const map = MAPS.yard;
  const walk = (x, y) => walkable(map, x, y);
  const path = findPath(walk, { x: 8, y: 11 }, { x: 8, y: 18 });
  assert.ok(path.length >= 7);
  assert.deepEqual(path.at(-1), { x: 8, y: 18 });
  assert.ok(
    path.every(p => walk(p.x, p.y)),
    '路上每一格都能走',
  );
  path.reduce((a, b) => (assert.equal(Math.abs(a.x - b.x) + Math.abs(a.y - b.y), 1), b), {
    x: 8,
    y: 11,
  });
  assert.deepEqual(findPath(walk, { x: 8, y: 11 }, { x: 8, y: 11 }), []);
  assert.equal(findPath(walk, { x: 8, y: 11 }, { x: 40, y: 3 }), null, '水里走不到');
});

test('站位：要对一格做事，站到它旁边最近的能走的格子，面朝它', () => {
  const walk = (x, y) => walkable(MAPS.yard, x, y);
  const well = standBeside(walk, { x: 20, y: 17 }, { x: 18, y: 18 });
  assert.ok(well && walk(well.x, well.y));
  assert.deepEqual(facing(well.x, well.y, well.dir), { x: 18, y: 18 });
});

test('自动农具：先锄、润土、下种、看地，成熟时优先采收', () => {
  const g = newGame();
  const spot = { x: 6, y: 19, at: { x: 6, y: 18, dir: 'down' } };
  const tool = () => fieldTool(g.ask('farm.detail', spot.x, spot.y));
  assert.equal(tool(), 'hoe');
  must(g, 'farm.till', spot);
  assert.equal(tool(), 'can');
  must(g, 'farm.water', spot);
  assert.equal(tool(), 'seed');
  must(g, 'farm.sow', spot);
  assert.equal(tool(), null);
  assert.equal(fieldTool({ crop: 'qingcai', water: 0, age: 3 }), 'hand');
});

test('自动印章：收和浇优先，有草先拔，天黑才能捉虫', () => {
  const plot = {
    crop: 'qingcai',
    age: 1,
    wet: true,
    needsWater: true,
    weeds: true,
    bugs: true,
    options: [{ kind: 'bugs', reason: '晚上打着灯再捉' }],
  };
  assert.equal(fieldTool({ ...plot, age: 3 }), 'hand');
  assert.equal(fieldTool(plot), 'can');
  plot.needsWater = false;
  assert.equal(fieldTool(plot), 'weed');
  plot.weeds = false;
  assert.equal(fieldTool(plot), null);
  plot.options[0].reason = null;
  assert.equal(fieldTool(plot), 'bugs');
});

test('草虫印章显示护理拒绝理由，体力不足时光标不能做', () => {
  const soil = { crop: 'qingcai', age: 1, weeds: true, bugs: true };
  const crop = {
    ...soil,
    options: [
      { kind: 'weed', reason: null },
      { kind: 'bugs', reason: null },
    ],
  };
  const target = { kind: 'plot', x: 6, y: 19 };
  let energy = 0;
  const scene = {
    map: MAPS.yard,
    deps: {
      shell: createShellState(),
      game: {
        ask(query, tool) {
          if (query === 'farm.detail') return crop;
          if (query === 'hero') return { energy };
          assert.equal(query, 'action.cost');
          return { label: tool === 'weed' ? '拔草' : '捉虫', value: 2, parts: [] };
        },
      },
    },
  };
  for (const tool of ['weed', 'bugs']) {
    crop.weeds = tool === 'weed';
    assert.deepEqual(
      [hintFor(scene, target).ok, hintFor(scene, target).text],
      [false, ENERGY_LINES.tired],
    );
  }
  crop.weeds = true;
  energy = 2;
  assert.equal(hintFor(scene, target).ok, true);
  crop.options[0].reason = '没有杂草';
  const hint = hintFor(scene, target);
  assert.deepEqual([hint.ok, hint.text], [false, '没有杂草']);
});

test('小工具：格子换算、朝向、天色', () => {
  assert.deepEqual(tileOf(40, 31), { x: 2, y: 1 });
  assert.equal(dirTo({ x: 1, y: 1 }, { x: 4, y: 2 }), 'right');
  assert.equal(dirTo({ x: 1, y: 1 }, { x: 1, y: 0 }), 'up');
  assert.equal(skyTint(12 * 60), '#ffffff');
  assert.notEqual(skyTint(6 * 60), '#ffffff');
  assert.match(skyTint(23 * 60), /^#[0-9a-f]{6}$/);
});

test('镜头：一屏看得见一个地方的样子；屋外看不出地图边，屋里小就摆正中', () => {
  const sees = (w, h, map) => {
    const { zoom } = fitView(w, h, map);
    return [w / zoom / 16, h / zoom / 16];
  };
  // 桌面 1280×720：二十多格宽、十五格高（原来只有 20×11）
  const [w, h] = sees(1280, 720, MAPS.tea);
  assert.ok(w >= 22 && h >= 13, `${w}×${h}`);
  // 屋外：不管窗口多宽，看到的都不超出地图
  for (const [sw, sh] of [
    [1280, 720],
    [1024, 768],
    [844, 390],
    [3440, 1440],
    [1920, 970],
  ])
    for (const map of Object.values(MAPS).filter(m => !m.indoor)) {
      const { bounds } = fitView(sw, sh, map);
      assert.deepEqual(bounds, [0, 0, map.width * 16, map.height * 16], `${map.id} ${sw}×${sh}`);
    }
  // 屋里：看得比屋子宽时，屋子在正中，两边留的一样多
  const room = MAPS.cottage;
  const { zoom, bounds } = fitView(1280, 720, room);
  const view = Math.ceil(1280 / zoom);
  assert.ok(view > room.width * 16);
  assert.equal(bounds[0], Math.floor((room.width * 16 - view) / 2));
  assert.equal(bounds[2], view);
});

test('村民进出：去别处走到路上第一块路牌，回家走回自家门口，没处可去时是最近的路牌', () => {
  // 阿满从小院去茶摊：走到通往茶摊的那块路牌
  const toTea = exitToward(MAPS.yard, 'tea', 'aman', { x: 20, y: 20 });
  assert.deepEqual(toTea, { x: 42, y: 14 });
  assert.ok(walkable(MAPS.yard, toTea.x, toTea.y), '路牌那一格走得到');
  // 桂嫂回家：小院里有她家的门，走到门口
  assert.deepEqual(exitToward(MAPS.yard, null, 'gui', { x: 30, y: 12 }), { x: 30, y: 10 });
  // 茶摊上没有阿满的家：走到最近的路牌；每张图上的出口都是走得到的格子
  for (const map of Object.values(MAPS)) {
    const out = exitToward(map, null, 'aman', { x: 10, y: 10 });
    assert.ok(out && walkable(map, out.x, out.y), map.id);
  }
});

test('外壳共用的话：体力价钱、地里要不要照料、按设备说怎么做', async () => {
  const { costText, careNote, doWord } = await import('../../src/shell/words.js');
  assert.equal(costText({ value: 4, parts: [] }), '体力 4');
  const parts = [
    { label: '饿着', delta: 1 },
    { label: '清早', delta: -1 },
  ];
  assert.equal(costText({ value: 4, parts }), '体力 4（饿着+1、清早−1）');
  assert.equal(careNote(null), '');
  assert.equal(careNote({ weeds: false, bugs: false }), '');
  assert.equal(careNote({ weeds: true, bugs: false }), '长了草');
  assert.equal(careNote({ weeds: true, bugs: true }), '长了草，也生了虫');
  assert.notEqual(doWord(true), doWord(false));
});

test('摇杆手感：死区里不动；一推就走、推到六成是全速；方向不跳；拖出圈外圈跟着走', async () => {
  const { stickState, STICK } = await import('../../src/shell/stick.js');
  const o = { x: 100, y: 100 };
  const speed = s => Math.hypot(s.move.x, s.move.y);
  assert.equal(speed(stickState(o, { x: 105, y: 100 })), 0, '离按下的地方很近：当作没推');
  const slight = stickState(o, { x: 100 + STICK.radius * 0.2, y: 100 });
  assert.ok(speed(slight) >= 0.35 && speed(slight) < 0.5, '推一点就开始走');
  assert.ok(Math.abs(speed(stickState(o, { x: 100, y: 100 + STICK.radius * 0.7 })) - 1) < 1e-9);
  // 斜着推一点点：两个方向都还在（原来按 x、y 各去一段，斜推时一个方向会突然归零）
  const diag = stickState(o, { x: 100 + 14, y: 100 + 9 });
  assert.ok(diag.move.x > 0 && diag.move.y > 0);
  // 拖出圈外：圈心挪过去，手指正好在圈边上；往回一拉立刻转向
  const far = stickState(o, { x: 100 + STICK.radius * 3, y: 100 });
  assert.equal(far.origin.x, 100 + STICK.radius * 2);
  assert.ok(stickState(far.origin, { x: far.origin.x - 30, y: 100 }).move.x < 0);
});

test('落脚单：来历首尾相接，每页家传三种都能选，自己的性子不能和家里同一对', () => {
  assert.ok(createGame().dispatch('origin.settle', FIRST_SHEET).ok);
  const first = startSheet();
  let s = first;
  for (const [id, page] of Object.entries(ORIGINS)) {
    assert.equal(s.origin, id);
    assert.equal(cycleSheet(cycleSheet(s, 1), -1).origin, id);
    for (const { temper } of page.families) {
      const chosen = pickTemper(s, 'family', temper);
      assert.equal(chosen.family, temper);
      assert.notEqual(TEMPERS[chosen.own].pair, TEMPERS[temper].pair);
      for (const [own, info] of Object.entries(TEMPERS)) {
        const blocked = info.pair === TEMPERS[temper].pair;
        assert.equal(locked(chosen, own), blocked);
        const next = pickTemper(chosen, 'own', own);
        if (blocked) assert.deepEqual(next, chosen);
        else assert.equal(next.own, own);
      }
      const g = createGame({ seed: 3, debug: process.env.DAO_STRICT === '1' });
      assert.ok(g.dispatch('origin.settle', chosen).ok, JSON.stringify(chosen));
    }
    s = cycleSheet(s, 1);
  }
  assert.equal(s.origin, first.origin);
});

test('面前地块一句话，成熟、停长和水分先于虫草', () => {
  const p = { name: '黄瓜', crop: 'cucumber', soil: 'moist', daysLeft: 2 };
  for (const [extra, text] of [
    [{ ripe: true, paused: 'season' }, '能收了'],
    [{ paused: 'season', soil: 'dry' }, '过季停着'],
    [{ soil: 'soggy' }, '积水，泡着不长'],
    [{ soil: 'dry' }, '干了，不长'],
    [{ soil: 'thirsty', weeds: true }, '该浇了'],
    [{ weeds: true, bugs: true }, '长了草'],
    [{ bugs: true }, '有虫'],
    [{}, '再长 2 日'],
  ])
    assert.equal(plotWords({ ...p, ...extra }), '黄瓜 · ' + text);
  assert.equal(plotWords({ crop: null, soil: 'dry' }), '锄好的地 · 先浇水');
  assert.equal(plotWords({ crop: null, soil: 'moist' }), '锄好的地 · 能播种');
  assert.ok(plotWords({ ...p, name: '霜打豌豆苗', soil: 'soggy' }).length <= 12);
});

test('左上角地里一行：全零返回空串，其余按能收>积水>停长>该浇>干拼接', async () => {
  const { FIELD_OVERVIEW, fieldOverviewText } = await import('../../src/shell/words.js');
  assert.equal(FIELD_OVERVIEW.label, '地里');
  assert.equal(fieldOverviewText(null), '');
  assert.equal(fieldOverviewText({ ripe: 0, thirsty: 0, soggy: 0, dry: 0, paused: 0 }), '');
  assert.equal(
    fieldOverviewText({ ripe: 2, soggy: 1, thirsty: 3, dry: 0, paused: 4 }),
    '能收 2 · 积水 1 · 停长 4 · 该浇 3',
  );
  assert.equal(
    fieldOverviewText({ ripe: 0, soggy: 0, thirsty: 2, dry: 1, paused: 0 }, true),
    '地里：该浇 2 · 干 1',
  );
});

test('自动选种优先上次选的，再挑当季来得及的', () => {
  const last = { seed: 'last', n: 1, canSow: true };
  const late = { seed: 'late', n: 1, canSow: true };
  const ready = { seed: 'ready', n: 1, canSow: true, inTime: true };
  const rows = [late, ready, last];
  assert.equal(selectSeed(rows, { seed: 'last' }), last);
  assert.equal(selectSeed(rows, {}), ready);
  assert.equal(selectSeed([late], {}), undefined);
});

test('小条说明能种、季末和不能种', () => {
  assert.equal(seedLabel({ canSow: true, inTime: true, days: 4 }, 1), '当季 · 4 日长成');
  assert.equal(
    seedLabel({ canSow: true, inTime: false, seasons: [1, 2] }, 1),
    '来不及长成，入冬就停',
  );
  assert.equal(seedLabel({ canSow: false, why: '还有六天' }, 1), '还有六天');
});

test('无合适种子时给出当季可种的菜，并在铺子使用规则给的生长窗口', () => {
  const seeds = [{ crop: 'cucumber', seasons: [1], days: 4, room: 2, inTime: false }];
  assert.match(noSeed(seeds, { season: 1, seasonName: '夏' }), /黄瓜.*杂货铺/);
  assert.deepEqual(seedNotes(seeds[0], 1), ['能种：夏 · 4 日长成', '这季只剩 2 天，来不及长成']);
  assert.deepEqual(seedNotes({ ...seeds[0], room: 9, inTime: true }, 1), [
    '能种：夏 · 4 日长成',
    '这季还剩 9 天，来得及',
  ]);
});
