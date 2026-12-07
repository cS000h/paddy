import assert from 'node:assert/strict';
import test from 'node:test';
import { createNarrationVoice } from '../../src/app/voice.js';
import { createVoice } from '../../src/platform/voice.js';
import { VOICE_REV } from '../../src/content/voice/prompts.js';

const item = {
  key: 'news.38.1',
  speaker: 'gui',
  genre: 'rumorHeadline',
  facts: [{ act: 'reap' }],
  allowed: [],
  limit: 24,
  fallback: '昨天割了稻。',
};
const clean = '昨日稻熟了。';

function testbed(request, url = '/api/voice', cache = new Map(), current = () => item) {
  const game = {
    ask(query, candidate, text) {
      if (query === 'narrate.requests') return [item];
      if (query === 'narrate.morning') return { headline: item, tea: true };
      if (candidate !== current()) return { ok: false, reason: 'stale' };
      return { ok: text === clean };
    },
  };
  const transport = {
    request,
    get: key => cache.get(key),
    remember: (key, text) => cache.set(key, text),
    clear: () => cache.clear(),
  };
  return createNarrationVoice({ game, url, transport });
}

test('离线默认不发请求，未校验成功保留规则原句', async () => {
  const offline = testbed(assert.fail, '');
  await offline.overnight();
  assert.deepEqual(offline.line(item), { text: item.fallback, ai: false, speaker: '桂嫂' });
  const invalid = testbed(async () => ({ items: [{ key: item.key, text: '3' }], cache: true }));
  await invalid.overnight();
  assert.equal(invalid.rejected(), 1);
  assert.deepEqual(invalid.line(item), { text: item.fallback, ai: false, speaker: '桂嫂' });
});

test('网关迟回时过夜先结束，收到以后只缓存通过二次校验的候选', async () => {
  let settle;
  let calls = 0;
  const app = testbed(items => {
    assert.deepEqual(items, [item]);
    calls++;
    return new Promise(resolve => {
      settle = resolve;
    });
  });
  await app.overnight(1);
  assert.equal(app.line(item).ai, false);
  settle({ items: [{ key: item.key, text: clean }], cache: true });
  await new Promise(setImmediate);
  await app.overnight();
  assert.equal(calls, 1);
  assert.deepEqual(app.line(item), { text: clean, ai: true, speaker: '桂嫂' });
  assert.equal(app.line({ ...item, facts: [{ act: 'dish' }] }).ai, false);
  assert.equal(app.decorateModal({ kind: 'tea', line: item.fallback }).line, clean);
  assert.equal(app.decorateModal({ kind: 'tea', line: '另有一件事' }).ai, undefined);
});

test('模拟句在当前页面可用，标注 AI 写且新实例读不到', async () => {
  const storage = new Map();
  const app = testbed(
    async () => ({ items: [{ key: item.key, text: clean }], cache: false }),
    '/api/voice',
    storage,
  );
  await app.overnight();
  assert.deepEqual(app.line(item), { text: clean, ai: true, speaker: '桂嫂' });
  assert.equal(storage.size, 0);
  const reload = testbed(assert.fail, '/api/voice', storage);
  assert.deepEqual(reload.line(item), { text: item.fallback, ai: false, speaker: '桂嫂' });
});

const reply = { items: [{ key: item.key, text: clean }], cache: true };

test('迟到回包来自已换掉的见闻时，只算过期', async () => {
  let current = item;
  let settle;
  const storage = new Map();
  const app = testbed(
    () => new Promise(resolve => (settle = resolve)),
    '/api/voice',
    storage,
    () => current,
  );
  const pending = app.overnight();
  current = { ...item, allowed: ['鲫鱼'] };
  settle(reply);
  await pending;
  assert.equal(app.stale(), 1);
  assert.equal(app.rejected(), 0);
  assert.equal(storage.size, 0);
});

test('清除后丢掉旧批次且允许新一批，不让旧批次清掉正在请求的键', async () => {
  const storage = new Map();
  const pending = [];
  const app = testbed(() => new Promise(resolve => pending.push(resolve)), '/api/voice', storage);
  const old = app.overnight();
  app.clear();
  const fresh = app.overnight();
  pending[0](reply);
  await old;
  assert.equal(storage.size, 0);
  assert.equal(app.line(item).ai, false);

  const duplicate = app.overnight();
  assert.equal(pending.length, 2);
  pending[1](reply);
  await Promise.all([fresh, duplicate]);
  assert.equal(app.line(item).ai, true);
  app.clear();
  assert.equal(storage.size, 0);
  assert.equal(app.line(item).ai, false);
});

