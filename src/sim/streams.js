// 村里拿主意用的随机（#73）：一处用处一个编号，掷出来的数只看开局种子、编号和传进来的几个整数。
// 你这边每抽一次签（钓鱼、翻找、局面里掷检定），存档里的随机数 meta.seed 就往前走一格。村里要是也拿它当种子，
// 你多钓一竿鱼，第二天谁碰上大开销、谁开口借钱就整个换一批。开局种子 meta.root 一局里不变：
// 同一局、同一天、同一处，村里掷出来的总是同一个数，你那边多抽几回签也带不偏。
// 村里新加一处随机：在 STREAM 末尾登一个新编号（旧编号不改、不复用），写一句用在哪儿，再调 roll。
import { noise } from './noise.js';

/** 村里各处随机的编号：只往后加。 */
export const STREAM = Object.freeze({
  /** deed-rolls.js：村民给各件事打分时的起伏（借钱按周，别的按哪天、哪段时辰） */
  deedJitter: 1,
  /** purse.js：碰上大开销时挑哪一样 */
  expensePick: 2,
  /** purse.js：换季那天各户年景的一点运气 */
  fortuneLuck: 3,
  /** purse.js：每天进账的零头 */
  earnJitter: 4,
  /** purse.js：今天碰不碰大开销 */
  expenseOdds: 5,
  /** debts.js：手头紧的开不开口找你借钱 */
  askHero: 6,
  /** almanac.js：换季那天定这一季的天时（虫年、好年还是平常） */
  yearKind: 7,
  /** hopes.js：盼头每天多攒多少 */
  hopeJitter: 8,
  /** stress.js：你憋不住时给你挑哪几个毛病 */
  copingPick: 9,
  /** scenes.js：局面按性情找谁来演 */
  sceneCast: 10,
  /** scenes.js：大日子上先排哪几件局面 */
  feastScenes: 11,
  /** banquet.js：同桌的人各有一口偏好的起伏。 */
  banquetTaste: 12,
  /** qiushe-plan.js：秋社摆桌、赴席与散席各自的起伏。 */
  qiusheDay: 13,
  /** scene-alone.js：乡邻自己办过期局面时的打分起伏。 */
  sceneAlone: 14,
  /** hopes.js：选下一桩盼头种类、参数与冷却天数的起伏。 */
  hopePick: 15,
  /** 徒手捞鱼按天和分钟取一次，不挪动下竿的随机序列。 */
  scoop: 16,
});

/** 村里掷一次：一个 0 到 1 的数，只看开局种子、stream 和 ns 这几个整数，不动存档里的随机数。 */
export function roll(w, stream, ...ns) {
  return noise(w.meta.root, stream, ...ns);
}
