// L2-58 活的盼头（#255）：种类表完整性、一桩结束按期起下一桩、#88 性情与处境对比、
// 进度只在真事发生时涨（含玩家 50% 封顶与送礼每桩只认一次）、全村上下限、揭晓日与见闻、同种子复现。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../src/port/game.js';
import { newGame, must, wait } from '../helpers.js';
import { ON_MAP, PEOPLE } from '../../src/content/people.js';
import { giftable } from '../../src/content/pantry.js';
import {
  HOPES,
  HOPE_LIFE,
  HOPE_THINGS,
  HOPE_KINDS,
  FEAST_GIFTS,
  FEAST_TASKS,
  MAKEUP_REASONS,
} from '../../src/content/hopes.js';
import { FEASTS } from '../../src/content/almanac.js';
import { SCENES } from '../../src/content/scenes.js';
import { isFairDay } from '../../src/content/calendar.js';
import { feastOn } from '../../src/sim/plugins/almanac.js';
import { pickNextHope, hopeText, toneOf } from '../../src/sim/hopes-logic.js';

const SHEET = { origin: 'inn-cook', family: 'calm', own: 'stingy' };
const fresh = (seed = 1) => {
  const g = newGame(seed);
  must(g, 'origin.settle', SHEET);
  return g;
};
const staged = (g, change) => {
  const save = structuredClone(g.save());
  change(save.state.world);
  return createGame({ saved: save, debug: process.env.DAO_STRICT === '1' });
};
const sleepTo = (g, day) => {
  while (g.ask('clock').day < day) must(g, 'sleep');
  return g;
};

test('种类表与物件表：每种至少两位村民能起，礼物皆可送且不含石头草木，话风随性情区分', () => {
  const FORBIDDEN = new Set(['pebble', 'straw', 'pinecone', 'moss']);
  for (const id of ON_MAP) {
    assert.ok(HOPES[id].brief, `${id} 缺短说法`);
    assert.ok(HOPES[id].gifts.length <= 2);
    for (const item of HOPES[id].gifts) {
      assert.ok(giftable(item), `${id} 礼 ${item} 不可送`);
      assert.ok(!FORBIDDEN.has(item));
    }
  }
  for (const [tid, t] of Object.entries(HOPE_THINGS)) {
    assert.ok(t.gifts.length >= 1 && t.gifts.length <= 2, `${tid} 对口礼数量`);
    for (const item of t.gifts) {
      assert.ok(giftable(item), `${tid} 礼 ${item} 不可送`);
      assert.ok(!FORBIDDEN.has(item), `${tid} 含禁物 ${item}`);
    }
    if (t.cat === 'craft' || t.cat === 'weave' || t.cat === 'tool' || t.cat === 'fish') {
      const sample = hopeText('qiao', {
        kind: 'fame',
        params: { thing: tid, day: 10, place: 'market' },
      });
      assert.doesNotMatch(sample.done.story, /尝过|火候/);
      assert.doesNotMatch(sample.stages[2].join(''), /摆上出来|搬出出来/);
      if (t.cat === 'weave') assert.doesNotMatch(sample.done.story, /笔法/);
    }
  }
  // fame want 与 feastPrep 具象任务
  const fameSample = hopeText('qiao', {
    kind: 'fame',
    params: { thing: 'calligraphy', day: 21, place: 'river' },
  });
  assert.equal(fameSample.want, '在端午把自家的端正字幅挂到渡口去，挣个好名声');
  for (const fid of Object.keys(FEASTS)) assert.ok(FEAST_TASKS[fid], `${fid} 缺节令具体事项`);
  assert.match(
    hopeText('gui', { kind: 'feastPrep', params: { feast: 'duanwu', day: 21, place: 'river' } })
      .want,
    /包粽子/,
  );
  // 排除钱债缘由
  for (const debtWhy of ['welshed', 'overdue', 'refused', 'dunned']) {
    assert.equal(
      Object.hasOwn(MAKEUP_REASONS, debtWhy),
      false,
      `${debtWhy} 不该出现在 MAKEUP_REASONS`,
    );
  }
  for (const [fid, list] of Object.entries(FEAST_GIFTS)) {
    for (const item of list) assert.ok(giftable(item), `${fid} 节礼 ${item} 不可送`);
  }
  // 至少两位村民可能起每一种（在合理处境下用 pickNextHope 验证）
  for (const kind of Object.keys(HOPE_KINDS)) {
    const pickedBy = [];
    for (const id of ON_MAP) {
      const g = staged(fresh(3), w => {
        w.clock.day = 25;
        w.hopes[id].state = 'done';
        w.hopes[id].kind = 'custom';
        w.hopes[id].round = 1;
        w.hopes[id].at = 15;
        w.purses.houses[id].coins = 80;
        w.purses.houses[id].fortune = kind === 'mend' ? -1 : 1;
        w.persona[id].stress = kind === 'rest' ? 40 : 0;
        if (kind === 'makeUp')
          w.opinion.notes.push({
            from: id,
            to: id === 'shi' ? 'aman' : 'shi',
            why: 'outburst',
            n: -15,
            until: 90,
          });
      });
      const w = g.save().state.world;
      const pick = pickNextHope(w, id, {
        persona: { get: (ww, x) => ww.persona[x] },
        purse: {
          houseOf: x => x,
          fortune: (ww, h) => ww.purses.houses[h].fortune,
          coins: (ww, h) => ww.purses.houses[h].coins,
          short: (ww, h) => ww.purses.houses[h].short,
        },
        opinion: { of: () => ({ value: -20 }) },
      });
      if (pick) pickedBy.push(id);
    }
    assert.ok(pickedBy.length >= 2, `${kind} 至少两位村民可起`);
  }
  // 石伯与阿满说话风格不同
  assert.notEqual(
    toneOf(['diligent', 'honest', 'stingy']),
    toneOf(['gregarious', 'honest', 'hasty']),
  );
  const shiSay = hopeText('shi', { kind: 'gear', params: { thing: 'hoe' } }, [
    'diligent',
    'honest',
    'stingy',
  ]).stages[0][1];
  const amanSay = hopeText('aman', { kind: 'gear', params: { thing: 'cart' } }, [
    'gregarious',
    'honest',
    'hasty',
  ]).stages[0][1];
  assert.notEqual(
    shiSay.replace('石伯', '').replace('新铁锄', ''),
    amanSay.replace('阿满', '').replace('包铁车轮', ''),
  );
});

