import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { voiceGatewayPlugin } from '../../vite.config.js';

const index = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const meta = 'name="voice-gateway" content=""';

test('未设网关时原样返回网页', () => {
  const old = process.env.VOICE_GATEWAY;
  delete process.env.VOICE_GATEWAY;
  try {
    assert.equal(voiceGatewayPlugin().transformIndexHtml(index), index);
    assert.equal(voiceGatewayPlugin('').transformIndexHtml(index), index);
  } finally {
    if (old !== undefined) process.env.VOICE_GATEWAY = old;
  }
});

test('配置网关后只替换真实入口中的空地址', () => {
  const plugin = voiceGatewayPlugin('/api/voice');
  assert.ok(index.includes(meta));
  assert.equal(
    plugin.transformIndexHtml(index),
    index.replace(meta, 'name="voice-gateway" content="/api/voice"'),
  );
});

test('网关值不合法或入口的 meta 已变更时拒绝构建', () => {
  for (const value of ['/a"b', '/a b', '<x>']) {
    assert.throws(() => voiceGatewayPlugin(value).transformIndexHtml(index), /VOICE_GATEWAY/);
  }
  assert.throws(() => voiceGatewayPlugin('/api/voice').transformIndexHtml('<head/>'), /meta/);
});
