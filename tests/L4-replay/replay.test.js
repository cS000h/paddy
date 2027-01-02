// L4 回放：让一个“乱玩的玩家”按固定种子玩很多步。
//  1. 不管怎么乱玩，规则都不会抛错，世界始终通过校验（校验由内核在每条命令后做）。
//  2. 同一个种子玩两遍，结果逐字节相同（规则是确定的，所以存档可回放、问题可复现）。
//  3. 基线：固定种子的最终世界有一个指纹。规则的行为变了，指纹就变——
//     如果是有意改的，把新指纹写回 GOLDEN；如果不是，就是改坏了。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PADDY } from '../../src/content/paddy.js';
import { createGame } from '../../src/port/game.js';
import { createChaos } from '../chaos.js';
import { must, settle } from '../helpers.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fingerprint = text => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
};

/** 乱玩 steps 步。返回最终存档的文字和各种命令成功、被拒绝的次数。 */
export function randomPlay(seed, steps) {
  const game = createGame({ seed, debug: true });
  const r = rng(seed ^ 0x9e3779b9);
  const pick = list => list[Math.floor(r() * list.length)];
  const tally = {};
  const moves = [
    () => {
      const x = 6 + Math.floor(r() * 5);
      const y = 19 + Math.floor(r() * 3);
      return [
        pick(['farm.till', 'farm.sow', 'farm.water', 'farm.water', 'farm.harvest']),
        { x, y, at: { x, y: y - 1, dir: 'down' } },
      ];
    },
    () => ['farm.refill', { x: 18, y: 18, at: { x: 17, y: 18, dir: 'right' } }],
    () => {
      const to = pick(['shi', 'gui']);
      const help = game
        .ask('favor.options', to)
        .find(row => row.command === 'favor.help' && !row.reason);
      return [help ? 'favor.help' : 'talk', { to }];
    },
    () => ['gift', { to: pick(['shi', 'gui']), item: 'veg.qingcai' }],
    () => ['pack.take', { item: 'veg.qingcai', n: 'all' }],
    () => ['pack.put', { item: 'veg.qingcai', n: 1 + Math.floor(r() * 3) }],
    () => ['clock.advance', { minutes: 10 * (1 + Math.floor(r() * 6)) }],
    () => ['sleep', {}],
    () => ['person.place', { x: 8, y: 11, dir: pick(['up', 'down', 'left', 'right']) }],
  ];
  const weights = [14, 2, 2, 1, 1, 1, 3, 1, 1];
  const total = weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < steps; i++) {
    let roll = r() * total;
    const index = weights.findIndex(w => (roll -= w) < 0);
    const [type, input] = moves[index]();
    const out = game.dispatch(type, input);
    const slot = (tally[type] ||= { ok: 0, no: 0 });
    out.ok ? slot.ok++ : slot.no++;
  }
  return { text: JSON.stringify(game.save()), tally, game };
}

// 借、还、帮、传、拿（v33）：村民手头紧互借、到日子还或赖、大方的接济、茶摊上传闲话
// 浇水改为浇透，地干得更快，固定命令回放后的田地随之变化。
// 借、接济、拿、传改走打分（#88）：这一局第 16 天云姑缺 4 文，石伯肯借了，不再来你院门口开口。
// #101 加入水田状态、割稻后的见闻与粳糯收获，存档改为 v54。
// #106 新增长桌宴席及次日见闻，存档改为 v55。
// #108 过夜留下结构化的说书记录，公开风闻会给主角增加见闻。
// #68 清早便条加入地里干湿/积水/停长提示（空地不提），手记加入施肥与开沟两项目标。
// #235 过客加进日常打分、行动和见闻，存档的回放指纹随之更新。
// #238 同一轮本来要搭话时，有活且体力够就改为帮忙，仍只抽一次对象。
// #255 盼头分种类、按真事计分并办完续下一桩，存档改为 v58；调平分值并加入过半未达两成提前放弃。
// #270 落脚记录升 v59。固定乱玩和管水都未落脚，只有存档和世界的版本号变。
// #272 升 v60，增加手艺、钓鱼经验和教学状态，第四天记老周来过。乱玩、管水的随机种子没变。
// #236 过客按时换站，同图可搭话和交付，乱玩时能选的交互和最终存档随之改变。
// #241 见闻多存 why，乱玩和水口回放的存档内容随之改变。
// #254 盼头提前一天挂槽、清早锁定接进正式盼头并清槽，存档升 v62；乱玩、管水和秋社回放的存档内容随之改变。
const GOLDEN = { seed: 20261113, steps: 600, fingerprint: '93007226' };

