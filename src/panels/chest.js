// 床尾的旧木箱：开局带来的那件旧物和它的旧事，书架上收到的家书折好收在箱底。
// 规则在 sim/plugins/gear.js，这里只问 'chest'。打开那一句（或翻出了什么）由打开时带进来。
import { CHEST_LINES } from '../content/gear.js';
import { title, para, actions, close, esc } from './html.js';

export function chestView(modal, game) {
  const c = game.ask('chest');
  const keepsake = c.keepsake
    ? `<section class="chest-keepsake"><h3>${esc(c.keepsake.name)}</h3>${para(c.keepsake.story)}</section>`
    : '';
  const letters = c.letters.length
    ? `<section class="chest-letters"><h3>家书 · ${c.letters.length} 封</h3><ul>${c.letters
        .map(l => `<li><small>第 ${l.day} 天</small>${esc(l.text)}</li>`)
        .join('')}</ul></section>`
    : '';
  const empty = !keepsake && !letters ? para(CHEST_LINES.nothing) : '';
  return (
    title('床尾旧木箱') +
    para(modal.line || CHEST_LINES.open) +
    keepsake +
    letters +
    empty +
    actions(close('合上箱子'))
  );
}
