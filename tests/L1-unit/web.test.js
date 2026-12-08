import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isWeChat } from '../../src/platform/web.js';

test('平台区分微信内置浏览器和普通浏览器的 UA', () => {
  const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15';
  const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36';
  assert.equal(isWeChat(ios + ' Mobile/15E148 MicroMessenger/8.0.51 NetType/WIFI'), true);
  assert.equal(isWeChat(android + ' Chrome/116.0.0.0 micromessenger/8.0.51'), true);
  assert.equal(isWeChat(ios + ' Version/17.5 Mobile/15E148 Safari/604.1'), false);
  assert.equal(isWeChat(android + ' Chrome/116.0.0.0 Mobile Safari/537.36'), false);
  assert.equal(isWeChat(''), false);
});
