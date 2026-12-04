import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createGateway } from '../../server/gateway.mjs';
import { createVoice } from '../../src/platform/voice.js';

const item = {
  key: 'news.38.57',
  genre: 'rumorHeadline',
  speaker: 'shi',
  facts: { thing: '新米' },
  limit: 24,
  allowed: ['新米'],
  fallback: '新米下来了。',
};

async function run(t, config = {}) {
  const server = createGateway({ log: () => {}, ...config });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/voice';
  const post = items => fetch(url, { method: 'POST', body: JSON.stringify({ items }) });
  return { url, post };
}

test('网关校验批量协议、来源、尺寸和次数', async t => {
  const { url, post } = await run(t, { env: { VOICE_ORIGINS: 'https://example.test' } });
  assert.deepEqual(await (await fetch(url)).json(), { mode: 'mock', model: 'deepseek-flash' });
  const preflight = await fetch(url, {
    method: 'OPTIONS',
    headers: { Origin: 'https://example.test' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://example.test');
  assert.equal((await fetch(url, { headers: { Origin: 'https://other.test' } })).status, 403);
  assert.deepEqual(await (await post([item])).json(), {
    items: [{ key: item.key, text: item.fallback }],
  });
  assert.equal((await post([{ ...item, requestKey: 'old' }])).status, 400);
  assert.equal((await post([{ ...item, genre: { toString: null } }])).status, 400);
  assert.equal((await post([item, item])).status, 400);
  assert.equal(
    (await post(Array.from({ length: 13 }, (_, i) => ({ ...item, key: 'x' + i })))).status,
    400,
  );
  assert.equal((await post([{ ...item, facts: { long: '字'.repeat(12_000) } }])).status, 413);
  for (let i = 0; i < 24; i++) assert.equal((await post([item])).status, 200);
  assert.equal((await post([item])).status, 429);
});

test('真网关模式保留合格文字，超时、超限和关闭有兜底', async t => {
  const logs = [];
  const output = ['村里解锁了。', '新米下来了。', '谷子熟了。'];
  let calls = 0;
  const { post } = await run(t, {
    env: { DEEPSEEK_API_KEY: 'test-key', VOICE_DAILY: '4' },
    timeoutMs: 100,
    log: log => logs.push(log),
    fetch: async () => {
      const text = output[calls++];
      if (!text) return new Promise(() => {});
      return Response.json({ choices: [{ message: { content: JSON.stringify({ text }) } }] });
    },
  });
  const other = { ...item, key: 'news.38.58' };
  assert.deepEqual(await (await post([item, other])).json(), {
    items: [{ key: other.key, text: output[1] }],
  });
  assert.deepEqual(await (await post([item, other])).json(), {
    items: [{ key: item.key, text: output[2] }],
  });
  assert.equal((await post([item])).status, 429);
  assert.equal(calls, 4);
  assert.deepEqual(Object.keys(logs[0]), ['at', 'count', 'ms', 'ok']);
  assert.doesNotMatch(JSON.stringify(logs), /test-key|新米/);
  const off = await run(t, { env: { VOICE_MODE: 'off' }, fetch: assert.fail });
  assert.deepEqual(await (await off.post([item])).json(), { items: [] });
});

test('浏览器默认离线，只存采纳的话，缓存满了丢最旧的', async () => {
  let saved;
  const storage = {
    getItem: () => saved,
    setItem: (_, value) => {
      saved = value;
    },
    removeItem: () => {
      saved = undefined;
    },
  };
  assert.deepEqual(await createVoice({ fetch: assert.fail }).request([item]), []);
  const voice = createVoice({
    storage,
    url: '/api/voice',
    fetch: async (_, init) => {
      assert.deepEqual(JSON.parse(init.body), { items: [item] });
      return Response.json({
        items: [
          { key: 'extra', text: '多出的话' },
          { key: item.key, text: item.fallback },
        ],
      });
    },
  });
  assert.deepEqual(await voice.request([item]), [{ key: item.key, text: item.fallback }]);
  assert.equal(voice.get(item.key), undefined);
  voice.remember(item.key, item.fallback);
  assert.equal(createVoice({ storage }).get(item.key), item.fallback);
  for (let i = 0; i < 400; i++) voice.remember('key' + i, '一句话');
  assert.equal(voice.get(item.key), undefined);
  assert.equal(voice.get('key399'), '一句话');
  voice.clear();
  assert.equal(createVoice({ storage }).get('key399'), undefined);
});

test('请求超时、断网、无效回包和浏览器禁存储都能继续', async () => {
  for (const fetch of [
    () => new Promise(() => {}),
    async () => {
      throw new Error('offline');
    },
    async () => new Response('不是 JSON'),
  ]) {
    const voice = createVoice({ url: '/api/voice', timeoutMs: 12, fetch });
    const keepAlive = setTimeout(() => {}, 30);
    assert.deepEqual(await voice.request([item]), []);
    clearTimeout(keepAlive);
  }
  const unavailable = () => {
    throw new Error('blocked');
  };
  const voice = createVoice({ storage: { getItem: unavailable, setItem: unavailable } });
  voice.remember(item.key, item.fallback);
  assert.equal(voice.get(item.key), item.fallback);
  voice.clear();
  assert.equal(voice.get(item.key), undefined);
});