test('乱玩 12 局、每局 400 步：每种命令都真的成功过，世界始终合法', () => {
  const seen = {};
  for (let seed = 1; seed <= 12; seed++) {
    const { tally, game } = randomPlay(seed, 400);
    for (const [type, t] of Object.entries(tally)) seen[type] = (seen[type] || 0) + t.ok;
    const hero = game.ask('hero');
    assert.ok(hero.energy >= 0 && hero.energy <= hero.energyMax);
    assert.ok(game.ask('home').coins >= 0);
  }
  for (const type of [
    'farm.till',
    'farm.sow',
    'farm.water',
    'farm.harvest',
    'farm.refill',
    'talk',
    'gift',
    'pack.take',
    'pack.put',
    'sleep',
  ])
    assert.ok(seen[type] > 0, `乱玩里 ${type} 一次都没成功，这条规则等于没测到`);
});

test('同一个种子玩两遍，结果逐字节相同', () => {
  assert.equal(randomPlay(77, 500).text, randomPlay(77, 500).text);
  assert.notEqual(randomPlay(77, 500).text, randomPlay(78, 500).text);
});

test('基线：固定种子的最终世界指纹不变', () => {
  const actual = fingerprint(randomPlay(GOLDEN.seed, GOLDEN.steps).text);
  assert.equal(
    actual,
    GOLDEN.fingerprint,
    `规则行为变了。若是有意修改，把 GOLDEN.fingerprint 改成 '${actual}'`,
  );
});

test('水口回放：种子 42 的夏秋管水有固定指纹', () => {
  const game = createGame({ seed: 42, debug: true });
  const at = { x: PADDY.gate.x - 1, y: PADDY.gate.y, dir: 'right' };
  while (game.ask('clock').day < PADDY.waterLastDay) {
    const day = game.ask('clock').day;
    if (day >= 14 && day % 3 === 0) {
      const result = game.dispatch('paddy.gate', { to: ['in', 'out', 'shut'][(day / 3) % 3], at });
      assert.ok(result.ok, result.reason);
    }
    assert.ok(game.dispatch('sleep').ok);
  }
  const actual = fingerprint(JSON.stringify(game.save()));
  assert.equal(actual, '1654d0f2', '水田管水回放指纹应保持固定：' + actual);
});

// #149 锁住秋社次日的存档，避免旧便条被后续清早覆盖后，长回放看不出差别。
// #270 旧镰来历固定认得石伯、随身多带米，与旧落脚的桂嫂、青菜不同。
// 第 40 日再试落脚仍被拒；三项新表的抽签次数不同，此后乱玩次序跟着变。
// #272 席间多了来历的看天手艺。第 16 条命令起，未学者在院边徒手捞，后面的乱玩顺序随之变化。
// #236 换站改变了赴宴前的交谈和见证，差异随存档延续到入席、天亮和后续回放。
// #241 见闻多存 why，赴宴前后和天亮的存档指纹随之改变。
// #254 盼头槽位和模型文案位进存档，赴宴前后和天亮的存档指纹随之改变。
const GOLDEN_FEAST = { atTable: 'c1f751e3', atDawn: '0c9a2a48', after: 'e52a6279' };

test('秋社点菜长回放：乱玩到秋社挑菜让菜，跨日继续走，两次存档相同', () => {
  const run = () => {
    const g = createGame({ seed: 42, debug: true });
    settle(g);
    while (g.ask('clock').day < 38) must(g, 'sleep');
    must(g, 'travel.to', { to: 'tea' });
    while (g.ask('clock').minute < 720) {
      const minute = g.ask('clock').minute;
      must(g, 'clock.advance', { minutes: Math.min(120, 720 - minute) });
    }
    const session = createChaos(42, {
      saved: g.save(),
      tryFeastPicks: true,
      keepLegacyOrder: true,
    });
    let choice;
    let atTable;
    let atDawn;
    session.game.on('day.started', ({ data }) => {
      if (data.day === 39) atDawn = fingerprint(JSON.stringify(session.game.save()));
    });
    session.game.on('feast.sat', fact => {
      if (fact.data.reactions.some(r => r.given)) {
        choice = fact.data;
        atTable = fingerprint(JSON.stringify(session.game.save()));
      }
    });
    session.run(240);
    while (session.game.ask('clock').day < 48) must(session.game, 'sleep');
    assert.ok(session.game.ask('clock').day >= 48, '必须实际走过秋社');
    assert.ok(choice && choice.eaten.length === 2, '真的选了两道，也让了一道');
    assert.deepEqual(session.errors, []);
    const saved = JSON.stringify(session.game.save());
    assert.deepEqual({ atTable, atDawn, after: fingerprint(saved) }, GOLDEN_FEAST);
    return saved;
  };
  assert.equal(run(), run());
});
