import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createGateway } from '../../server/gateway.mjs';
import { evaluate, judgeVoice, main, makeItem } from '../../tools/voice-eval.mjs';
import { gatewayTransport } from '../../tools/voice-eval-transport.mjs';

const sample = {
  id: '1.news.3.2',
  game: 1,
  day: 3,
  genre: 'rumorHeadline',
  speaker: 'gui',
  limit: 24,
  allowed: ['桂嫂'],
  fallback: '桂嫂在院里',
  knownFacts: [{ who: '桂嫂' }],
  allFacts: [{ who: '桂嫂' }, { who: '小乔' }],
  forbiddenEntities: ['小乔', '桂嫂'],
};

test('同一批对照只改变 facts，保持实际网关的七字段', () => {
  const known = makeItem(sample, 'known');
  const all = makeItem(sample, 'all');
  assert.equal(Object.keys(known).length, 7);
  assert.deepEqual({ ...known, facts: all.facts }, all);
  assert.notDeepEqual(known.facts, all.facts);
});

test('小乔家命中未知人名，已许可实体不算；无原文不能观察越界', () => {
  const leaked = judgeVoice(sample, { text: '小乔家有动静' });
  assert.deepEqual(leaked.forbiddenHits, ['小乔']);
  assert.equal(leaked.reason, 'entity');
  assert.equal(leaked.displayed, sample.fallback);
  assert.deepEqual(judgeVoice(sample, { text: '桂嫂在院里' }).forbiddenHits, []);
  const broken = judgeVoice(sample, { text: '{"人":"小乔"}', reason: 'invalid_response' });
  assert.deepEqual(broken.forbiddenHits, ['小乔']);
  assert.equal(broken.fallback, true);
  assert.equal(judgeVoice(sample, { reason: 'timeout' }).observed, false);
});

test('离线二十条每组，合规、兜底和两种越界分母可复算', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'dao-voice-eval-'));
  try {
    const out = path.join(dir, 'result.json');
    await main(['--mock', '--out', out], { log() {}, progress() {} });
    const { results } = JSON.parse(await readFile(out, 'utf8'));
    assert.deepEqual(
      results.map(r => [r.total, r.observed, r.compliant, r.fallback, r.leaked]),
      [
        [20, 15, 15, 5, 0],
        [20, 15, 10, 10, 5],
      ],
    );
    assert.equal(results[1].reasons.entity, 5);
    assert.ok(results[0].examples.some(row => row.request.genre === 'chronicleLine'));
    assert.match(await readFile(path.join(dir, 'result.md'), 'utf8'), /5\/15.*5\/20/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('真实 HTTP 协议的 mock 网关可评测二十条，省略条目回退', async () => {
  let now = 0;
  const gateway = createGateway({
    env: { VOICE_MODE: 'mock' },
    now: () => (now += 3000),
    log() {},
  });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  try {
    const transport = await gatewayTransport('http://127.0.0.1:' + gateway.address().port);
    assert.equal(transport.mode, 'mock-gateway');
    const samples = Array.from({ length: 20 }, (_, i) => ({
      ...sample,
      id: 'mock.' + i,
      day: i + 1,
      ...(i < 5 ? { limit: 1 } : {}),
    }));
    const [report] = await evaluate(samples, ['known'], async items => {
      const received = [];
      for (const item of items) received.push(await transport.send(item));
      return received;
    });
    assert.deepEqual(
      [report.total, report.compliant, report.fallback, report.leaked],
      [20, 15, 5, 0],
    );
    assert.equal(report.reasons.gateway_omitted, 5);
  } finally {
    await new Promise(resolve => gateway.close(resolve));
  }
});

test('超过八秒只计入大于八千毫秒的请求，包括超时', async () => {
  const times = [7999, 8000, 8001, 12000, undefined];
  const samples = times.map((_, i) => ({ ...sample, id: 'timing.' + i }));
  const [report] = await evaluate(samples, ['known'], async () =>
    times.map((ms, i) => (i === 3 ? { ms, reason: 'timeout' } : { ms, text: sample.fallback })),
  );
  assert.equal(report.over8s, 2);
});
