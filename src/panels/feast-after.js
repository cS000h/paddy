import { BANQUET_LINES as words } from '../content/banquet.js';
import { feastAllows } from '../content/feast-flow.js';
import { actions, button, close, para, title } from './html.js';

export function feastAfterView(_modal, _game, _here, _voiceLine, _voiceAlias, phase) {
  const linger = feastAllows(phase, 'linger') ? button('feastLinger', words.linger) : '';
  return title(words.afterTitle) + para(words.after) + actions(linger, close(words.walkAway));
}
