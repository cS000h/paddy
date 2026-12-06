import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';
import { KEY } from '../../src/platform/storage.js';
import { newGame, settle, stocked } from '../helpers.js';
import { frames, launch } from './browser.js';

test('出锅先有品鉴，模拟网关补文案和别名，离开后迟回不再打开小窗', async () => {
  const server = await createServer({
    server: { host: '127.0.0.1', port: 0 },
    logLevel: 'silent',
    plugins: [
      {
        name: 'test-stove-voice',
        transformIndexHtml: html =>
          html.replace(
            'name="voice-gateway" content=""',
            'name="voice-gateway" content="/api/voice"',
          ),
      },
    ],
  });
  await server.listen();
  const browser = await launch();
  assert.ok(browser);
  try {
    const seed = newGame(42);
    settle(seed);
    const save = stocked(seed, { ginger: 5, wood: 5 }).save();
    const page = await browser.newPage({ viewport: { width: 1260, height: 780 } });
    await page.addInitScript(
      ([key, data]) => localStorage.setItem(key, JSON.stringify(data)),
      [KEY, save],
    );
    const batches = [];
    await page.route('**/api/voice', route => {
      const { items } = route.request().postDataJSON();
      return new Promise(resolve =>
        batches.push(async () => {
          await route.fulfill({
            json: {
              items: items.map(item => ({
                key: item.key,
                text:
                  item.genre === 'newDishName'
                    ? '暖姜盏'
                    : item.genre === 'dishCritique'
                      ? '火稳，吃来清香'
                      : item.fallback,
              })),
            },
          });
          resolve();
        }),
      );
    });
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/?debug');
    await page.waitForFunction(() => window.__dao?.world.scene()?.player);
    await page.evaluate(() => window.__dao.intents.emit('tap', { x: 10 * 16 + 8, y: 8 * 16 + 8 }));
    await frames(page, 1200);
    await page.evaluate(() => {
      window.__dao.shell.set({ modal: { kind: 'kitchen', items: ['ginger'], method: 'roast' } });
    });
    await page.locator('[data-do="cookPlain"]').click();
    const cooked = page.locator('[data-kind="cooked"]');
    const critique = cooked.locator('.stove-critique');
    await critique.waitFor();
    assert.match(await critique.innerText(), /火候平稳/);
    assert.equal(await cooked.locator('.voice-label').count(), 0);
    assert.equal(batches.length, 1);
    await batches[0]();
    await critique.getByText('AI 生成').waitFor();
    assert.match(await critique.innerText(), /火稳，吃来清香/);
    await cooked.getByText('暖姜盏', { exact: false }).first().waitFor();
    await page.locator('[data-do="cookedBack"]').click();
    await page.locator('[data-do="recipes"]').click();
    await page.getByText('暖姜盏', { exact: false }).first().waitFor();
    await page.locator('[data-do="backKitchen"]').click();
    await page.evaluate(() => {
      window.__dao.shell.set({ modal: { kind: 'kitchen', items: ['ginger'], method: 'roast' } });
    });
    await page.locator('[data-do="cookPlain"]').click();
    await critique.waitFor();
    await page.locator('[data-do="cookedBack"]').click();
    assert.equal(batches.length, 2);
    const response = page.waitForResponse(res => res.url().endsWith('/api/voice'));
    await batches[1]();
    await (await response).finished();
    assert.equal(await cooked.count(), 0);
  } finally {
    await browser.close();
    await server.close();
  }
});
