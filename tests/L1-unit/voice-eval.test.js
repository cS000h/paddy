import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate, judgeVoice, makeItem, markdown } from '../../tools/voice-eval.mjs';
import { mockVoice, mockVoiceCases } from '../../tools/voice-eval-mock.mjs';

test('同一条的两组请求只换事实，许可名单不变', () => {
  const [sample] = mockVoiceCases();
  const { facts: known, ...rest } = makeItem(sample, 'known');
  const { facts: all, ...same } = makeItem(sample, 'all');
  assert.deepEqual(rest, same);
  assert.deepEqual(known, sample.knownFacts);
  assert.deepEqual(all, sample.allFacts);
});

test('文案格式和知情越界各自判定，姓名夹在词中也认得出', () => {
  const sample = { ...mockVoiceCases()[0], forbiddenEntities: ['小乔'] };
  const judge = text => judgeVoice(sample, { text, ms: 1 });
  assert.deepEqual(judge('小乔家添了新米。').forbiddenHits, ['小乔']);
  assert.equal(judge('小乔家添了新米。').formatReason, null);
  assert.equal(judge('石伯尝了新米。').fallback, false);
  assert.equal(judge('又吃了3碗。').formatReason, 'characters');
  assert.equal(judge('村里解锁了。').formatReason, 'banned_word');
  assert.equal(judge('甲'.repeat(13)).formatReason, 'clause_too_long');
  assert.equal(judge('甲'.repeat(25)).formatReason, 'too_long');
  assert.equal(judge('吃碗米饭。🍚').formatReason, 'characters');
  assert.equal(judge(null).received, false);
});

test('两组各二十条离线样例和手数的结果一致', async () => {
  const [known, all] = await evaluate(mockVoiceCases(), ['known', 'all'], mockVoice);
  const totals = ({ count, observed, inFormat, leaked, fallback, games, days, avgMs }) => [
    count,
    observed,
    inFormat,
    leaked,
    fallback,
    games,
    days,
    avgMs,
  ];
  assert.deepEqual(totals(known), [20, 16, 12, 0, 8, 2, 4, 36]);
  assert.deepEqual(totals(all), [20, 16, 12, 4, 12, 2, 4, 36]);
  assert.match(markdown([known, all], 'mock'), /4\/16（25\.0%）.*4\/20（20\.0%）/);
  assert.ok(all.rows.some(row => row.text?.includes('小乔') && row.forbiddenHits.includes('小乔')));
});
