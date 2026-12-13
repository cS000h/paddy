import { ON_MAP } from '../../content/people.js';
import { CHAT_FALLBACK, NARRATE_LIMITS } from '../../content/voice/rules.js';
import { voiceCatalog } from '../voice-check.js';
import { witnessLineIn } from './witness.js';

const limit = NARRATE_LIMITS.chat;

export function chatVoice(w, to, mood, alreadySaid = 0) {
  const candidates = w.witness.list
    .filter(
      x => x.id !== alreadySaid && !x.secret && x.knows.includes(to) && x.who !== to && x.to !== to,
    )
    .sort(
      (a, b) => b.day - a.day || Number(a.act === 'chat') - Number(b.act === 'chat') || b.id - a.id,
    );
  const hearsay = candidates
    .map(x => witnessLineIn(w, x).replace(/[。！？]+$/u, ''))
    .find(line => [...line].length <= limit - 3);
  return {
    key: `chat.${w.clock.day}.${to}.${alreadySaid}`,
    genre: 'chat',
    speaker: to,
    facts: hearsay ? { mood, hearsay } : { mood },
    allowed: hearsay ? voiceCatalog.filter(word => hearsay.includes(word)) : [],
    limit,
    fallback: hearsay ? `听说${hearsay}。` : CHAT_FALLBACK[mood],
  };
}

export const narrateChat = {
  id: 'sim.narrateChat',
  requires: ['voices', 'queries', 'moods', 'social', 'witness'],
  install({ services: { voices, queries, moods } }) {
    function talk(w, to, alreadySaid = 0) {
      if (
        !ON_MAP.includes(to) ||
        w.bonds.talked[to] !== w.clock.day ||
        !w.bonds.asked[to]?.includes('news')
      )
        return null;
      return chatVoice(w, to, moods.band(w, to).id, alreadySaid);
    }
    queries.define('chat.voice', (w, to, opening) => {
      // 开场可能被别的近况盖过，只跳过玩家实际听到的那条。
      const heard = w.witness.list.findLast(
        x =>
          x.day === w.clock.day && x.knows.includes(to) && witnessLineIn(w, x) + '。' === opening,
      );
      return talk(w, to, heard?.id);
    });
    voices.provide('chat', {
      requests: () => [],
      find(w, key) {
        const [, , to, alreadySaid] = key.split('.');
        const item = talk(w, to, Number(alreadySaid));
        return item?.key === key ? item : null;
      },
    });
  },
};
