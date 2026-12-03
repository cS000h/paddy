// 村民拿主意时掷的起伏（#73 的单独一条随机，#88 起后四样也用）：一个 0 到 1 的数，
// 只看开局种子、什么时候、谁、哪件事、对谁，你那边多抽几回签也带不偏。
import { ON_MAP } from '../content/people.js';
import { DEEDS } from '../content/deeds.js';
import { STREAM, roll } from './streams.js';

/** 动作的序号：就是 DEEDS 里的次序，挪了次序起伏就换了。 */
const DEED_IDS = Object.keys(DEEDS);

/** 「对谁」的序号：自己做是 0；ON_MAP 里的是序号加 1；对着你是 ON_MAP 的人数加 1。 */
export const noOf = b => (b === 'hero' ? ON_MAP.length + 1 : b ? ON_MAP.indexOf(b) + 1 : 0);

/**
 * a 对 b（自己做的是 null）做 id 这件事的起伏。when 是几个整数：
 * 日常三样和接济、顺手拿、传闲话是 [哪天, 哪段时辰]，借钱是 [哪一周]。
 */
export function deedRoll(w, when, a, id, b) {
  return roll(w, STREAM.deedJitter, ...when, ON_MAP.indexOf(a), DEED_IDS.indexOf(id), noOf(b));
}
