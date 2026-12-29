import assert from 'node:assert/strict';
import test from 'node:test';
import { reasonText, whyOk } from '../../src/sim/reason-text.js';
import { AI_KEYS } from '../../src/content/traits.js';

test('见闻存的缘由只收打分里会出的项，最多三项、不重复', () => {
  assert.equal(whyOk([]), true);
  assert.equal(whyOk(['ai.social', 'at.opinion', 'strain']), true);
  assert.equal(whyOk(['roll']), true);
  for (const key of AI_KEYS) assert.equal(whyOk(['ai.' + key]), true);
  assert.equal(whyOk(['ai.social', 'ai.social']), false);
  assert.equal(whyOk(['ai.social', 'ai.honor', 'at.opinion', 'roll']), false);
  assert.equal(whyOk(['base']), false);
  assert.equal(whyOk(['ai.nope']), false);
  assert.equal(whyOk(['at.nope']), false);
  assert.equal(whyOk(['strain.x']), false);
  assert.equal(whyOk('ai.greed'), false);
  assert.equal(whyOk([1]), false);
});

test('缘由按那件事的权重说成人话，局面没办成取往下拉的缘由', () => {
  assert.equal(
    reasonText('chat', ['ai.social', 'at.opinion']),
    '（大概是因为爱跟人走动、跟对方处得来）',
  );
  assert.equal(reasonText('treat', ['ai.greed']), '（大概是因为不贪这点）');
  assert.equal(reasonText('withdraw', ['ai.social']), '（大概是因为不爱跟人来往）');
  assert.equal(reasonText('reliefQuiet', ['ai.greed']), '（大概是因为不贪这点）');
  assert.equal(
    reasonText('year.flood', ['at.temper', 'strain', 'roll']),
    '（大概是因为这事正合性子、顺着性子、赶巧了）',
  );
  assert.equal(reasonText('scene.missed.year', ['at.temper']), '（大概是因为这事不合性子）');
  assert.equal(reasonText('scene.missed.year', ['at.stress']), '（大概是因为心里正烦）');
  assert.equal(reasonText('scene.missed.year', ['at.free']), '（大概是因为当时腾不出手）');
  assert.equal(reasonText('scene.missed.year', ['at.present']), '（大概是因为当时没人在场）');
  assert.equal(reasonText('scene.missed.year', ['strain']), '（大概是因为违着性子）');
  assert.equal(reasonText('scene.missed.year', ['roll']), '（大概是因为不太凑巧）');
  assert.equal(reasonText('scene.missed.year', ['roll'], true), '（大概是因为赶巧了）');
});

test('认不出的动作或没有权重的项不说缘由', () => {
  assert.equal(reasonText('chat', []), '');
  assert.equal(reasonText('chat', ['at.stress']), '');
  assert.equal(reasonText('nope', ['ai.greed']), '');
  assert.equal(reasonText('chat', null), '');
});
