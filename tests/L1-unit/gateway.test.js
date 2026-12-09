import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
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

test('网关丢掉聊天回包里的越界人名和超过三十字的句子', async () => {
  const chat = {
    ...item,
    key: 'chat.1.shi.0',
    genre: 'chat',
    facts: { mood: 'ok' },
    limit: 30,
    allowed: [],
    fallback: '坐一会儿。',
  };
  const replies = ['桂嫂来了。', '好。'.repeat(15) + '好', '好。'.repeat(15)];
  const items = replies.map((_, index) => ({ ...chat, key: `chat.1.shi.${index}` }));
  const server = createGateway({
    env: { VOICE_MODE: 'deepseek', DEEPSEEK_API_KEY: 'test-key' },
    log: () => {},
    fetch: async () => {
      const text = replies.shift();
      return Response.json({ choices: [{ message: { content: JSON.stringify({ text }) } }] });
    },
  });
  // 直接调用服务器的请求监听器，走完整校验但不打开套接字。
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ items }))]), {
    url: '/api/voice',
    method: 'POST',
    headers: {},
    socket: { remoteAddress: 'test' },
  });
  let status;
  let body;
  await server.listeners('request')[0](req, {
    setHeader() {},
    writeHead(code) {
      status = code;
    },
    end(text) {
      body = JSON.parse(text);
    },
  });
  assert.equal(status, 200);
  assert.deepEqual(body, { items: [{ key: items[2].key, text: '好。'.repeat(15) }] });
});

async function run(t, config = {}) {
  const server = createGateway({ log: () => {}, ...config });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/voice';
  const post = (items, headers) =>
    fetch(url, { method: 'POST', headers, body: JSON.stringify({ items }) });
  return { url, post };
}

function readStatic(base, pathname, method = 'GET', encoding) {
  // fetch 会自动解压，这里直接读线上传输的字节来核对长度。
  const headers = encoding ? { 'Accept-Encoding': encoding } : {};
  return new Promise((resolve, reject) => {
    request(new URL(pathname, base), { method, headers }, async response => {
      try {
        const chunks = [];
        for await (const chunk of response) chunks.push(chunk);
        resolve({
          status: response.statusCode,
          headers: response.headers,
          body: Buffer.concat(chunks),
        });
      } catch (error) {
        reject(error);
      }
    })
      .on('error', reject)
      .end();
  });
}

