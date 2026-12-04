import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { launch, open, root, serve } from './browser.js';
import { PLAYLOG_KEY } from '../../src/platform/playlog.js';

test('试玩记录：手记打开计数，能从进度页导出和清空，不改游戏进度', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const outDir = '.cache/playlog-browser';
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', outDir],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, outDir));
  t.after(() => server.close());
  for (const touch of [false, true]) {
    const { page, errors } = await open(browser, server.address().port, {
      viewport: touch ? { width: 844, height: 390 } : { width: 1280, height: 720 },
      hasTouch: touch,
      acceptDownloads: true,
    });
    await page.locator('[data-do="journal"]:visible').first().click();
    await page.locator('[data-do="saves"]:visible').first().click();
    const download = page.waitForEvent('download');
    await page.locator('[data-do="exportPlaylog"]').click();
    const file = await download;
    assert.equal(file.suggestedFilename(), '稻-试玩记录.json');
    const data = JSON.parse(await readFile(await file.path(), 'utf8'));
    assert.ok(data.summary.day >= 1);
    assert.ok(data.events.some(e => e.what === 'panel' && e.panel === 'journal'));
    assert.doesNotMatch(JSON.stringify(data), /sessionId|startedAt/);
    const before = await page.evaluate(() => window.__dao.game.save());
    await page.locator('[data-do="clearPlaylog"]').click();
    await page.locator('[data-do="clearPlaylogNow"]').click();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), PLAYLOG_KEY), null);
    assert.deepEqual(await page.evaluate(() => window.__dao.game.save()), before);
    await page.locator('[data-do="exportPlaylog"]').click();
    await page.getByText('还没有试玩记录。').waitFor();
    assert.deepEqual(errors, []);
    await page.context().close();
  }
});
