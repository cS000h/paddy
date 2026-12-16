// 田地像素图按当前状态转换；文字和交互留在面板。
import { fieldSheetArt, fieldStatusIcon } from '../art/field-sheet.js';
import { toUrl } from './icons.js';

const pictures = new Map();
const icons = new Map();

export function fieldPicture(state) {
  const key = JSON.stringify(state);
  if (!pictures.has(key)) {
    if (pictures.size >= 32) pictures.delete(pictures.keys().next().value);
    pictures.set(key, toUrl(fieldSheetArt(state)));
  }
  return `<img width="144" height="112" alt="" src="${pictures.get(key)}" />`;
}

export function fieldIcon(kind) {
  if (!icons.has(kind)) icons.set(kind, toUrl(fieldStatusIcon(kind)));
  return `<img width="16" height="16" alt="" src="${icons.get(kind)}" />`;
}