test('生命周期与全村上下限：一桩结束隔 7–14 天起下一桩、不连重、守住 2–4 桩且 hope.* 只在第一桩触发', () => {
  let g = fresh(7);
  const started = [];
  g.on('hope.started', f => started.push(f.data));
  for (let d = 1; d <= 90; d++) {
    must(g, 'sleep');
    const day = g.ask('clock').day;
    const active = g.ask('hopes').filter(h => h.state === 'saving');
    if (day >= 6) {
      assert.ok(
        active.length >= HOPE_LIFE.minActive && active.length <= HOPE_LIFE.maxActive,
        `第 ${day} 天进行中 ${active.length} 桩越界`,
      );
    }
    const w = g.save().state.world;
    const byRev = new Map();
    for (const id of ON_MAP) {
      const rev = w.hopes[id].state === 'saving' && w.hopes[id].params.day;
      if (rev) byRev.set(rev, (byRev.get(rev) || 0) + 1);
    }
    for (const [rev, cnt] of byRev)
      assert.ok(cnt <= HOPE_LIFE.maxPerRevealDay, `揭晓日 ${rev} 有 ${cnt} 人`);
  }
  assert.ok(
    started.some(x => x.round >= 2),
    '90 天内起过第 2 桩',
  );
  assert.ok(
    started.filter(x => x.round >= 2).every(x => Array.isArray(x.why) && x.kind !== 'custom'),
    '第 2 桩起带缘由 why 且非手写',
  );
  // 不连续重复同一非手写种类
  for (const id of ON_MAP) {
    const seq = started.filter(x => x.who === id).map(x => x.kind);
    for (let i = 1; i < seq.length; i++)
      if (seq[i - 1] !== 'custom') assert.notEqual(seq[i], seq[i - 1], `${id} 连续重复 ${seq[i]}`);
  }
  // 第 2 桩升段不触发 scenes.js 的 hope.* 局面
  let round2 = staged(fresh(9), w => {
    w.clock.day = 30;
    w.scenes.done = {};
    w.hopes.shi = {
      ...w.hopes.shi,
      state: 'saving',
      kind: 'gear',
      params: { thing: 'hoe' },
      round: 2,
      n: 30,
      stage: 0,
      since: 25,
    };
  });
  must(round2, 'sleep');
  assert.equal(
    round2.ask('scenes').some(s => s.id === 'hope.shi'),
    false,
  );
});

