// L2 规则：院子从空到满（第 5 步，G-38）。新档院里只有桃树、灶、水缸，其余亲手添；没木墩借桂嫂家的、
// 没长凳坐屋门前石阶；堆肥箱沤肥、晾晒架晒被子；开局迎门照旧交换人；旧档院里的东西全留着。
// 一律通过端口发命令；要搭的场面从存档里摆好再读进来。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../../src/port/game.js';
import {
  newGame,
  must,
  refused,
  settle,
  near,
  stored,
  carried,
  wait,
  WORKBENCH,
} from '../helpers.js';
import { MAPS, walkable } from '../../src/content/maps/index.js';
import { YARD_FIX } from '../../src/content/yard-fix.js';
import { COMPOST, AIRING } from '../../src/content/activities.js';
import { GREET, GREET_AT } from '../../src/content/greet.js';

/** 从存档里摆一个场面再读进来（写入检查开着）。 */
function staged(g, change) {
  const save = structuredClone(g.save());
  change(save.state.world);
  return createGame({ saved: save, debug: true });
}
const GUI_BENCH = Object.freeze({ x: 29, y: 13, dir: 'up' });
const DRYING = near('yard', 'drying');
const COMPOST_BOX = near('yard', 'compost');
const STOOP = Object.freeze({ x: 9, y: 9, dir: 'up' });

test('新档院里空着：只有桃树、灶、水缸；没添的空地做不了事', () => {
  const g = newGame();
  assert.deepEqual(g.ask('yard.built'), []);
  assert.equal(refused(g, 'homestead', { id: 'split', at: WORKBENCH }), YARD_FIX.workbench.need);
  assert.equal(refused(g, 'homestead', { id: 'airQuilt', at: DRYING }), YARD_FIX.drying.need);
  // 灶和水缸开局就在：头一天做饭喝水不卡
  must(g, 'drink', { x: 12, y: 8, at: near('yard', 'vat') });
});

test('没木墩借桂嫂家的劈柴，一天一回；自家立了木墩就回去用自己的', () => {
  const g = staged(newGame(), w => (w.packs.hero.items.log = 3));
  must(g, 'homestead', { id: 'split', at: GUI_BENCH });
  assert.equal(carried(g, 'wood'), 3);
  assert.match(refused(g, 'homestead', { id: 'split', at: GUI_BENCH }), /今天借过/);
  // 一根原木自己立一块木墩
  const out = g.dispatch('yard.fix', { id: 'workbench', at: WORKBENCH });
  assert.ok(out.ok, out.reason);
  assert.equal(out.facts.find(f => f.type === 'yard.fixed').data.ok, true);
  assert.ok(g.ask('yard.built').includes('workbench'));
  must(g, 'homestead', { id: 'split', at: WORKBENCH });
  must(g, 'sleep');
  assert.match(refused(g, 'homestead', { id: 'split', at: GUI_BENCH }), /自家院里有木墩/);
});

test('没长凳先坐屋门前石阶歇脚；钉了长凳坐长凳', () => {
  const g = staged(newGame(), w => (w.people.hero.energy = 40));
  const rest = g.dispatch('homestead', { id: 'rest', at: STOOP });
  assert.ok(rest.ok, rest.reason);
  assert.match(rest.facts.find(f => f.type === 'home.worked').data.line, /石阶/);
  assert.equal(
    refused(g, 'homestead', { id: 'rest', at: near('yard', 'rest') }),
    YARD_FIX.bench.need,
  );
});

test('堆肥箱：填两把沤料，沤够日子翻出堆肥进家里', () => {
  const g = staged(newGame(), w => {
    w.yardFix.fixed.compost = 1;
    w.packs.hero.items.straw = 1;
    w.packs.hero.items.radish = 1;
  });
  assert.match(refused(g, 'homestead', { id: 'compostOut', at: COMPOST_BOX }), /空的/);
  must(g, 'homestead', { id: 'compostIn', at: COMPOST_BOX });
  assert.equal(carried(g, 'straw'), 0);
  assert.match(refused(g, 'homestead', { id: 'compostIn', at: COMPOST_BOX }), /沤着/);
  assert.match(refused(g, 'homestead', { id: 'compostOut', at: COMPOST_BOX }), /还得沤/);
  for (let i = 0; i < COMPOST.days; i++) must(g, 'sleep');
  const before = stored(g, 'compost');
  must(g, 'homestead', { id: 'compostOut', at: COMPOST_BOX });
  assert.equal(stored(g, 'compost'), before + COMPOST.give);
});

