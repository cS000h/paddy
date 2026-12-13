// L1-11 村民拿主意的那一套想法（#77、#88）：造档案、读处境、按项打分、顺不顺性子、挑缘由、底线、挑选，
// 和借钱按周的起伏。只核 sim/ 的 deeds.js、deed-rolls.js、lend.js 里的纯函数，不开游戏。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEEDS, DEED_ROLL } from '../../src/content/deeds.js';
import { LEDGER } from '../../src/content/debts.js';
import { ON_MAP } from '../../src/content/people.js';
import { STRESS } from '../../src/content/stress.js';
import { TEMPERS } from '../../src/content/traits.js';
import {
  KINDS,
  SITUATION,
  DEED_RULES,
  aiOf,
  profileOf,
  situationOf,
  strainOf,
  termsOf,
  judge,
  scoreOf,
  whyOf,
  choose,
} from '../../src/sim/deeds.js';
import { noOf } from '../../src/sim/deed-rolls.js';
import { lendWill, lendHow, lendWhy, weekOf } from '../../src/sim/lend.js';

// #77 搬家前的式子，原样抄在这里当对照：处境只认好感、心烦两样，各占一个写死的字段。
function oldScore(def, ai, at, jitter) {
  let n = def.base;
  for (const [k, wt] of Object.entries(def.ai || {})) n += (ai[k] || 0) * wt;
  n += (at.opinion || 0) * (def.at?.opinion || 0);
  n += (at.stress || 0) * (def.at?.stress || 0);
  n += ((at.roll ?? 0.5) * 2 - 1) * jitter;
  return Math.round(n);
}

const MOVED = ['chat', 'treat', 'withdraw'];
const ids = Object.keys(TEMPERS);
/** 没有性情、一个性情、两个性情的各种搭配。 */
const minds = [
  [],
  ...ids.map(t => [t]),
  ...ids.flatMap((t, i) => ids.slice(i + 1).map(u => [t, u])),
];

test('搬过来的三样：新式子和原来的一分不差；它们还排在最前头', () => {
  assert.deepEqual(
    Object.keys(DEEDS).slice(0, 3),
    MOVED,
    '动作的序号进了起伏的随机编号，挪了次序全村的起伏都会换',
  );
  let n = 0;
  for (const id of MOVED)
    for (const tempers of minds) {
      const ai = aiOf({ tempers }),
        who = profileOf({ tempers }, 'resident');
      for (const opinion of [-60, -7, 0, 13, 45])
        for (const stress of [0, 30, 77])
          for (const roll of [0, 0.13, 0.5, 0.731, 1]) {
            const at = { opinion, stress, roll };
            const now = scoreOf(DEEDS[id], who, at, DEED_ROLL.jitter);
            if (now !== oldScore(DEEDS[id], ai, at, DEED_ROLL.jitter))
              assert.fail(`${id}，性情 ${tempers.join('、') || '无'}，处境 ${JSON.stringify(at)}`);
            n++;
          }
    }
  assert.ok(n > 10000, `只核了 ${n} 组`);
});

/** 手写打分值的常驻档案。 */
const as = ai => ({ kind: 'resident', ai });

test('按项算：次序是基础分、性情、处境、起伏（没写 strain），各项加起来最后取整一次', () => {
  const def = { base: 3, ai: { social: 0.5, greed: -1 }, at: { stress: 2, opinion: 0.5 } };
  const at = { opinion: 8, stress: 1, roll: 0.75 };
  const terms = termsOf(def, as({ social: 10, greed: 4 }), at, 12);
  assert.deepEqual(terms, [
    { key: 'base', n: 3 },
    { key: 'ai.social', n: 5 },
    { key: 'ai.greed', n: -4 },
    { key: 'at.stress', n: 2 },
    { key: 'at.opinion', n: 4 },
    { key: 'roll', n: 6 },
  ]);
  assert.equal(scoreOf(def, as({ social: 10, greed: 4 }), at, 12), 16);
  // 两项各 0.5：先加后取整是 1，各自取整再加会变成 2
  const half = { base: 0, ai: { social: 0.5 }, at: { opinion: 0.5 } };
  assert.equal(scoreOf(half, as({ social: 1 }), { opinion: 1, roll: 0.5 }, 12), 1);
  // 权重没写的处境不算一项；没给起伏按 0.5 算，就是不起不伏
  const quiet = termsOf(DEEDS.withdraw, as({}), { opinion: 50, stress: 10 }, 12);
  assert.ok(!quiet.some(t => t.key === 'at.opinion'));
  assert.equal(quiet.at(-1).n, 0);
});

