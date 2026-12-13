// 动作登记表：每个动作能不能做、多想做、做了改什么。数在 content/deeds.js；谁什么时候打分在
// sim/plugins/ 的 deeds.js（日常三样）、quiet-deeds.js（接济、顺手拿、传闲话）、debts.js（借钱给人）。
// 规则里先问 can 再 perform，perform 里不再拒绝（反应里不许拒绝，见 AGENTS.md）。
// 以后玩家这边的同一个动作，就是接话里的一个选项：同一个 can、同一个 perform。
// 村民拿主意都用这一套想法（#77、#88）：先问 can（底线放这儿，不看分数），再打分，过门槛、挑最高。
//   多想做 = 基础分 + 各个性情打分值 × 权重 + 各样处境 × 权重 + 顺不顺性子 × 权重 + 起伏，
//   按项算，最后取整一次。做了的事留两三条缘由（whyOf）：按项的分里推得最多的那几项。
//   打分只认档案（profileOf：身份标签、性情、性情打分值），不认是谁：这里不写人名，也不查 ON_MAP，
//   以后流动人（#86）把自己的档案递进来就能打分，不用改这里。
//   处境只在 situationOf 一处读，名字登记在 SITUATION；DEEDS 每条的 at 照这些名字配权重。
//   要新的处境：SITUATION 和 READ 各加一项，在要用它的动作里写权重，式子不用动。
//   读处境、打分、挑选不管什么时候、在哪儿打；什么时候打一轮、对谁打，由各个插件自己定。
import { DEEDS, DEED_ROLL } from '../content/deeds.js';
import { TEMPERS, AI_KEYS } from '../content/traits.js';
import { STRESS } from '../content/stress.js';
import { LEDGER } from '../content/debts.js';
import { VISITOR_KIND, VISITOR_DEED_BLOCK } from '../content/visitors.js';
import { isVisitor } from './visitor-profile.js';

/** 一个人背后的打分值：三个性情的加起来，限在 −100 到 100。 */
export function aiOf(/** @type {any} */ p) {
  const out = Object.fromEntries(AI_KEYS.map(k => [k, 0]));
  for (const t of p?.tempers || [])
    for (const [k, n] of Object.entries(TEMPERS[t].ai || {})) out[k] += n;
  for (const k of AI_KEYS) out[k] = Math.max(-100, Math.min(100, out[k]));
  return out;
}

/**
 * 身份标签用来查红线，打分仍只看性情和处境。
 */
export const KINDS = Object.freeze({
  resident: '常驻：住在村里的那六位',
  [VISITOR_KIND]: '流动：来几天就走的人（#86）',
});

/**
 * 打分用的档案：身份标签、性情，和从性情算出的打分值。不带名字和编号，所以打分不认是谁。
 * 性情用来算顺不顺性子；底线（厚道的人不拿）也从这里看。
 * @typedef {{kind: keyof typeof KINDS, tempers: string[], ai: Record<string, number>}} Profile
 */

/**
 * 造一份打分用的档案。处境不放进来：它跟着对谁变，又要在打分那一刻现读，照旧只在 situationOf 读。
 * @param {any} p 这个人的人物档案（content/people.js 的 PERSONA 那样，有 tempers 就行）
 * @param {keyof typeof KINDS} kind 身份标签
 * @returns {Profile}
 */
export function profileOf(p, kind) {
  return { kind, tempers: [...(p?.tempers || [])], ai: aiOf(p) };
}

export const deedProfile = (w, id, persona) =>
  profileOf(persona.get(w, id), isVisitor(w, id) ? VISITOR_KIND : 'resident');

const visitorBlocked = (w, act, id, profile) =>
  Object.hasOwn(VISITOR_DEED_BLOCK, act) && (profile?.kind === VISITOR_KIND || isVisitor(w, id));

/** 处境：拿主意时看的眼前情形，名字 → 说的是什么。DEEDS 每条的 at 只能用这里的名字。 */
export const SITUATION = Object.freeze({
  opinion: '对对方的好感（自己做的事算 0）',
  stress: '自己此刻的心烦',
  coins: '自家手里几文',
  short: '自家手头紧，还差几文（不紧是 0）',
  needy: '对方那户手头紧，还差几文（不紧、自己做的事、对着你都是 0）',
  secrets: '自己知道、对方还不知道的别人的秘密有几件（自己做的事算 0）',
});

