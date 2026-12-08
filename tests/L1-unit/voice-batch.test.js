import assert from 'node:assert/strict';
import test from 'node:test';
import { createNarrationVoice } from '../../src/app/voice.js';

const items = Array.from({ length: 30 }, (_, n) => ({
  key: 'greet.38.shi.' + n,
  genre: 'greet',
  speaker: 'shi',
  facts: { topic: 'early' },
  fallback: '来坐。',
  allowed: ['石伯'],
  limit: 16,
}));

test('过夜拆为依次三批，第二批失败不影响前后两批', async () => {
  const started = [];
  const cache = new Map();
  const done = [];
  const transport = {
    get: key => cache.get(key),
    remember: (key, text) => cache.set(key, text),
    request(batch) {
      started.push(batch.length);
      return new Promise((resolve, reject) =>
        done.push(ok =>
          ok
            ? resolve({ items: batch.map(({ key }) => ({ key, text: '歇一歇。' })), cache: true })
            : reject(Error('第二批失败')),
        ),
      );
    },
  };
  const url = '/api/voice';
  const game = { ask: query => (query === 'narrate.requests' ? items : { ok: true }) };
  const voice = createNarrationVoice({ game, url, transport });
  await voice.overnight(1);
  assert.deepEqual(started, [12]);
  assert.equal(voice.line(items[24]).ai, false);
  done[0](true);
  await new Promise(setImmediate);
  assert.deepEqual(started, [12, 12]);
  assert.equal(voice.line(items[0]).ai, true);
  done[1](false);
  await new Promise(setImmediate);
  assert.deepEqual(started, [12, 12, 6]);
  done[2](true);
  await new Promise(setImmediate);
  assert.equal(voice.line(items[12]).ai, false);
  assert.equal(voice.line(items[24]).ai, true);
  assert.equal(cache.size, 18);
});

test('即时调用拆批后按批次计日限，不发送超过剩余额度的尾批', async () => {
  const batches = [];
  const voice = createNarrationVoice({
    game: { ask: () => ({ day: 38 }) },
    url: '/api/voice',
    transport: {
      get() {},
      async request(batch) {
        batches.push(batch.length);
        return { items: [] };
      },
    },
  });
  for (let i = 0; i < 29; i++) await voice.now([items[0]]);
  await voice.now(items);
  await voice.now(items);
  assert.equal(batches.length, 30);
  assert.equal(batches.at(-1), 12);
});
