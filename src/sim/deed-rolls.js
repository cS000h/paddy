// 村民拿主意时掷的起伏（#73 的单独一条随机，#88 起后四样也用）：一个 0 到 1 的数，
// 只看开局种子、什么时候、谁、哪件事、对谁，你那边多抽几回签也带不偏。
import { ON_MAP } from '../content/people.js';
import { DEEDS } from '../content/deeds.js';
import { activeVisitor } from './visitor-profile.js';
import { STREAM, roll } from './streams.js';

/** 动作的序号：就是 DEEDS 里的次序，挪了次序起伏就换了。 */
const DEED_IDS = Object.keys(DEEDS);

// 0 留给无对象，村民和主角沿用原号，过客用已经存好的号。
export function noOf(w, id) {
  if (id === 'hero') return ON_MAP.length + 1;
  const resident = ON_MAP.indexOf(id) + 1;
  return resident || activeVisitor(w, id)?.no || 0;
}

/**
 * a 对 b（自己做的是 null）做 id 这件事的起伏。when 是几个整数：
 * 日常三样和接济、顺手拿、传闲话是 [哪天, 哪段时辰]，借钱是 [哪一周]。
 */
export function deedRoll(w, when, a, id, b) {
  // 做事者原来从 0 数，对象从 1 数，保留这个偏移才能沿用村民的每一签。
  return roll(w, STREAM.deedJitter, ...when, noOf(w, a) - 1, DEED_IDS.indexOf(id), noOf(w, b));
}