test('晾晒架：晴天白天晒被子，第二天醒来心情好；下雨、天黑晒不了', () => {
  const g = staged(newGame(), w => {
    w.yardFix.fixed.drying = 1;
    w.weather.now = 'sunny';
    w.clock.minute = 9 * 60;
  });
  const plain = staged(g, () => {});
  must(g, 'homestead', { id: 'airQuilt', at: DRYING });
  assert.match(refused(g, 'homestead', { id: 'airQuilt', at: DRYING }), /晒过/);
  must(g, 'sleep');
  must(plain, 'sleep');
  const mood = x => x.ask('body').mood;
  assert.equal(mood(g) - mood(plain), AIRING.mood, '晒过的被子睡得舒坦');
  const wet = staged(g, w => {
    w.weather.now = 'rain';
    w.clock.minute = 10 * 60;
  });
  assert.match(refused(wet, 'homestead', { id: 'airQuilt', at: DRYING }), /下着雨/);
  const late = staged(g, w => (w.clock.minute = 18 * 60));
  assert.match(refused(late, 'homestead', { id: 'airQuilt', at: DRYING }), /日头不够/);
});

test('彩头台只能挣：没赢过比鱼、稻穗不够就支不起；老周帮着支，不用材料', () => {
  const g = staged(newGame(), w => Object.assign(w.people.hero, { ...WORKBENCH }));
  const row = g.ask('yard.fix', WORKBENCH).find(r => r.id === 'platform');
  assert.equal(row.earn, true);
  assert.equal(row.help, null);
  assert.match(refused(g, 'yard.fix', { id: 'platform', at: WORKBENCH }), /还没挣到/);
  const won = staged(g, w => (w.match.wins = 1));
  must(won, 'yard.fix', { id: 'platform', at: WORKBENCH });
  assert.ok(won.ask('yard.fixes', 'yard').some(f => f.id === 'platform'));
});

test('开局迎门：跟谁有旧谁来领进院，说完站在篱笆里；手记头一件是锄地，添了头一件家什记一笔', () => {
  const g = newGame();
  const facts = must(g, 'origin.settle', {
    reason: 'oldfriend',
    keepsake: 'sickle',
    family: 'boat',
    own: 'gregarious',
    friend: 'shi',
  });
  assert.ok(facts.includes('origin.greeted'));
  const hero = g.ask('hero');
  assert.deepEqual([hero.x, hero.y], [GREET_AT.x, GREET_AT.y]);
  const other = newGame();
  const out = other.dispatch('origin.settle', {
    reason: 'keeper',
    keepsake: 'sickle',
    family: 'boat',
    own: 'gregarious',
    friend: 'gui',
  });
  const greet = out.facts.find(f => f.type === 'origin.greeted').data;
  assert.equal(greet.who, 'gui');
  assert.deepEqual(greet.lines, GREET.gui);
  for (const lines of Object.values(GREET)) for (const l of lines) assert.ok(l.length <= 32, l);
  assert.deepEqual(
    g
      .ask('guide')
      .slice(0, 5)
      .map(q => q.id),
    ['till', 'sow', 'cook', 'furnish', 'meet'],
  );
  const built = staged(g, w => (w.packs.hero.items.log = 1));
  must(built, 'yard.fix', { id: 'workbench', at: WORKBENCH });
  assert.ok(built.ask('guide').find(q => q.id === 'furnish').done);
  settle(newGame(2));
});

test('旧档升上来：院里开局就有的木墩、长凳、腌菜坛、晾晒架都算添好了', () => {
  const saved = JSON.parse(
    readFileSync(new URL('../fixtures/save-v44.json', import.meta.url), 'utf8'),
  );
  const g = createGame({ saved, debug: true });
  const built = g.ask('yard.built');
  for (const id of ['workbench', 'bench', 'pickle', 'drying']) assert.ok(built.includes(id), id);
  assert.ok(!built.includes('compost'), '堆肥箱是新东西，旧档也要自己添');
});

test('院里三条过道走得通，要添置的每样跟前都站得了人', () => {
  const map = MAPS.yard;
  const seen = new Set(['8,14']);
  const queue = [[8, 14]];
  while (queue.length) {
    const [x, y] = queue.shift();
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const k = `${x + dx},${y + dy}`;
      if (!seen.has(k) && walkable(map, x + dx, y + dy) && y + dy >= 8 && y + dy <= 14) {
        seen.add(k);
        queue.push([x + dx, y + dy]);
      }
    }
  }
  // 院门进来走得到屋门前、灶和水缸跟前、东南角鸡窝跟前
  for (const k of ['8,8', '11,8', '12,9', '15,12', '16,13'])
    assert.ok(seen.has(k), `院门走不到 ${k}`);
  for (const [kind, x, y, o] of map.objects)
    if (o?.build)
      assert.ok(
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => seen.has(`${x + dx},${y + dy}`)),
        `${kind} 跟前站不了人`,
      );
});
