import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { launch } from './browser.js';
import { scenePacks } from '../../tools/village-sim.mjs';
import { evaluate } from '../../tools/scene-trial.mjs';

test('选完开头看自己的续篇，换选后导出两条独立评分', async t => {
  const browser = await launch();
  if (!browser) return t.skip('未安装 Chrome');
  try {
    const { reader, data, key } = await evaluate(scenePacks());
    assert.equal(data.requests, 52);
    assert.equal(new Set(data.trials.map(t => t.row.pack.lead.id)).size, 6);
    assert.doesNotMatch(reader, /手写|离线样例|拒稿|判定线|逐字命中|好感增加|更显|原村况/);
    assert.match(key, /不同开头随机配对/);
    const events = new Map();
    for (const x of data.trials) {
      assert.equal(x.paths.length, 3);
      if (events.has(x.i)) assert.deepEqual(x.input.event, events.get(x.i));
      events.set(x.i, x.input.event);
    }
    const file = '.cache/test-scene-play/盲读.html';
    await mkdir('.cache/test-scene-play', { recursive: true });
    await writeFile(file, reader);
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.goto(pathToFileURL(file).href);
    const click = s => page.locator(s).first().click();
    const rate = field => click('[data-field="' + field + '"][data-value="2"]');
    await page.fill('#who', '小禾');
    assert.ok(await page.locator('[data-pick]').first().isDisabled());
    await rate('hesitate');
    await click('.card');
    assert.equal(await page.locator('#sequel').count(), 0);
    await click('[data-pick="0"]');
    assert.ok((await page.innerText('#result')).includes(data.trials[0].paths[0].chosen.result));
    const original = await page.innerText('#sequel');
    for (const field of ['echo', 'surprise', 'worth']) await rate(field);
    await page.fill('#note', '第一条');
    await page.reload();
    assert.equal(await page.innerText('#sequel'), original);
    await click('#change');
    await click('[data-pick="1"]');
    assert.notEqual(await page.innerText('#sequel'), original);
    for (const field of ['echo', 'surprise', 'worth', 'difference']) await rate(field);
    const [download] = await Promise.all([page.waitForEvent('download'), click('#exp')]);
    const rows = (await readFile(await download.path(), 'utf8')).split('\r\n');
    assert.equal(rows.length, 3);
    assert.match(rows[1], /小禾.*首次.*第一条/);
    assert.match(rows[2], /换选.*"","","2","2","2","2"/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