test('性情与处境对比：同处境不同性情、同人不同处境所起种类不同；makeUp 只认真实负向缘由', () => {
  // 对比 1：同一清白平稳处境下，云姑（怕生多心）与桂嫂（热络大方要强）倾向不同
  const base = staged(fresh(12), w => {
    w.clock.day = 30;
    for (const id of ['yun', 'gui']) {
      w.hopes[id] = {
        ...w.hopes[id],
        state: 'done',
        kind: 'custom',
        round: 1,
        at: 18,
      };
      w.purses.houses[id].coins = 60;
      w.purses.houses[id].fortune = 1;
      w.persona[id].stress = 20;
    }
  });
  const w1 = base.save().state.world;
  const api1 = {
    persona: { get: (w, id) => w.persona[id] },
    purse: {
      houseOf: id => id,
      fortune: (w, h) => w.purses.houses[h].fortune,
      coins: (w, h) => w.purses.houses[h].coins,
      short: (w, h) => w.purses.houses[h].short,
    },
    opinion: { of: () => ({ value: 0 }) },
  };
  const yunPick = pickNextHope(w1, 'yun', api1);
  const guiPick = pickNextHope(w1, 'gui', api1);
  assert.notEqual(yunPick.kind, guiPick.kind, '不同性情起的种类不同');

  // 对比 2：同一人（老周）顺境 vs 刚遇大开销且有非钱债的负向缘由
  const zhouGood = staged(fresh(15), w => {
    w.clock.day = 30;
    w.hopes.zhou = { ...w.hopes.zhou, state: 'done', kind: 'custom', round: 1, at: 18 };
    w.purses.houses.zhou = { coins: 90, fortune: 2, short: null };
    w.persona.zhou.stress = 0;
  });
  const zhouBad = staged(fresh(15), w => {
    w.clock.day = 30;
    w.hopes.zhou = { ...w.hopes.zhou, state: 'done', kind: 'custom', round: 1, at: 18 };
    w.purses.houses.zhou = { coins: 5, fortune: -2, short: { id: 'hullLeak', n: 30, day: 29 } };
    w.purses.spent.push({ house: 'zhou', id: 'hullLeak', day: 29, n: 45 });
    w.persona.zhou.stress = 35;
    w.opinion.notes.push({ from: 'zhou', to: 'qiao', why: 'outburst', n: -15, until: 90 });
  });
  const pGood = pickNextHope(zhouGood.save().state.world, 'zhou', api1);
  const pBad = pickNextHope(zhouBad.save().state.world, 'zhou', api1);
  assert.notEqual(pGood.kind, pBad.kind, '同一人顺境与逆境起的种类不同');

  // 只有低好感但没有 WHY 负向记录、或只有钱债负向记录时，绝对不能起 makeUp
  const noReason = staged(fresh(15), w => {
    w.clock.day = 30;
    w.hopes.zhou = { ...w.hopes.zhou, state: 'done', kind: 'custom', round: 1, at: 18 };
    w.opinion.notes = [
      { from: 'zhou', to: 'aman', why: 'welshed', n: -15, until: 90 },
      { from: 'zhou', to: 'qiao', why: 'overdue', n: -10, until: 90 },
    ];
  });
  assert.equal(
    pickNextHope(noReason.save().state.world, 'zhou', {
      ...api1,
      opinion: { of: () => ({ value: -50 }) },
    })?.kind === 'makeUp',
    false,
    '钱债负向缘由不得触发 makeUp',
  );
  // 有非钱债真实缘由时，makeUp 引用 {缘由}
  const hasReason = staged(fresh(15), w => {
    w.clock.day = 30;
    w.hopes.zhou = { ...w.hopes.zhou, state: 'done', kind: 'custom', round: 1, at: 18 };
    w.opinion.notes.push({ from: 'zhou', to: 'aman', why: 'outburst', n: -15, until: 90 });
    w.purses.houses.zhou.coins = 5;
    w.purses.houses.zhou.fortune = -2;
  });
  const mk = pickNextHope(hasReason.save().state.world, 'zhou', {
    ...api1,
    opinion: { of: () => ({ value: -40 }) },
  });
  if (mk?.kind === 'makeUp') {
    assert.equal(mk.params.why, 'outburst');
    const txt = hopeText('zhou', { kind: 'makeUp', params: mk.params }, [
      'calm',
      'content',
      'trusting',
    ]);
    assert.match(txt.stages[0][1], /冲人发过火/);
  }
  // 物件季节筛查：春天可出头茬茶但无新米饭；秋社以后可出新米饭但无头茬茶
  const springThings = new Set();
  const autumnThings = new Set();
  for (let d = 20; d <= 30; d++) {
    const gSpr = staged(fresh(d), w => {
      w.clock.day = 5;
      w.hopes.yun = { ...w.hopes.yun, state: 'done', kind: 'custom', round: 1, at: 1 };
      w.hopes.shi = { ...w.hopes.shi, state: 'done', kind: 'custom', round: 1, at: 1 };
      w.purses.houses.yun.fortune = 2;
      w.purses.houses.shi.fortune = 2;
    });
    const spYun = pickNextHope(gSpr.save().state.world, 'yun', api1);
    const spShi = pickNextHope(gSpr.save().state.world, 'shi', api1);
    if (spYun?.params?.thing) springThings.add(spYun.params.thing);
    if (spShi?.params?.thing) springThings.add(spShi.params.thing);

    const gAut = staged(fresh(d), w => {
      w.clock.day = 40;
      w.hopes.yun = { ...w.hopes.yun, state: 'done', kind: 'custom', round: 1, at: 20 };
      w.hopes.shi = { ...w.hopes.shi, state: 'done', kind: 'custom', round: 1, at: 20 };
      w.purses.houses.yun.fortune = 2;
      w.purses.houses.shi.fortune = 2;
    });
    const auYun = pickNextHope(gAut.save().state.world, 'yun', api1);
    const auShi = pickNextHope(gAut.save().state.world, 'shi', api1);
    if (auYun?.params?.thing) autumnThings.add(auYun.params.thing);
    if (auShi?.params?.thing) autumnThings.add(auShi.params.thing);
  }
  assert.equal(springThings.has('rice'), false, '春天不应挑出新米饭');
  assert.equal(autumnThings.has('tea'), false, '秋天不应挑出头茬茶');
});

