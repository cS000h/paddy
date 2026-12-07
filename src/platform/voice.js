const storageKey = 'dao.voice.v1';
const aliasKey = 'dao.voice.alias.v1';
const capacity = 400;

function browserStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function read(storage, key) {
  try {
    const saved = JSON.parse(storage?.getItem(key) ?? '[]');
    return new Map(
      Array.isArray(saved)
        ? saved
            .filter(
              pair =>
                Array.isArray(pair) &&
                pair.length === 2 &&
                pair.every(value => typeof value === 'string'),
            )
            .slice(-capacity)
        : [],
    );
  } catch {
    return new Map();
  }
}

// 这里只存已经由调用方验过的文字，回包里的字不能直接进缓存。
export function createVoice({
  url = '',
  storage = browserStorage(),
  fetch: fetchImpl = globalThis.fetch,
  timeoutMs = 12_000,
} = {}) {
  const memory = new Map();
  // 别名表不跟 VOICE_REV：改提示词不会让已有别名失效；要清掉请用存档面板里的“清掉 AI 写的话”。
  const aliases = new Map();
  let aliasCleared = false;
  let cleared = false;
  let broken = false;
  function entries() {
    return new Map([...(cleared ? [] : read(storage, storageKey)), ...memory]);
  }
  function remember(key, text) {
    const combined = entries();
    combined.delete(key);
    combined.set(key, text);
    const latest = [...combined].slice(-capacity);
    memory.clear();
    for (const entry of latest) memory.set(...entry);
    try {
      storage?.setItem(storageKey, JSON.stringify(latest));
      cleared = false;
      broken = false;
    } catch {
      broken = true;
    }
  }
  const aliasEntries = () =>
    new Map([...(aliasCleared ? [] : read(storage, aliasKey)), ...aliases]);
  const aliasTaken = (name, text) =>
    [...aliasEntries()].some(([other, alias]) => other !== name && alias === text);
  function rememberAlias(name, text) {
    if (aliasTaken(name, text)) return false;
    const all = aliasEntries();
    all.set(name, text);
    const latest = [...all].slice(-capacity);
    aliases.clear();
    for (const entry of latest) aliases.set(...entry);
    try {
      storage?.setItem(aliasKey, JSON.stringify(latest));
      aliasCleared = false;
    } catch {
      broken = true;
    }
    return true;
  }

  function clear() {
    memory.clear();
    aliases.clear();
    aliasCleared = true;
    cleared = true;
    for (const key of [storageKey, aliasKey]) {
      try {
        storage?.removeItem(key);
      } catch {
        // 浏览器禁存储时，这次打开的页面仍然可以清掉内存里的话。
      }
    }
  }

  async function request(items) {
    const empty = { items: [], cache: false };
    if (!url || !items.length) return empty;
    const wanted = new Set(items.map(item => item.key));
    const signal = AbortSignal.timeout(timeoutMs);
    const pending = (async () => {
      try {
        const response = await fetchImpl(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items }),
          signal,
        });
        if (!response.ok) return empty;
        const result = await response.json();
        if (!Array.isArray(result?.items)) return empty;
        return {
          items: result.items.filter(
            item => typeof item?.text === 'string' && wanted.delete(item.key),
          ),
          cache: result.mock !== true,
        };
      } catch {
        return empty;
      }
    })();
    return new Promise(resolve => {
      const stop = () => resolve(empty);
      signal.addEventListener('abort', stop, { once: true });
      pending.then(result => {
        signal.removeEventListener('abort', stop);
        resolve(result);
      });
    });
  }

  return {
    request,
    get: key => entries().get(key),
    remember,
    clear,
    storageBroken: () => broken,
    alias: name => aliasEntries().get(name),
    aliasTaken,
    rememberAlias,
  };
}
