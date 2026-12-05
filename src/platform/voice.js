const storageKey = 'dao.voice.v1';
const capacity = 400;

function browserStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function read(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(storageKey) ?? '[]');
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
  let cleared = false;
  let broken = false;
  function entries() {
    return new Map([...(cleared ? [] : read(storage)), ...memory]);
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
  function clear() {
    memory.clear();
    cleared = true;
    try {
      storage?.removeItem(storageKey);
    } catch {
      // 浏览器禁存储时，这次打开的页面仍然可以清掉内存里的话。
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

  return { request, get: key => entries().get(key), remember, clear, storageBroken: () => broken };
}
