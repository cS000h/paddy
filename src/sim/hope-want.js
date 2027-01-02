// 盼头提案自由文字的规矩（#254）：只收中文与常用标点，限长；模型写的不能提村里人的名字。
// 规则自己拼的模板盼头可以带人名（如 makeUp 的「跟石伯把旧疙瘩解开」），所以分两道检查。
import { ON_MAP, PEOPLE } from '../content/people.js';

export const WANT_MAX = 40;
const WANT_CHARS = /^[\p{Script=Han}，。！？、；：…—「」『』“”‘’《》（）·]*$/u;
const RESIDENT_NAMES = ON_MAP.map(id => PEOPLE[id].name);

/** 只检查格式：两到四十个字、至少一个汉字、只收汉字和常用标点。 */
export function wantTextOk(text) {
  if (typeof text !== 'string') return false;
  const chars = [...text];
  return (
    chars.length >= 2 &&
    chars.length <= WANT_MAX &&
    /\p{Script=Han}/u.test(text) &&
    WANT_CHARS.test(text)
  );
}

/** 模型写的具体盼头：格式合规，且不能提村里六位村民的名字。 */
export function wantOk(text) {
  return wantTextOk(text) && !RESIDENT_NAMES.some(name => text.includes(name));
}
