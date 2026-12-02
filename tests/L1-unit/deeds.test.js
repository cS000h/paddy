// L1-11 村民拿主意的那一套想法（#77）：造档案、读处境、按项打分、挑选。只核 sim/deeds.js 的纯函数，不开游戏。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEEDS, DEED_ROLL } from '../../src/content/deeds.js';
import { TEMPERS } from '../../src/content/traits.js';
import {
  KINDS,
  SITUATION,
  aiOf,
  profileOf,
  situationOf,
  termsOf,
  scoreOf,
  choose,
} from '../../src/sim/deeds.js';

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

test('按项算：次序是基础分、性情、处境、起伏，各项加起来最后取整一次', () => {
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
  };
  const read = situationOf({}, 'gui', 'shi', api);
  assert.deepEqual(
    Object.keys(read).sort(),
    Object.keys(SITUATION).sort(),
    '读出来的正好是登记的那几样',
  );
  assert.deepEqual(read, { opinion: 17, stress: 42 });
  const alone = { ...api, opinion: { of: () => assert.fail('自己做的事不该去问好感') } };
  assert.deepEqual(situationOf({}, 'gui', null, alone), { opinion: 0, stress: 42 });
});

test('打分只认档案：档案里只有身份标签和性情，不带名字；身份标签这一步只占位，换了也不改分', () => {
  assert.deepEqual(Object.keys(KINDS), ['resident', 'visitor']);
  const tempers = ['gregarious', 'stingy'];
  const gui = profileOf({ id: 'gui', tempers, stress: 40 }, 'resident');
  assert.deepEqual(gui, { kind: 'resident', ai: aiOf({ tempers }) }, '编号、心烦都不进档案');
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