test('处境：动作只用登记过的名字；自己做的事好感算 0，心烦读此刻的', () => {
  for (const [id, def] of Object.entries(DEEDS))
    for (const k of Object.keys(def.at || {}))
      assert.ok(k in SITUATION, `${id} 的 at 用了没登记的处境 ${k}`);
  const api = {
    opinion: { of: (w, a, b) => ({ value: a === 'gui' && b === 'shi' ? 17 : -3 }) },
    persona: { get: (w, a) => ({ stress: a === 'gui' ? 42 : 5 }) },
    // 桂嫂家 30 文、还差 4 文；云姑家还差 8 文；石伯家不缺；你没有户
    purse: {
      houseOf: id => (id === 'hero' ? null : id),
      coins: (w, house) => (house === 'gui' ? 30 : 9),
      short: (w, house) => ({ gui: { n: 4 }, yun: { n: 8 } })[house] || null,
    },
    witness: { untold: (w, a, b) => (a === 'gui' && b === 'shi' ? 2 : 0) },
  };
  const read = situationOf({}, 'gui', 'shi', api);
  assert.deepEqual(
    Object.keys(read).sort(),
    Object.keys(SITUATION).sort(),
    '读出来的正好是登记的那几样',
  );
  assert.deepEqual(read, { opinion: 17, stress: 42, coins: 30, short: 4, needy: 0, secrets: 2 });
  assert.equal(situationOf({}, 'gui', 'yun', api).needy, 8, '对方那户还差几文');
  assert.equal(situationOf({}, 'gui', 'hero', api).needy, 0, '你没有户，算不缺');
  assert.equal(situationOf({}, 'shi', 'yun', api).short, 0, '自家不缺是 0');
  const alone = {
    ...api,
    opinion: { of: () => assert.fail('自己做的事不该去问好感') },
    witness: { untold: () => assert.fail('自己做的事不该去数秘密') },
  };
  assert.deepEqual(situationOf({}, 'gui', null, alone), {
    opinion: 0,
    stress: 42,
    coins: 30,
    short: 4,
    needy: 0,
    secrets: 0,
  });
  // 打分时只读这件事用得上的几样，别的服务不去问
  const only = { persona: { get: () => ({ stress: 7 }) } };
  assert.deepEqual(situationOf({}, 'gui', 'shi', only, ['stress']), { stress: 7 });
});

test('打分只认档案：档案里只有身份标签和性情，不带名字；换个身份标签也不改分', () => {
  assert.deepEqual(Object.keys(KINDS), ['resident', 'visitor']);
  const tempers = ['gregarious', 'stingy'];
  const gui = profileOf({ id: 'gui', tempers, stress: 40 }, 'resident');
  assert.deepEqual(
    gui,
    { kind: 'resident', tempers, ai: aiOf({ tempers }) },
    '编号、心烦都不进档案',
  );
  assert.deepEqual(profileOf({ tempers }, 'resident'), gui, '性情一样，档案就一样，不管是谁');
  const stranger = profileOf({ tempers }, 'visitor');
  assert.equal(stranger.kind, 'visitor');
  const at = { opinion: 20, stress: 30, roll: 0.6 };
  for (const [id, def] of Object.entries(DEEDS))
    assert.deepEqual(
      termsOf(def, stranger, at, 12),
      termsOf(def, gui, at, 12),
      `${id} 读了身份标签`,
    );
});

