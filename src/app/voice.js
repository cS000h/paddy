import { createVoice } from '../platform/voice.js';
import { offlineVoiceLine } from '../shell/voice.js';
import { VOICE_REV } from '../content/voice/prompts.js';

export const VOICE_BATCH = 12;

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
  const chatRequests = new Map();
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

  function sendBatch(fresh, previous, requestEpoch) {
    const request = (async () => {
      if (previous) await previous;
      if (requestEpoch !== epoch) return false;
      let result;
      try {
        result = await transport.request(fresh);
      } catch {
        return false;
      }
      const { items: received = [], cache } = result ?? {};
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

  function send(fresh) {
    const requestEpoch = epoch;
    const batches = [];
    // 后一批等前一批结束，各自校验；第一批失败也不能截断后面的台词。
    for (let i = 0; i < fresh.length; i += VOICE_BATCH) {
      const previous = batches.at(-1)?.catch(() => false);
      batches.push(sendBatch(fresh.slice(i, i + VOICE_BATCH), previous, requestEpoch));
    }
    return Promise.allSettled(batches).then(results =>
      results.some(result => result.status === 'fulfilled' && result.value),
    );
  }

  async function now(items, { onUpdate = () => {} } = {}) {
    if (!url) return;
    const day = game.ask('clock').day;
    const chat = items.some(item => item?.genre === 'chat');
    const counts = chat ? chatRequests : stoveRequests;
    const limit = chat ? 20 : 30;
    const count = counts.get(day) ?? 0;
    if (count >= limit) return;
    const picked = new Map();
    for (const item of items) {
      if (!item || read(item) || (item.genre === 'newDishName' && alias(item.facts.ordinary)))
        continue;
      const key = cachedAs(item);
      if (!inFlight.has(key)) picked.set(key, item);
    }
    if (!picked.size) return;
    const fresh = [...picked.values()].slice(0, (limit - count) * (chat ? 1 : VOICE_BATCH));
    counts.set(day, count + (chat ? fresh.length : Math.ceil(fresh.length / VOICE_BATCH)));
    const requestEpoch = epoch;
    if ((await send(fresh)) && requestEpoch === epoch) onUpdate();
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

  return {
    enabled: !!url,
    overnight,
    line,
    alias,
    now,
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
