import { createVoice } from '../platform/voice.js';
import { offlineVoiceLine } from '../shell/voice.js';
import { VOICE_REV } from '../content/voice/prompts.js';

// 同一天同一个见闻键可能出现在两局里，缓存要连同交给模型的事实来认。
const cachedAs = item =>
  JSON.stringify([
    VOICE_REV,
    item.key,
    item.genre,
    item.speaker,
    item.facts,
    item.allowed,
    item.limit,
  ]);

export function createNarrationVoice({ game, url = '', transport = createVoice({ url }) }) {
  const inFlight = new Map();
  const session = new Map();
  const sessionAliases = new Map();
  const stoveRequests = new Map();
  let rejected = 0;
  let stale = 0;
  let epoch = 0;

  function read(item) {
    if (!url || typeof item?.key !== 'string' || !item.key || typeof item.fallback !== 'string')
      return undefined;
    const key = cachedAs(item);
    const text = session.get(key) ?? transport.get(key);
    return text && game.ask('narrate.check', item, text)?.ok ? text : undefined;
  }

  function line(item) {
    const fallback = offlineVoiceLine(item);
    const text = read(item);
    return text ? { ...fallback, text, ai: true } : fallback;
  }

  const alias = name => sessionAliases.get(name) ?? transport.alias?.(name);

  function retain(item, text, cache) {
    if (item.genre === 'newDishName') {
      const name = item.facts.ordinary;
      if (alias(name) && alias(name) !== text) return false;
      if ([...sessionAliases].some(([other, value]) => other !== name && value === text))
        return false;
      if (transport.aliasTaken?.(name, text)) return false;
      if (cache === true && !transport.rememberAlias?.(name, text)) return false;
      if (cache !== true) sessionAliases.set(name, text);
      return true;
    }
    const entry = cachedAs(item);
    if (cache === true) transport.remember(entry, text);
    else session.set(entry, text);
    return true;
  }

  function send(fresh) {
    const requestEpoch = epoch;
    const request = (async () => {
      const { items: received, cache } = await transport.request(fresh);
      if (requestEpoch !== epoch) return false;
      let updated = false;
      for (const { key, text } of received) {
        const item = fresh.find(row => row.key === key);
        if (!item) continue;
        const verdict = game.ask('narrate.check', item, text);
        if (verdict?.reason === 'stale') {
          stale++;
          continue;
        }
        if (!verdict?.ok || !retain(item, text, cache)) rejected++;
        else updated = true;
      }
      return updated;
    })();
    const keys = fresh.map(cachedAs);
    for (const key of keys) inFlight.set(key, request);
    const drop = () => {
      for (const key of keys) if (inFlight.get(key) === request) inFlight.delete(key);
    };
    request.then(drop, drop);
    return request;
  }

  async function now(items, { onUpdate = () => {} } = {}) {
    if (!url) return;
    const day = game.ask('clock').day;
    const count = stoveRequests.get(day) ?? 0;
    if (count >= 30) return;
    const picked = new Map();
    for (const item of items) {
      if (!item || read(item) || (item.genre === 'newDishName' && alias(item.facts.ordinary)))
        continue;
      const key = cachedAs(item);
      if (!inFlight.has(key)) picked.set(key, item);
    }
    if (!picked.size) return;
    stoveRequests.set(day, count + 1);
    const requestEpoch = epoch;
    if ((await send([...picked.values()])) && requestEpoch === epoch) onUpdate();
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
      const request = send(fresh);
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

  // 茶摊的旧接线留待 #131 去掉。
  function decorateModal(modal) {
    if (!url || modal.kind !== 'tea' || !modal.line) return modal;
    const { headline, tea } = game.ask('narrate.morning');
    if (!tea || !headline || !modal.line.includes(headline.fallback)) return modal;
    const current = line(headline);
    return current.ai
      ? { ...modal, line: modal.line.replace(headline.fallback, () => current.text), ai: true }
      : modal;
  }

  return {
    enabled: !!url,
    overnight,
    line,
    alias,
    now,
    decorateModal,
    rejected: () => rejected,
    stale: () => stale,
    clear() {
      epoch++;
      inFlight.clear();
      session.clear();
      sessionAliases.clear();
      transport.clear();
    },
  };
}
