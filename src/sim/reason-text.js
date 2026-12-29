// 把规则算出来的缘由（deed.done、scene.settled 的 why，已存进见闻）说成玩家听得懂的话。
// 缘由存的是打分项的 key（ai.greed、at.opinion、strain、roll），这里按那件事打的权重翻成人话：
// 权重为正时，分高是天性/处境本身高；权重为负时，那一项分高反而说明它低。故一句话要看往哪边推。
// 局面（scene-alone）的处境权重在 content/scenes.js 的 SCENE_ALONE.at，和日常动作的 DEEDS 不同。
// 只说玩家能知道的部分由见闻的「谁知道」把关（sim/plugins/witness.js 的 heard），这里只管措辞。
import { DEEDS } from '../content/deeds.js';
import { AI_KEYS } from '../content/traits.js';
import { SCENE_ALONE } from '../content/scenes.js';
import {
  TRAIT_REASONS,
  SITUATION_REASONS,
  STRAIN_REASONS,
  ROLL_REASONS,
} from '../content/reasons.js';
import { WHY_PICK } from './deeds.js';

const TRAIT_KEYS = new Set(AI_KEYS);
const SITUATION_KEYS = new Set(Object.keys(SITUATION_REASONS));

/** 存进见闻的缘由能不能收：最多 WHY_PICK.most 项，不重复，只认打分里会出的那几项 key。 */
export function whyOk(/** @type {any} */ why) {
  if (!Array.isArray(why) || why.length > WHY_PICK.most) return false;
  if (new Set(why).size !== why.length) return false;
  return why.every(key => {
    if (typeof key !== 'string') return false;
    if (key === 'strain' || key === 'roll') return true;
    const [kind, name, extra] = key.split('.');
    if (extra !== undefined) return false;
    if (kind === 'ai') return TRAIT_KEYS.has(name);
    if (kind === 'at') return SITUATION_KEYS.has(name);
    return false;
  });
}

const pick = (table, high) => (high ? table.high : table.low);

/**
 * 一件事的缘由说成一句人话。why 为空或认不出时返回空串。
 * @param {string} act 做的那件事（见闻的 act；scene.missed.* 是没办成的局面，缘由是往下拉的那几项）
 * @param {string[]} why 规则算出的缘由 key
 * @param {boolean} [up] 是否取往上推的缘由；默认局面没办成时取往下拉的，其余取往上推的
 */
export function reasonText(act, why, up = !act.startsWith('scene.missed.')) {
  if (!Array.isArray(why) || !why.length) return '';
  const deed = DEEDS[act === 'reliefQuiet' ? 'relief' : act];
  const said = [];
  for (const key of why) {
    if (key.startsWith('ai.')) {
      const name = key.slice(3);
      const weight = deed?.ai?.[name];
      if (!TRAIT_REASONS[name] || !weight) continue;
      said.push(pick(TRAIT_REASONS[name], weight > 0 === up));
    } else if (key.startsWith('at.')) {
      const name = key.slice(3);
      const weight = deed
        ? deed.at?.[name]
        : (SCENE_ALONE.at[name] ?? (name === 'present' ? 1 : 0));
      if (!SITUATION_REASONS[name] || !weight) continue;
      said.push(pick(SITUATION_REASONS[name], weight > 0 === up));
    } else if (key === 'strain') {
      said.push(pick(STRAIN_REASONS, up));
    } else if (key === 'roll') {
      said.push(pick(ROLL_REASONS, up));
    }
  }
  const words = [...new Set(said)];
  return words.length ? `（大概是因为${words.join('、')}）` : '';
}