/** 这个人那一户手里几文；没有户的（你）是 0。 */
export const coinsOf = (w, a, api) => {
  const house = api.purse.houseOf(a);
  return house ? api.purse.coins(w, house) : 0;
};
/** 这个人那一户手头紧还差几文；不紧、没有户的是 0。 */
const shortOf = (w, a, api) => {
  const house = api.purse.houseOf(a);
  return (house && api.purse.short(w, house)?.n) || 0;
};

/** 每样处境怎么读：(w, a 做的人, b 对着的人或 null, api) → 一个数。 */
const READ = Object.freeze({
  opinion: (w, a, b, api) => (b ? api.opinion.of(w, a, b).value : 0),
  stress: (w, a, b, api) => api.persona.get(w, a).stress,
  coins: (w, a, b, api) => coinsOf(w, a, api),
  short: (w, a, b, api) => shortOf(w, a, api),
  needy: (w, a, b, api) => (b ? shortOf(w, b, api) : 0),
  secrets: (w, a, b, api) => (b ? api.witness.untold(w, a, b) : 0),
});

/**
 * 读处境：a 打算对 b 做事（b 是 null 就是自己做）。keys 给了就只读这几样（打分时只读这件事用得上的，
 * 省时间），不给就读 SITUATION 里的每一样。
 * @param {any} w
 * @param {string} a
 * @param {string | null} b
 * @param {any} api 插件给的服务：opinion、persona、purse、witness（只读要用到的那几样）
 * @param {string[]} [keys]
 * @returns {Record<string, number>}
 */
export function situationOf(w, a, b, api, keys = Object.keys(SITUATION)) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const k of keys) out[k] = READ[k](w, a, b, api);
  return out;
}

/**
 * 顺不顺性子：照这些性情，做这几样做法心烦会涨几分（顺着的是负数）。和 sim/plugins/stress.js 的
 * stress.apply 一样算：违着的涨 STRESS.gain（乘那个性情的 gain），顺着的降 STRESS.relief（乘 relief），
 * 只是不管一天里同一样已经算过几回。
 * @param {string[]} tags
 * @param {string[] | undefined} tempers
 */
export function strainOf(tags, tempers) {
  let n = 0;
  for (const tag of tags)
    for (const t of tempers || []) {
      const def = TEMPERS[t];
      if (def.dislikes.includes(tag)) n += STRESS.gain * (def.gain || 1);
      else if (def.likes.includes(tag)) n -= STRESS.relief * (def.relief || 1);
    }
  return n;
}

/**
 * 多想做，按项算：[{key, n}]。次序是基础分、性情（照 ai 里写的次序）、处境（照 at 里写的次序）、
 * 顺不顺性子（写了 strain 才有这一项）、起伏；key 是 'base'、'ai.social'、'at.opinion'、'strain'、
 * 'roll' 这样，缘由从这里挑。
 * @param {any} def 动作（content/deeds.js 里的一条）
 * @param {{ai: Record<string, number>, tempers?: string[]}} who 做的人的档案（profileOf 造的）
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
  if (def.strain) out.push({ key: 'strain', n: strainOf(def.tags, who.tempers) * def.strain });
  out.push({ key: 'roll', n: ((at.roll ?? 0.5) * 2 - 1) * jitter });
  return out;
}

/**
 * 多想做，连按项的分一起：{score, terms}。各项照次序加起来，最后取整一次。参数同 termsOf。
 * @param {any} def
 * @param {{ai: Record<string, number>, tempers?: string[]}} who
 * @param {Record<string, number | undefined>} at
 * @param {number} jitter
 */
export function judge(def, who, at, jitter) {
  const terms = termsOf(def, who, at, jitter);
  let n = 0;
  for (const t of terms) n += t.n;
  return { score: Math.round(n), terms };
}

/**
 * 多想做：只要分。参数同 termsOf。
 * @param {any} def
 * @param {{ai: Record<string, number>, tempers?: string[]}} who
 * @param {Record<string, number | undefined>} at
 * @param {number} jitter
 */
export function scoreOf(def, who, at, jitter) {
  return judge(def, who, at, jitter).score;
}