test('网关按静态资源版本缓存，协商压缩并为 HEAD 保留 GET 的响应头', async t => {
  const folder = await mkdtemp(path.join(tmpdir(), 'dao-static-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await mkdir(path.join(folder, 'assets'));
  const asset = '/assets/play-B8_jkT-x.js';
  const script = Buffer.from('console.log("进村");\n'.repeat(100));
  const html = '<title>稻</title>';
  const font = '/assets/noto-C9_jkT-x.woff2';
  await Promise.all([
    writeFile(path.join(folder, asset), script),
    writeFile(path.join(folder, font), 'font'),
    writeFile(path.join(folder, 'assets/plain.css'), 'body {}'),
    writeFile(path.join(folder, 'index.html'), html),
  ]);
  const { url } = await run(t, { env: { VOICE_STATIC: folder } });
  const immutable = 'public, max-age=31536000, immutable';
  for (const pathname of ['/', '/index.html']) {
    const response = await readStatic(url, pathname);
    assert.equal(response.headers['cache-control'], 'no-cache');
    assert.equal(response.body.toString(), html);
  }
  const css = await readStatic(url, '/assets/plain.css', 'GET', 'gzip');
  assert.equal(css.headers['cache-control'], immutable);
  assert.equal(gunzipSync(css.body).toString(), 'body {}');
  const fontResponse = await readStatic(url, font, 'GET', 'br');
  assert.equal(fontResponse.headers['cache-control'], immutable);
  assert.equal(fontResponse.headers['content-encoding'], undefined);

  for (const [accept, encoding, decode] of [
    [undefined, undefined, body => body],
    ['gzip, br;q=0', 'gzip', gunzipSync],
    ['gzip;q=0.5, br', 'br', brotliDecompressSync],
    ['gzip;q=0, br;q=0', undefined, body => body],
  ]) {
    const get = await readStatic(url, asset, 'GET', accept);
    assert.equal(get.status, 200);
    assert.equal(get.headers['cache-control'], immutable);
    assert.equal(get.headers.vary, 'Accept-Encoding');
    assert.equal(get.headers['content-encoding'], encoding);
    assert.equal(Number(get.headers['content-length']), get.body.length);
    assert.deepEqual(decode(get.body), script);

    const head = await readStatic(url, asset, 'HEAD', accept);
    assert.equal(head.status, 200);
    assert.equal(head.body.length, 0);
    for (const name of ['cache-control', 'vary', 'content-encoding', 'content-length']) {
      assert.equal(head.headers[name], get.headers[name]);
    }
  }

  const first = await readStatic(url, '/', 'GET', 'gzip');
  assert.equal(gunzipSync(first.body).toString(), html);
  await writeFile(path.join(folder, 'index.html'), '<title>村</title>');
  const updated = await readStatic(url, '/', 'GET', 'gzip');
  assert.equal(gunzipSync(updated.body).toString(), '<title>村</title>');
});

test('网关校验批量协议、来源、尺寸和次数', async t => {
  const off = await run(t, { env: { DEEPSEEK_API_KEY: 'test-key' }, fetch: assert.fail });
  assert.deepEqual(await (await fetch(off.url)).json(), { mode: 'off', model: 'deepseek-flash' });
  assert.deepEqual(await (await off.post([item])).json(), { items: [] });

  const { url, post } = await run(t, {
    env: { VOICE_MODE: 'mock', VOICE_ORIGINS: 'https://example.test' },
    now: () => 0,
  });
  const preflight = await fetch(url, {
    method: 'OPTIONS',
    headers: { Origin: 'https://example.test' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://example.test');
  assert.equal((await fetch(url, { headers: { Origin: 'https://other.test' } })).status, 403);
  assert.deepEqual(await (await post([item])).json(), {
    items: [{ key: item.key, text: item.fallback }],
    mock: true,
  });
  assert.equal((await post([{ ...item, requestKey: 'old' }])).status, 400);
  assert.equal((await post([{ ...item, genre: { toString: null } }])).status, 400);
  assert.equal((await post([item, item])).status, 400);
  assert.equal((await post([{ ...item, allowed: Array(17).fill('新米') }])).status, 400);
  assert.equal((await post([{ ...item, genre: 'agroTip' }])).status, 400);
  assert.equal(
    (await post(Array.from({ length: 13 }, (_, i) => ({ ...item, key: 'x' + i })))).status,
    400,
  );
  assert.equal((await post([{ ...item, facts: { long: '字'.repeat(12_000) } }])).status, 413);
  for (let i = 0; i < 22; i++) assert.equal((await post([item])).status, 200);
  assert.equal((await post([item])).status, 429);
});

test('只在可信反向代理后按转发的首个来客地址分别限流', async t => {
  const trusted = await run(t, {
    env: { VOICE_MODE: 'mock', VOICE_TRUST_PROXY: '1' },
    now: () => 0,
  });
  const direct = await run(t, { env: { VOICE_MODE: 'mock' }, now: () => 0 });
  const first = { 'x-forwarded-for': '1.1.1.1, 10.0.0.1' };
  for (let i = 0; i < 30; i++) {
    assert.equal((await trusted.post([item], first)).status, 200);
    assert.equal((await direct.post([item])).status, 200);
  }
  assert.equal((await trusted.post([item], first)).status, 429);
  assert.equal(
    (await trusted.post([item], { 'x-forwarded-for': '2.2.2.2, 10.0.0.1' })).status,
    200,
  );
  assert.equal((await direct.post([item], { 'x-forwarded-for': '3.3.3.3' })).status, 429);
});

test('真网关模式保留合格文字，超时、超限和关闭有兜底', async t => {
  const logs = [];
  const output = ['村里解锁了。', '新米下来了。', '谷子熟了。', '', '', '稻熟了。'];
  let calls = 0;
  const { post } = await run(t, {
    env: { DEEPSEEK_API_KEY: 'test-key', VOICE_DAILY: '4', VOICE_MODE: 'deepseek' },
    timeoutMs: 100,
    log: log => logs.push(log),
    fetch: async () => {
      const text = output[calls++];
      if (calls === 4) return new Promise(() => {});
      if (calls === 5) return new Response('', { status: 500 });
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
  assert.deepEqual(await (await post([item])).json(), { items: [] });
  assert.deepEqual(await (await post([item])).json(), {
    items: [{ key: item.key, text: output[5] }],
  });
  // 已响应但违反规则的那条仍占额度，超时与 HTTP 错误才退回。
  assert.equal((await post([item])).status, 429);
  assert.equal(calls, 6);
  assert.deepEqual(Object.keys(logs[0]), ['at', 'count', 'ms', 'ok']);
  assert.doesNotMatch(JSON.stringify(logs), /test-key|新米/);
});

test('网关与浏览器共用实体边界，模拟标记阻止落盘', async t => {
  const text = '河边有条鲫鱼。';
  const { post } = await run(t, {
    env: { VOICE_MODE: 'deepseek', DEEPSEEK_API_KEY: 'test-key' },
    fetch: async () =>
      Response.json({ choices: [{ message: { content: JSON.stringify({ text }) } }] }),
  });
  const allowed = { ...item, key: 'news.38.58', allowed: ['鲫鱼'] };
  assert.deepEqual(await (await post([item, allowed])).json(), {
    items: [{ key: allowed.key, text }],
  });
  const mock = await run(t, { env: { VOICE_MODE: 'mock' } });
  const voice = createVoice({ url: mock.url });
  assert.deepEqual(await voice.request([item]), {
    items: [{ key: item.key, text: item.fallback }],
    cache: false,
  });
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
  assert.deepEqual(await createVoice({ fetch: assert.fail }).request([item]), {
    items: [],
    cache: false,
  });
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
  assert.deepEqual(await voice.request([item]), {
    items: [{ key: item.key, text: item.fallback }],
    cache: true,
  });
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
    async () => new Response('', { status: 503 }),
  ]) {
    const voice = createVoice({ url: '/api/voice', timeoutMs: 12, fetch });
    const keepAlive = setTimeout(() => {}, 30);
    assert.deepEqual(await voice.request([item]), { items: [], cache: false });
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

test('网关默认八秒，浏览器默认十二秒', async t => {
  const timeout = AbortSignal.timeout;
  const used = [];
  t.mock.method(AbortSignal, 'timeout', ms => {
    used.push(ms);
    return timeout(ms);
  });
  const { url } = await run(t, { env: { VOICE_MODE: 'mock' } });
  const voice = createVoice({ url });
  assert.equal((await voice.request([item])).items.length, 1);
  assert.ok(used.includes(8000));
  assert.ok(used.includes(12000));
});

test('上一个 UTC 日的失败不退回今日额度', async t => {
  let now = 0;
  let finish;
  const arrived = Promise.withResolvers();
  let call = 0;
  const { post } = await run(t, {
    env: { VOICE_MODE: 'deepseek', DEEPSEEK_API_KEY: 'test-key', VOICE_DAILY: '1' },
    now: () => now,
    fetch: async () => {
      if (call++ === 0) {
        const first = Promise.withResolvers();
        finish = first.resolve;
        arrived.resolve();
        return first.promise;
      }
      const text = '新米下来了。';
      return Response.json({ choices: [{ message: { content: JSON.stringify({ text }) } }] });
    },
  });
  const yesterday = post([item]);
  await arrived.promise;
  now = 86_400_000;
  assert.equal((await (await post([item])).json()).items.length, 1);
  finish(new Response('', { status: 500 }));
  assert.deepEqual(await (await yesterday).json(), { items: [] });
  assert.equal((await post([item])).status, 429);
});

test('写入失败仍可读到已落盘的句子，恢复写入后清掉错误状态', () => {
  let saved = JSON.stringify([['prior', '旧句']]);
  let blocked = true;
  const storage = {
    getItem: () => saved,
    setItem: (_, value) => {
      if (blocked) throw new Error('quota');
      saved = value;
    },
  };
  const voice = createVoice({ storage });
  voice.remember('recent', '这次的话');
  assert.equal(voice.storageBroken(), true);
  assert.equal(voice.get('prior'), '旧句');
  assert.equal(voice.get('recent'), '这次的话');
  blocked = false;
  voice.remember('newer', '新写的话');
  assert.equal(voice.storageBroken(), false);
  assert.equal(createVoice({ storage }).get('prior'), '旧句');
});

// 宴席三种台词共享网关检查，不需要另开请求路径。
test('模拟网关接受闲聊、迎客和过客三种宴席体裁', async t => {
  const { post } = await run(t, { env: { VOICE_MODE: 'mock' } });
  const rows = ['banter', 'greet', 'passer'].map(genre => ({
    ...item,
    key: genre + '.38.shi.early',
    genre,
    limit: 16,
  }));
  const res = await post(rows);
  assert.equal(res.status, 200);
  assert.deepEqual(
    (await res.json()).items,
    rows.map(({ key, fallback }) => ({
      key,
      text: fallback,
    })),
  );
});