test('挑选：过门槛、分最高；正好到门槛也算过；平分取先到的；都没过是 null', () => {
  assert.equal(choose([], 10), null);
  assert.equal(choose([{ score: 9 }, { score: -3 }], 10), null);
  const a = { id: 'a', score: 10 },
    b = { id: 'b', score: 15 },
    c = { id: 'c', score: 15 };
  assert.equal(choose([a], 10), a);
  assert.equal(choose([a, b, c], 10), b);
  assert.equal(choose([c, a, b], 10), c);
});

// 几份性情：热络大方要强（桂嫂那样的）、热络厚道急躁（阿满那样的）、热络圆滑要强（小乔那样的）
const GUI = ['gregarious', 'generous', 'ambitious'];
const AMAN = ['gregarious', 'honest', 'hasty'];
const QIAO = ['gregarious', 'sly', 'ambitious'];
const resident = tempers => profileOf({ tempers }, 'resident');

test('顺不顺性子：照性情做这几样做法心烦涨几分，顺着的是负数，各性情的倍数也算', () => {
  const { gain, relief } = STRESS;
  assert.equal(strainOf(['help', 'gift'], ['generous', 'gregarious']), -3 * relief);
  assert.equal(strainOf(['help', 'gift'], ['honest', 'stingy']), gain - relief);
  assert.equal(strainOf(['help'], ['stingy']), 0, '抠门不违着帮人');
  assert.equal(strainOf(['cheat'], ['honest']), gain);
  assert.equal(strainOf(['gossip'], ['honest', 'shy']), gain);
  assert.equal(strainOf(['gossip'], GUI), 0);
  assert.equal(strainOf(['lose'], ['ambitious']), gain * 1.25, '要强的违着多涨');
  assert.equal(strainOf(['farm'], ['diligent']), -relief * 0.5, '勤勉的顺着少降');
  assert.equal(strainOf(['help', 'gift'], []), 0);
  assert.equal(strainOf(['cheat'], undefined), 0);
  // 写了 strain 的才有这一项，排在起伏前头；日常三样没有
  const def = { base: 0, tags: ['cheat'], ai: {}, at: {}, strain: -1 };
  const terms = termsOf(def, resident(['honest']), { roll: 0.5 }, 12);
  assert.deepEqual(
    terms.map(t => t.key),
    ['base', 'strain', 'roll'],
  );
  assert.equal(terms[1].n, -gain, '厚道的人昧东西，扣一回违着性子的分');
  for (const id of MOVED)
    assert.ok(
      !termsOf(DEEDS[id], resident(AMAN), { roll: 0.5 }, 12).some(t => t.key === 'strain'),
      id,
    );
  // 后四样都用上了：厚道的人传闲话、顺手拿扣分，帮人加分；抠门又厚道的接济，送礼违着、帮人顺着
  const of = (id, tempers) =>
    termsOf(DEEDS[id], resident(tempers), {}, 12).find(t => t.key === 'strain').n;
  for (const id of ['relief', 'take', 'gossip', 'lend'])
    assert.ok(Number.isFinite(of(id, ['honest'])), id);
  assert.ok(of('take', ['honest']) < 0 && of('gossip', ['honest']) < 0);
  assert.ok(of('lend', ['honest']) > 0 && of('relief', ['generous']) > 0);
  assert.ok(of('relief', ['honest', 'stingy']) < of('relief', ['honest']));
});