/**
 * 打一回分：读这件事用得上的处境，加上起伏，按项算。起伏是 0 到 1 的数，谁什么时候掷由插件定。
 * @param {any} w
 * @param {string} id 动作
 * @param {string} a 做的人
 * @param {string | null} b 对着的人
 * @param {Profile} who 做的人的档案
 * @param {any} api 插件给的服务
 * @param {number} roll
 */
export function weigh(w, id, a, b, who, api, roll) {
  const def = DEEDS[id];
  const at = { ...situationOf(w, a, b, api, Object.keys(def.at || {})), roll };
  return judge(def, who, at, DEED_ROLL.jitter);
}

/** 缘由：最多挑几项；推得不到 least 分的不算。 */
export const WHY_PICK = Object.freeze({ most: 3, least: 1 });

/**
 * 缘由：按项的分里往上推得最多的几项（基础分不算）；up 为假时挑往下拉得最多的几项。
 * 一样多的照项的次序。返回 key，比如 ['ai.greed', 'at.needy']。
 * @param {{key: string, n: number}[]} terms
 * @param {boolean} [up]
 * @returns {string[]}
 */
export function whyOf(terms, up = true) {
  const sign = up ? 1 : -1;
  return terms
    .filter(t => t.key !== 'base' && t.n * sign >= WHY_PICK.least)
    .sort((x, y) => (y.n - x.n) * sign)
    .slice(0, WHY_PICK.most)
    .map(t => t.key);
}

/**
 * 一件做了的事的事实 deed.done 的样子：日常三样和后四样一样，都带缘由和想不想瞒着（照 DEEDS 那一条）。
 * @param {string} id 动作
 * @param {{who: string, to: string | null, map: string, place: string | null, line: string,
 *   terms: {key: string, n: number}[]}} what
 */
export function doneFact(id, { who, to, map, place, line, terms }) {
  const def = DEEDS[id];
  return { who, to, id, name: def.name, map, place, line, why: whyOf(terms), secret: def.secret };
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
 * 每个动作怎么查能不能做、做了改什么。api 是插件给的几样服务（opinion、persona、purse、stress、witness）。
 * can(w, a, b, api, who, n) → true 或一句做不了的原因。底线写在这里，不看分数；who 是做的人的档案，
 *   底线只从档案里看，不认是谁；n 只有借钱用：对方要借几文。
 * perform(w, a, b, api) 改世界。只有日常三样有：后四样做了要挪钱、记账、记见闻、发便条，
 *   写在 sim/plugins/quiet-deeds.js 和 debts.js 里。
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
  // 那户得手头紧；留够自家要留的钱以后拿不出接济的数，就不接济
  relief: {
    can(w, a, b, api) {
      if (!b || b === a) return '旁边没人';
      if (!READ.needy(w, a, b, api)) return '那户不缺钱';
      return coinsOf(w, a, api) - LEDGER.keep >= LEDGER.relief.give || '手头没钱';
    },
  },
  // 厚道的人不拿；钱匣里得有钱。在铺子里、旁边没人，插件挑谁打分时已经看过了
  take: {
    can(w, a, b, api, who) {
      if (visitorBlocked(w, 'take', a, who)) return '过客不能顺手拿';
      if (who.tempers.includes('honest')) return '厚道的人不拿';
      return api.purse.coins(w, 'shop') > 0 || '钱匣空了';
    },
  },
  // 得有对方还不知道的别人的秘密
  gossip: {
    can(w, a, b, api) {
      if (!b || b === a) return '旁边没人';
      return READ.secrets(w, a, b, api) > 0 || '没什么可说的';
    },
  },
  // 留够自家要留的钱以后，连对方要借的一半都拿不出，就不借
  lend: {
    can(w, a, b, api, who, n = 0) {
      if (visitorBlocked(w, 'lend', a, who) || visitorBlocked(w, 'lend', b))
        return '过客不能借钱或借给人';
      if (!b || b === a) return '旁边没人';
      return coinsOf(w, a, api) - LEDGER.keep >= Math.ceil(n / 2) || '手头没钱';
    },
  },
  // 赖账属于债务结算，用同一份身份红线，但没有独立的打分或动作编号。
  welsh: {
    can: (w, a, b, api, who) =>
      !(visitorBlocked(w, 'welsh', a, who) || visitorBlocked(w, 'welsh', b)) ||
      '过客不能借钱或借给人',
  },
});