test('进度真事驱动、玩家 50% 上限、送礼每桩只认一次，以及揭晓日成败进见闻', () => {
  // 1. 没有列出的真事时（如 gear 碰到年景 -1 且当日没做动作），不会白涨分
  let g = staged(fresh(4), w => {
    w.clock.day = 20;
    w.purses.houses.shi = { coins: 50, fortune: -1, short: null };
    w.hopes.shi = {
      ...w.hopes.shi,
      state: 'saving',
      kind: 'gear',
      params: { thing: 'hoe' },
      round: 2,
      n: 10,
      stage: 0,
      since: 18,
      playerN: 0,
      gifted: false,
      capDay: 20,
      caps: {},
    };
  });
  must(g, 'sleep');
  assert.equal(g.save().state.world.hopes.shi.n, 10, '年景差且未做事时不白涨');

  // 2. 玩家送礼只认对口物件且每桩只认一次；玩家总帮衬不超过 need 的一半
  g = staged(g, w => {
    w.packs.hero.items = { tea: 4, melon: 2 };
    const p = w.people;
    Object.assign(p.hero, { map: 'yard', x: 10, y: 10, dir: 'up' });
  });
  // 摆一个在家旁边的 shi
  const shi = g.ask('residents').find(p => p.id === 'shi');
  g = staged(g, w => {
    Object.assign(w.people.hero, { map: shi.map, x: shi.x, y: shi.y + 1, dir: 'up' });
  });
  // 送非对口瓜：不加分
  must(g, 'gift', { to: 'shi', item: 'melon' });
  assert.equal(g.save().state.world.hopes.shi.n, 10);
  // 下一天送对口茶（hoe 的 gifts 含 tea）：按 gear.sources.gift 加分，再过一天再送茶不再加分
  must(g, 'sleep');
  const gearGiftN = 10 + HOPE_KINDS.gear.sources.gift;
  const shi2 = g.ask('residents').find(p => p.id === 'shi');
  g = staged(g, w => {
    Object.assign(w.people.hero, { map: shi2.map, x: shi2.x, y: shi2.y + 1, dir: 'up' });
  });
  must(g, 'gift', { to: 'shi', item: 'tea' });
  assert.equal(g.save().state.world.hopes.shi.n, gearGiftN);
  assert.equal(g.save().state.world.hopes.shi.gifted, true);
  must(g, 'sleep');
  const shi3 = g.ask('residents').find(p => p.id === 'shi');
  g = staged(g, w => {
    Object.assign(w.people.hero, { map: shi3.map, x: shi3.x, y: shi3.y + 1, dir: 'up' });
  });
  must(g, 'gift', { to: 'shi', item: 'tea' });
  assert.equal(g.save().state.world.hopes.shi.n, gearGiftN, '同一桩送礼只认一次');

  // 3. fame 揭晓日：提前攒满不提前办完，前一天发预告便条，当天判成并进见闻与口碑（不发钱）
  let fg = staged(fresh(8), w => {
    w.clock.day = 28;
    w.purses.houses.gui.coins = 50;
    w.hopes.gui = {
      ...w.hopes.gui,
      state: 'saving',
      kind: 'fame',
      params: { thing: 'pickle', day: 30, place: 'market' },
      round: 2,
      n: HOPE_KINDS.fame.need,
      stage: 2,
      told: 2,
      since: 16,
      playerN: 0,
      gifted: false,
      capDay: 28,
      caps: {},
    };
  });
  must(fg, 'sleep'); // 到第 29 天：应不提前完成，且发出明日亮相便条
  assert.equal(fg.ask('hopes').find(x => x.who === 'gui').state, 'saving');
  assert.ok(fg.ask('notes', 29).some(n => n.title.includes('明日亮相')));
  const dawn = must(fg, 'sleep'); // 到第 30 天：白天还可插手
  assert.ok(!dawn.includes('hope.done'));
  assert.equal(fg.ask('hopes').find(x => x.who === 'gui').state, 'saving');
  // 翻日也可能有各户花销；同一份档在同一晚不办成，钱也应一样。
  const noFame = staged(fg, w => {
    w.hopes.gui.n = 0;
  });
  must(noFame, 'sleep');
  const coinsBefore = noFame.save().state.world.purses.houses.gui.coins;
  const doneOut = must(fg, 'sleep'); // 第 30 天睡下时办成
  assert.ok(doneOut.includes('hope.done'));
  assert.equal(fg.ask('hopes').find(x => x.who === 'gui').state, 'done');
  assert.equal(fg.save().state.world.purses.houses.gui.coins, coinsBefore, 'fame 不凭空发钱');
  const wit = fg.save().state.world.witness.list.findLast(x => x.act === 'hopeDone');
  assert.ok(wit && wit.day === 30 && wit.brief === '把老坛腌菜做出名声');
  assert.ok(fg.save().state.world.opinion.notes.some(x => x.to === 'gui' && x.why === 'fameGood'));

  // 4. 玩家帮衬封顶在 need 一半：第一桩 shi(need=100) 连帮+送+局面推，playerN <= cap
  const shiCap = Math.floor(HOPES.shi.need * HOPE_LIFE.playerCapRate);
  let capG = staged(fresh(5), w => {
    w.clock.day = 4;
    w.hopes.shi = {
      ...w.hopes.shi,
      state: 'saving',
      kind: 'custom',
      params: {},
      round: 1,
      n: 45,
      stage: 0,
      since: 4,
      playerN: 45,
    };
    w.packs.hero.items = { tea: 2 };
  });
  const shi4 = capG.ask('residents').find(p => p.id === 'shi');
  capG = staged(capG, w => {
    Object.assign(w.people.hero, { map: shi4.map, x: shi4.x, y: shi4.y + 1, dir: 'up' });
  });
  must(capG, 'gift', { to: 'shi', item: 'tea' });
  assert.equal(capG.save().state.world.hopes.shi.playerN, shiCap);
  assert.equal(capG.save().state.world.hopes.shi.n, shiCap);

  // 5. 提前放弃：过了期限一半、进度不到两成时自己说算了、当天算没成并腾出名额
  const halfFail = staged(fresh(9), w => {
    w.clock.day = 28;
    w.hopes.shi = {
      ...w.hopes.shi,
      state: 'saving',
      kind: 'gear',
      params: { thing: 'hoe' },
      round: 2,
      n: 5,
      stage: 0,
      since: 10, // 已过 19 天 > 35/2，且 5 < 78*0.2=15.6
      capDay: 28,
      caps: {},
    };
  });
  const vexBefore = halfFail.save().state.world.persona.shi.stress;
  const abandoned = must(halfFail, 'sleep');
  assert.ok(abandoned.includes('hope.failed'));
  const wAfter = halfFail.save().state.world;
  assert.equal(wAfter.hopes.shi.state, 'failed');
  assert.ok(wAfter.persona.shi.stress > vexBefore, '提前放弃照常涨心烦');
  assert.ok(wAfter.witness.list.some(x => x.who === 'shi' && x.act === 'hopeFailed'));
});

test('同一种子、同一串命令跑两遍，盼头结果逐字节一致', () => {
  const run = () => {
    const g = fresh(19);
    sleepTo(g, 65);
    return g.save();
  };
  assert.deepEqual(run(), run());
});