test('分和按项的分对得上：只要分的 scoreOf，和带明细的 judge 是同一套数', () => {
  const at = { opinion: 9, stress: 31, coins: 40, short: 3, needy: 6, secrets: 2, roll: 0.8 };
  for (const [id, def] of Object.entries(DEEDS))
    for (const tempers of minds) {
      const who = resident(tempers);
      const j = judge(def, who, at, DEED_ROLL.jitter);
      assert.equal(j.score, scoreOf(def, who, at, DEED_ROLL.jitter), id);
      let sum = 0;
      for (const t of termsOf(def, who, at, DEED_ROLL.jitter)) sum += t.n;
      assert.equal(j.score, Math.round(sum), id);
    }
});

test('缘由：按项的分里往上推得最多的两三项，基础分不算、不到一分的不算；反过来挑往下拉的', () => {
  const terms = [
    { key: 'base', n: 25 },
    { key: 'ai.greed', n: 5 },
    { key: 'ai.trust', n: 0.4 },
    { key: 'at.opinion', n: 12 },
    { key: 'strain', n: -3 },
    { key: 'roll', n: 7 },
  ];
  assert.deepEqual(whyOf(terms), ['at.opinion', 'roll', 'ai.greed']);
  assert.deepEqual(whyOf(terms, false), ['strain']);
  // 一样多的照项的次序；最多三项
  const tie = ['a', 'b', 'c', 'd'].map(key => ({ key, n: 4 }));
  assert.deepEqual(whyOf(tie), ['a', 'b', 'c']);
  assert.deepEqual(whyOf([{ key: 'base', n: 99 }]), []);
  assert.deepEqual(whyOf([{ key: 'ai.greed', n: 0.9 }]), []);
  assert.deepEqual(whyOf([{ key: 'ai.greed', n: 1 }]), ['ai.greed']);
});

test('底线：can 收到的是档案，不查是谁；厚道的不拿，留够自家的以后拿不出的不接济、不借', () => {
  const purse = {
    houseOf: id => (id === 'hero' ? null : id),
    coins: (w, house) => (house === 'shop' ? 3 : 100),
    short: (w, house) => (house === 'yun' ? { n: 8 } : null),
  };
  const api = { purse, witness: { untold: (w, a, b) => (b === 'hero' ? 0 : 1) } };
  const having = coins => ({ ...api, purse: { ...purse, coins: () => coins } });
  const { take, relief, gossip, lend } = DEED_RULES;
  // 拿不拿只看档案：石伯换一份圆滑的档案也拿，小乔换一份厚道的档案就不拿
  assert.equal(take.can({}, 'shi', null, api, resident(['sly'])), true);
  assert.match(take.can({}, 'qiao', null, api, resident(['honest', 'lazy'])), /厚道/);
  assert.match(take.can({}, 'shi', null, api, resident(['honest'])), /厚道/);
  assert.match(take.can({}, 'qiao', null, having(0), resident(QIAO)), /钱匣/);
  // 接济：留够自家的以后还拿得出 give 文；那户得手头紧
  const need = LEDGER.keep + LEDGER.relief.give;
  assert.equal(relief.can({}, 'gui', 'yun', having(need), resident(GUI)), true);
  assert.match(relief.can({}, 'gui', 'yun', having(need - 1), resident(GUI)), /没钱/);
  assert.match(relief.can({}, 'gui', 'aman', api, resident(GUI)), /不缺/);
  assert.match(relief.can({}, 'gui', 'gui', api, resident(GUI)), /没人/);
  // 借钱：连一半都拿不出就不借
  const n = 20;
  assert.equal(lend.can({}, 'gui', 'hero', having(LEDGER.keep + n / 2), resident(GUI), n), true);
  assert.match(
    lend.can({}, 'gui', 'hero', having(LEDGER.keep + n / 2 - 1), resident(GUI), n),
    /没钱/,
  );
  // 传闲话：对方还不知道的别人的秘密，一件都没有就不传
  assert.equal(gossip.can({}, 'gui', 'aman', api, resident(GUI)), true);
  assert.match(gossip.can({}, 'gui', 'hero', api, resident(GUI)), /没什么/);
});