test('缓存版本变更使旧句自然失效，新句写入当前版本的键', async () => {
  const fields = [item.key, item.genre, item.speaker, item.facts, item.allowed, item.limit];
  const storage = new Map([
    [JSON.stringify(fields), clean],
    [JSON.stringify([VOICE_REV - 1, ...fields]), clean],
  ]);
  const app = testbed(async () => reply, '/api/voice', storage);
  assert.equal(app.line(item).ai, false);
  await app.overnight();
  assert.equal(storage.get(JSON.stringify([VOICE_REV, ...fields])), clean);
  assert.equal(app.line(item).ai, true);
});

test('离线、缺字段和未命中时读原句，不发二次校验', () => {
  const game = { ask: assert.fail };
  const transport = { get: () => undefined };
  const online = createNarrationVoice({ game, transport, url: '/api/voice' });
  assert.deepEqual(online.line(item), { text: item.fallback, ai: false, speaker: '桂嫂' });
  assert.deepEqual(online.line(null), { text: '', ai: false, speaker: '' });

  const noRead = { get: assert.fail };
  const offline = createNarrationVoice({ game, transport: noRead });
  assert.deepEqual(offline.line(item), { text: item.fallback, ai: false, speaker: '桂嫂' });
  const incomplete = createNarrationVoice({ game, transport: noRead, url: '/api/voice' });
  assert.equal(incomplete.line({ ...item, key: undefined }).text, item.fallback);
  assert.deepEqual(incomplete.line({ ...item, fallback: undefined }), {
    text: '',
    ai: false,
    speaker: '桂嫂',
  });
});

test('缓存句被二次校验退回时显示兜底', () => {
  const game = {
    ask(query, entry, text) {
      assert.equal(query, 'narrate.check');
      assert.equal(entry, item);
      assert.equal(text, clean);
      return { ok: false, reason: 'stale' };
    },
  };
  const transport = { get: () => clean };
  const app = createNarrationVoice({ game, transport, url: '/api/voice' });
  assert.deepEqual(app.line(item), { text: item.fallback, ai: false, speaker: '桂嫂' });
});

test('即时请求按锅去重，清缓存时在途回包作废，同日最多发三十批', async () => {
  let day = 1;
  let calls = 0;
  let resolve;
  const app = createNarrationVoice({
    game: { ask: query => (query === 'clock' ? { day } : { ok: true }) },
    url: '/api/voice',
    transport: {
      get() {},
      remember: assert.fail,
      clear() {},
      request() {
        calls++;
        if (calls > 1) return Promise.resolve({ items: [], cache: false });
        return new Promise(done => {
          resolve = done;
        });
      },
    },
  });
  const pending = app.now([item, item], { onUpdate: assert.fail });
  await app.now([item]);
  assert.equal(calls, 1);
  app.clear();
  resolve({ items: [{ key: item.key, text: clean }], cache: true });
  await pending;
  for (let n = 0; n < 40; n++) await app.now([item]);
  assert.equal(calls, 30);
  day++;
  await app.now([item]);
  assert.equal(calls, 31);
});

test('别名独立落盘，重复别名被拒，模拟别名仅当前实例能读，清除同时清空别名', async () => {
  const store = new Map();
  const storage = {
    getItem: key => store.get(key),
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  };
  let mock = false;
  let text = '暖姜盏';
  const url = '/api/voice';
  const transport = createVoice({
    url,
    storage,
    fetch: async (_url, options) => ({
      ok: true,
      json: async () => ({
        mock,
        items: JSON.parse(options.body).items.map(({ key }) => ({ key, text })),
      }),
    }),
  });
  const game = { ask: query => (query === 'clock' ? { day: 1 } : { ok: true }) };
  const app = createNarrationVoice({ game, url, transport });
  const name = (pot, ordinary) => ({
    ...item,
    key: 'dish.1.' + pot + '.alias',
    genre: 'newDishName',
    facts: { ordinary },
  });
  await app.now([name(1, '烤姜')]);
  assert.equal(createVoice({ storage }).alias('烤姜'), '暖姜盏');
  await app.now([name(2, '炖姜')]);
  assert.equal(app.rejected(), 1);
  assert.equal(app.alias('炖姜'), undefined);
  mock = true;
  text = '热姜盅';
  await app.now([name(3, '姜汤')]);
  assert.equal(app.alias('姜汤'), '热姜盅');
  assert.equal(createVoice({ storage }).alias('姜汤'), undefined);
  app.clear();
  assert.equal(app.alias('姜汤'), undefined);
  assert.equal(createVoice({ storage }).alias('烤姜'), undefined);
});
