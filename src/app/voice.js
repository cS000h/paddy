import { createVoice } from '../platform/voice.js';
import { PEOPLE } from '../content/people.js';

// 同一天同一个见闻键可能出现在两局里，缓存要连同交给模型的事实来认。
const cachedAs = item =>
  JSON.stringify([item.key, item.genre, item.speaker, item.facts, item.allowed, item.limit]);

export function createNarrationVoice({ game, url = '', transport = createVoice({ url }) }) {
  const inFlight = new Map();
  const session = new Map();
  let rejected = 0;

  function read(item) {
    if (!url || !item) return undefined;
    const key = cachedAs(item);
    const text = session.get(key) ?? transport.get(key);
    return text && game.ask('narrate.check', item.key, text)?.ok ? text : undefined;
  }

  function voiceText(item) {
    const text = read(item);
    return { text: text ?? item?.fallback ?? '', ai: !!text };
  }

  async function overnight(waitMs = 2000) {
    if (!url) return;
    const items = game.ask('narrate.requests');
    const pending = new Set();
    const fresh = [];
    for (const item of items) {
      if (read(item)) continue;
      const key = cachedAs(item);
      if (inFlight.has(key)) pending.add(inFlight.get(key));
      else fresh.push(item);
    }
    if (fresh.length) {
      const request = (async () => {
        const { items: received, cache } = await transport.request(fresh);
        for (const { key, text } of received) {
          const item = fresh.find(row => row.key === key);
          if (!item) continue;
          if (!game.ask('narrate.check', key, text)?.ok) {
            rejected++;
            continue;
          }
          const entry = cachedAs(item);
          if (cache === true) transport.remember(entry, text);
          else session.set(entry, text);
        }
      })();
      const keys = fresh.map(cachedAs);
      for (const key of keys) inFlight.set(key, request);
      const drop = () => keys.forEach(key => inFlight.delete(key));
      request.then(drop, drop);
      pending.add(request);
    }
    if (!pending.size) return;
    let timer;
    try {
      await Promise.race([
        Promise.all(pending),
        new Promise(resolve => {
          timer = setTimeout(resolve, waitMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  function morningNotes(notes) {
    if (!url) return notes;
    const { headline, echo } = game.ask('narrate.morning');
    const lines = [headline, echo].filter(Boolean).map(item => ({
      ...voiceText(item),
      speaker: PEOPLE[item.speaker]?.name ?? '',
    }));
    if (!lines.some(line => line.ai)) return notes;
    return notes.map(note => (note.title === '村口风闻' ? { ...note, voiceLines: lines } : note));
  }

  function decorateModal(modal) {
    if (!url || modal.kind !== 'tea' || !modal.line) return modal;
    const { headline, tea } = game.ask('narrate.morning');
    if (!tea || !headline || !modal.line.includes(headline.fallback)) return modal;
    const line = voiceText(headline);
    return line.ai
      ? { ...modal, line: modal.line.replace(headline.fallback, () => line.text), ai: true }
      : modal;
  }

  return { overnight, voiceText, morningNotes, decorateModal, rejected: () => rejected };
}
