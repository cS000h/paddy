import { ALIAS_MARKS } from '../content/voice/stove.js';
import { esc } from './html.js';
import { voiceHtml } from './rumor.js';

export function stoveName(base, display, voiceAlias) {
  const alias = voiceAlias?.(base);
  if (!alias) return esc(display);
  const { open, close } = ALIAS_MARKS;
  return voiceHtml({ text: alias + open + display + close, ai: true });
}
