// 动作登记表：每个动作能不能做、多想做、做了改什么。数在 content/deeds.js；谁什么时候打分在
// sim/plugins/deeds.js。规则里先问 can 再 perform，perform 里不再拒绝（反应里不许拒绝，见 AGENTS.md）。
// 以后玩家这边的同一个动作，就是接话里的一个选项：同一个 can、同一个 perform。
// 村民拿主意都用这一套想法（#77）：先问 can（红线放这儿），再打分，过门槛、挑最高。
//   多想做 = 基础分 + 各个性情打分值 × 权重 + 各样处境 × 权重 + 起伏，按项算，最后取整一次。
//   打分只认档案（profileOf：身份标签加性情打分值），不认是谁：这里不写人名，也不查 ON_MAP，
//   以后流动人（#86）把自己的档案递进来就能打分，不用改这里。
//   处境只在 situationOf 一处读，名字登记在 SITUATION；DEEDS 每条的 at 照这些名字配权重。
//   要新的处境：SITUATION 和 situationOf 各加一项，在要用它的动作里写权重，式子不用动。
//   读处境、打分、挑选不管什么时候、在哪儿打；什么时候打一轮、对谁打，由各个插件自己定。
import { DEEDS } from '../content/deeds.js';
import { TEMPERS, AI_KEYS } from '../content/traits.js';

/** 一个人背后的打分值：三个性情的加起来，限在 −100 到 100。 */
export function aiOf(/** @type {any} */ p) {
  const out = Object.fromEntries(AI_KEYS.map(k => [k, 0]));
  for (const t of p?.tempers || [])
    for (const [k, n] of Object.entries(TEMPERS[t].ai || {})) out[k] += n;
  for (const k of AI_KEYS) out[k] = Math.max(-100, Math.min(100, out[k]));
  return out;
}

/**
 * 身份标签：打分用的档案里写这个人是常住的，还是来几天就走的。这一步只占位，还没有哪一项、
 * 哪条红线读它；#86 的流动人来了，借钱、赖账、顺手拿照它用底线卡掉。
 */
export const KINDS = Object.freeze({
  resident: '常驻：住在村里的那六位',
  visitor: '流动：来几天就走的人（#86）',
});

/**
 * 打分用的档案：身份标签，加上从性情算出的打分值。不带名字和编号，所以打分不认是谁。
 * @typedef {{kind: keyof typeof KINDS, ai: Record<string, number>}} Profile
 */

/**
 * 造一份打分用的档案。处境不放进来：它跟着对谁变，又要在打分那一刻现读，照旧只在 situationOf 读。
 * @param {any} p 这个人的人物档案（content/people.js 的 PERSONA 那样，有 tempers 就行）
 * @param {keyof typeof KINDS} kind 身份标签
 * @returns {Profile}
 */
export function profileOf(p, kind) {
  return { kind, ai: aiOf(p) };
}

/** 处境：拿主意时看的眼前情形，名字 → 说的是什么。DEEDS 每条的 at 只能用这里的名字。 */
export const SITUATION = Object.freeze({
  opinion: '对对方的好感（自己做的事算 0）',
  stress: '自己此刻的心烦',
});

/**
 * 读处境：a 打算对 b 做事（b 是 null 就是自己做），读 SITUATION 里的每一样。
 * @param {any} w
 * @param {string} a
 * @param {string | null} b
 * @param {{opinion: any, persona: any}} api 插件给的服务
 * @returns {Record<string, number>}
 */
export function situationOf(w, a, b, api) {
  return {
    opinion: b ? api.opinion.of(w, a, b).value : 0,
    stress: api.persona.get(w, a).stress,
  };
}

/**
 * 多想做，按项算：[{key, n}]。次序是基础分、性情（照 ai 里写的次序）、处境（照 at 里写的次序）、起伏；
 * key 是 'base'、'ai.social'、'at.opinion'、'roll' 这样，以后的缘由从这里挑。
 * @param {any} def 动作（content/deeds.js 里的一条）
 * @param {Profile} who 做的人的档案（profileOf 造的）
 * @param {Record<string, number | undefined>} at 处境（situationOf 读的），加上 0 到 1 的起伏 roll
 * @param {number} jitter 起伏有多大
 * @returns {{key: string, n: number}[]}
 */
export function termsOf(def, who, at, jitter) {
  const out = [{ key: 'base', n: def.base }];
  for (const [k, wt] of Object.entries(def.ai || {}))
    out.push({ key: `ai.${k}`, n: (who.ai[k] || 0) * wt });
  for (const [k, wt] of Object.entries(def.at || {}))
    out.push({ key: `at.${k}`, n: (at[k] || 0) * wt });
  out.push({ key: 'roll', n: ((at.roll ?? 0.5) * 2 - 1) * jitter });
  return out;
}

/**
 * 多想做：各项照次序加起来，最后取整一次。参数同 termsOf。
 * @param {any} def
 * @param {Profile} who
 * @param {Record<string, number | undefined>} at
 * @param {number} jitter
 */
export function scoreOf(def, who, at, jitter) {
  let n = 0;
  for (const t of termsOf(def, who, at, jitter)) n += t.n;
  return Math.round(n);
}

/**
 * 挑一件：过了门槛、分最高的那个；平分取先到的；都没过门槛是 null。
 * @template {{score: number}} T
 * @param {T[]} list
 * @param {number} threshold
 * @returns {T | null}
 */
export function choose(list, threshold) {
  let top = null;
  for (const x of list) if (x.score >= threshold && (!top || x.score > top.score)) top = x;
  return top;
}

/** 这个人隔了够不够天数，才又对同一个人做同一件事（从见闻里查；见闻淡掉了就算隔够了）。 */
export function rested(/** @type {any} */ w, /** @type {string} */ id, a, b) {
  const since = w.clock.day - DEEDS[id].again;
  return !w.witness.list.some(
    (/** @type {any} */ x) => x.act === id && x.who === a && x.to === b && x.day > since,
  );
}

/**
 * 每个动作怎么查能不能做、做了改什么。api 是插件给的几样服务（opinion、purse、stress）。
 * can(w, a, b, api) → true 或一句做不了的原因；perform(w, a, b, api) 改世界。
 */
export const DEED_RULES = Object.freeze({
  chat: {
    can: (w, a, b) => (b && b !== a) || '旁边没人',
    perform(w, a, b, api) {
      api.opinion.note(w, b, a, 'chat');
      api.opinion.note(w, a, b, 'chat');
      api.stress.apply(w, b, DEEDS.chat.tags);
    },
  },
  treat: {
    can(w, a, b, api) {
      if (!b || b === a) return '旁边没人';
      const house = api.purse.houseOf(a);
      const { coins, keep } = DEEDS.treat;
      return (house && api.purse.coins(w, house) >= coins + keep) || '手头没钱';
    },
    perform(w, a, b, api) {
      api.purse.move(w, api.purse.houseOf(a), -DEEDS.treat.coins);
      api.opinion.note(w, b, a, 'gift');
    },
  },
  withdraw: {
    can: () => true,
    perform() {},
  },
});
