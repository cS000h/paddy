// 肯不肯借（#88）：村民借给村民、你向村民借都走这里，分照 content/deeds.js 的 DEEDS.lend 打。
// 过了门槛借一半，再高出 lend.full 分借足，钱不够就借一半或者不借。
// 起伏按周定（第 1–7 天是第一周），不分时辰：同一周里处境不变，问几遍答复都一样，换了周才重新起伏。
// 底线（手里留够以后连对方要借的一半都拿不出）在 sim/deeds.js 的 DEED_RULES.lend。
import { DEEDS, DEED_ROLL } from '../content/deeds.js';
import { LEDGER } from '../content/debts.js';
import { DEED_RULES, coinsOf, profileOf, weigh, whyOf } from './deeds.js';
import { deedRoll } from './deed-rolls.js';

/** 哪一周，从 0 数：第 1–7 天是第 0 周，往后照推。 */
export const weekOf = w => Math.floor((w.clock.day - 1) / DEEDS.lend.week);

/** lender 肯不肯借给 borrower：{who 做的人的档案, score, terms}。 */
export function lendWill(w, lender, borrower, api) {
  const who = profileOf(api.persona.get(w, lender), 'resident');
  const luck = deedRoll(w, [weekOf(w)], lender, 'lend', borrower);
  return { who, ...weigh(w, 'lend', lender, borrower, who, api, luck) };
}

const canLend = (w, lender, borrower, n, api, will) =>
  DEED_RULES.lend.can(w, lender, borrower, api, will.who, n) === true;

/** 借给多少：借足、一半，或 0。will 是 lendWill 算的。 */
export function lendHow(w, lender, borrower, n, api, will) {
  if (!canLend(w, lender, borrower, n, api, will)) return 0;
  const has = coinsOf(w, lender, api) - LEDGER.keep,
    half = Math.ceil(n / 2);
  if (will.score >= DEED_ROLL.threshold + DEEDS.lend.full && has >= n) return n;
  if (will.score >= DEED_ROLL.threshold && has >= half) return half;
  return 0;
}

/** 缘由：借了挑往上推的，不借挑往下拉的；手里留够以后连一半都拿不出，就是 'can'（底线，不是不想借）。 */
export function lendWhy(w, lender, borrower, n, api, will, got) {
  if (!got && !canLend(w, lender, borrower, n, api, will)) return ['can'];
  return whyOf(will.terms, !!got);
}
