import { BANQUET_AFTER as timing, BANQUET_LINES as words } from '../content/banquet.js';
import { actions, button, close, para, title } from './html.js';

export function feastAfterView(_modal, game) {
  const linger =
    game.ask('clock').minute < timing.leaveAt ? button('feastLinger', words.linger) : '';
  return title(words.afterTitle) + para(words.after) + actions(linger, close(words.walkAway));
}
