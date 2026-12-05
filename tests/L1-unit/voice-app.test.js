import assert from 'node:assert/strict';
import test from 'node:test';
import { createNarrationVoice } from '../../src/app/voice.js';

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

function testbed(request, url = '/api/voice', cache = new Map()) {
  const game = {
    ask(query, key, text) {
      if (query === 'narrate.requests') return [item];
      if (query === 'narrate.morning') return { headline: item, tea: true };
      return { ok: key === item.key && text === clean };
    },
  };
  const transport = {
    request,
    get: key => cache.get(key),
    remember: (key, text) => cache.set(key, text),
  };
  return createNarrationVoice({ game, url, transport });
}

test('离线默认不发请求，未校验成功保留规则原句', async () => {
  const offline = testbed(assert.fail, '');
  await offline.overnight();
  assert.deepEqual(offline.voiceText(item), { text: item.fallback, ai: false });
  const invalid = testbed(async () => ({ items: [{ key: item.key, text: '3' }], cache: true }));
  await invalid.overnight();
  assert.equal(invalid.rejected(), 1);
  assert.deepEqual(invalid.voiceText(item), { text: item.fallback, ai: false });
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
  assert.equal(app.voiceText(item).ai, false);
  settle({ items: [{ key: item.key, text: clean }], cache: true });
  await new Promise(setImmediate);
  await app.overnight();
  assert.equal(calls, 1);
  assert.deepEqual(app.voiceText(item), { text: clean, ai: true });
  assert.equal(app.voiceText({ ...item, facts: [{ act: 'dish' }] }).ai, false);
  assert.equal(app.decorateModal({ kind: 'tea', line: item.fallback }).line, clean);
  assert.equal(app.decorateModal({ kind: 'tea', line: '另有一件事' }).ai, undefined);
  assert.equal(
    app.morningNotes([{ title: '村口风闻', text: item.fallback }])[0].voiceLines[0].ai,
    true,
  );
});

test('模拟句在当前页面可用，标注 AI 写且新实例读不到', async () => {
  const storage = new Map();
  const app = testbed(
    async () => ({ items: [{ key: item.key, text: clean }], cache: false }),
    '/api/voice',
    storage,
  );
  await app.overnight();
  assert.deepEqual(app.voiceText(item), { text: clean, ai: true });
  assert.equal(storage.size, 0);
  const reload = testbed(assert.fail, '/api/voice', storage);
  assert.deepEqual(reload.voiceText(item), { text: item.fallback, ai: false });
});