/** 借钱用的几样服务：好感 opinion 给几就几，自家 coins 给几就几，没有性情。 */
const lendApi = ({ opinion = 0, coins = 100, tempers = [] } = {}) => ({
  persona: { get: () => ({ tempers }) },
  opinion: { of: () => ({ value: opinion }) },
  purse: { houseOf: id => id, coins: () => coins, short: () => null },
  witness: { untold: () => 0 },
});
const worldAt = day => ({ meta: { root: 9, seed: 1 }, clock: { day } });

test('借钱的起伏按周定：同一周里一个数，第 8 天换一个；不同的人借、借给谁各是各的', () => {
  const api = lendApi();
  const score = (day, a, b) => lendWill(worldAt(day), a, b, api).score;
  for (const [a, b] of [
    ['gui', 'aman'],
    ['qiao', 'hero'],
    ['zhou', 'yun'],
  ]) {
    const week1 = [1, 2, 3, 4, 5, 6, 7].map(d => score(d, a, b));
    assert.equal(new Set(week1).size, 1, `${a}→${b} 第一周里答复变了`);
    assert.equal(score(8, a, b), score(14, a, b), `${a}→${b} 第二周里答复变了`);
  }
  assert.equal(weekOf(worldAt(1)), 0);
  assert.equal(weekOf(worldAt(7)), 0);
  assert.equal(weekOf(worldAt(8)), 1);
  const weeks = [1, 8, 15, 22, 29].map(d => score(d, 'gui', 'aman'));
  assert.ok(new Set(weeks).size > 1, '换了周，起伏没变');
  assert.ok(new Set(['aman', 'qiao', 'zhou', 'yun'].map(b => score(1, 'gui', b))).size > 1);
  assert.ok(new Set(['shi', 'gui', 'aman', 'qiao'].map(a => score(1, a, 'hero'))).size > 1);
});

test('借多少：过门槛借一半，再高出 full 借足；钱不够借一半；手里留够以后连一半都拿不出就不借', () => {
  const w = worldAt(1),
    n = 20;
  const how = (score, coins) =>
    lendHow(w, 'gui', 'hero', n, lendApi({ coins }), { who: resident(GUI), score, terms: [] });
  const rich = LEDGER.keep + n,
    half = LEDGER.keep + n / 2;
  const pass = DEED_ROLL.threshold,
    full = DEED_ROLL.threshold + DEEDS.lend.full;
  assert.equal(how(full, rich), n);
  assert.equal(how(full - 1, rich), n / 2);
  assert.equal(how(full, rich - 1), n / 2, '钱不够借足，借一半');
  assert.equal(how(pass, half), n / 2);
  assert.equal(how(pass - 1, rich), 0);
  assert.equal(how(full, half - 1), 0);
  // 缘由：借了挑往上推的，不借挑往下拉的；手里拿不出是底线，就是 can
  const terms = [
    { key: 'base', n: 25 },
    { key: 'at.opinion', n: 8 },
    { key: 'ai.greed', n: -10 },
  ];
  const will = { who: resident(GUI), score: 25, terms };
  const why = (coins, got) => lendWhy(w, 'gui', 'hero', n, lendApi({ coins }), will, got);
  assert.deepEqual(why(rich, n / 2), ['at.opinion']);
  assert.deepEqual(why(rich, 0), ['ai.greed']);
  assert.deepEqual(why(half - 1, 0), ['can']);
});

test('对谁的序号：自己做的 0，村民照名单，你排最后；各不相同（序号进了起伏的随机编号）', () => {
  assert.equal(noOf({}, null), 0);
  ON_MAP.forEach((id, i) => assert.equal(noOf({}, id), i + 1));
  assert.equal(noOf({}, 'hero'), ON_MAP.length + 1);
  const all = [null, ...ON_MAP, 'hero'].map(id => noOf({}, id));
  assert.equal(new Set(all).size, all.length);
});
