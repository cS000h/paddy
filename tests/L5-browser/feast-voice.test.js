import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import test from 'node:test';
import { build } from 'vite';
import { createGateway } from '../../server/gateway.mjs';
import { voiceGatewayPlugin } from '../../vite.config.js';
import { PEOPLE } from '../../src/content/people.js';
import { KEY } from '../../src/platform/storage.js';
import { newGame, settle, must } from '../helpers.js';
import { frames, launch, until } from './browser.js';

const isFeast = r => ['greet', 'banter', 'passer'].includes(r.genre);

function eve() {
  const g = newGame(42);
  settle(g);
  while (g.ask('clock').day < 37) must(g, 'sleep');
  const save = g.save();
  must(g, 'sleep');
  return { save, expected: g.ask('narrate.requests').filter(isFeast) };
}

async function place(page, x, y, action) {
  await page.evaluate(
    ([x, y, action]) => {
      const s = window.__dao.world.scene();
      s.player.stop();
      s.player.px = x * 16 + 8;
      s.player.py = y * 16 + 13;
      s.player.sync();
      s.cameras.main.centerOn(s.player.px, s.player.py);
      if (action) window.__dao.shell.set({ toast: null });
    },
    [x, y, action],
  );
}

async function capture(page, caption, name) {
  if (!process.env.FEAST_VOICE_SHOTS) return;
  const dir = 'docs/images/issue-218';
  await mkdir(dir, { recursive: true });
  await page.waitForFunction(
    value =>
      [...document.querySelectorAll('.caption')].some(
        el => el.textContent.includes(value) && Number(getComputedStyle(el).opacity) > 0.9,
      ),
    await caption.locator('[data-line]').textContent(),
  );
  await page.screenshot({ path: dir + '/' + name + '.png' });
}

async function checkBadge(caption, text, name = '') {
  assert.deepEqual(
    await caption.evaluate(el => ({
      plain: [...el.childNodes]
        .slice(0, -1)
        .map(node => node.textContent)
        .join(''),
      line: el.querySelector('[data-line]').textContent,
      last: el.lastElementChild.matches('.voice-label') && el.lastElementChild.textContent,
    })),
    { plain: name + text, line: text, last: 'AI 生成' },
  );
}

function voiceLine(page, ai, who, text) {
  return page
    .locator('.caption.head[data-who="' + who + '"]')
    .filter({ hasText: text })
    .filter({ [ai ? 'has' : 'hasNot']: page.locator('.voice-label') });
}

async function enterFeast(page) {
  const outcome = await page.evaluate(() => {
    const { game, shell } = window.__dao;
    shell.set({ modal: null });
    game.dispatch('clock.advance', { minutes: 120 });
    game.dispatch('clock.advance', { minutes: 120 });
    game.dispatch('clock.advance', { minutes: 100 });
    return game.dispatch('travel.to', { to: 'tea' });
  });
  assert.ok(outcome.ok, outcome.reason);
  await until(page, () => window.__dao.world.scene().map.id === 'tea');
}

async function checkPair(page, item, ai, text) {
  await place(page, 15, 13, true);
  await page.evaluate(
    ([first, second]) => {
      const s = window.__dao.world.scene();
      s.villagers.forEach(v => v.setVisible(false));
      for (const [i, id] of [first, second].entries()) {
        const v = s.villagers.find(a => a.id === id);
        v.place({ x: 13 + i, y: 14 });
        v.setVisible(true);
        v.plan = { ...v.plan, map: 'tea' };
        v.walk(Array.from({ length: 12 }, (_, j) => ({ x: 14 + i + j, y: 14 })));
      }
    },
    [item.speaker, item.facts.listener],
  );
  const line = voiceLine(page, ai, item.speaker, text);
  for (let i = 0; i < 20 && !(await line.count()); i++) await frames(page, 6);
  await line.waitFor();
  if (ai) {
    await checkBadge(line, text);
    await capture(page, line, '1-banter');
  } else assert.equal(await line.locator('.voice-label').count(), 0);
}

async function checkWelcome(page, expected, replies, online) {
  await place(page, 18, 13, true);
  await page.evaluate(() => window.__dao.game.dispatch('clock.advance', { minutes: 65 }));
  await until(page, () => {
    const s = window.__dao.world.scene();
    return s.villagers.some(v => v.present && s.feast.seated(v));
  });
  await place(page, 13, 14, true);
  await until(
    page,
    () => {
      const s = window.__dao.world.scene();
      const who = window.__dao.shell.get().toast?.who;
      return who && s.villagers.some(v => v.id === who && s.feast.seated(v));
    },
    600,
  );
  const { text, who, ai } = await page.evaluate(() => window.__dao.shell.get().toast);
  const choices = expected.filter(r => r.genre === 'greet' && r.speaker === who);
  if (online) {
    assert.equal(ai, true);
    assert.ok(
      choices.some(row => replies.get(row.key) === text),
      text,
    );
    const line = voiceLine(page, true, who, text);
    await checkBadge(line, text);
    // 人离开画面后，同一句挪到底栏，验署名和标识不会混进原话。
    await page.evaluate(speaker => {
      const scene = window.__dao.world.scene();
      const head = scene.headOnScreen.bind(scene);
      scene.headOnScreen = actor => (actor === speaker ? null : head(actor));
    }, who);
    const band = page.locator('.caption.band').filter({ hasText: text });
    await checkBadge(band, text, PEOPLE[who].name + '：');
    await capture(page, band, '2-welcome');
  } else {
    assert.ok(
      choices.some(row => row.fallback === text),
      text,
    );
    assert.notEqual(ai, true);
  }
}

test('秋社真正过夜后闲聊与迎客用模拟回包挂标；不配网关一条请求也不发', async t => {
  const browser = await launch();
  assert.ok(browser);
  t.after(() => browser.close());
  const { save, expected } = eve();
  for (const online of [true, false]) {
    const outDir = '.cache/218-browser-' + (online ? 'online' : 'offline');
    await build({
      build: { outDir, emptyOutDir: true },
      logLevel: 'silent',
      plugins: [voiceGatewayPlugin(online ? '/api/voice' : '')],
    });
    const server = createGateway({ env: { VOICE_MODE: 'mock', VOICE_STATIC: outDir }, log() {} });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    try {
      const errors = [];
      const batches = [];
      const replies = new Map();
      const responses = [];
      page.on('pageerror', e => errors.push(String(e)));
      page.on('request', req => {
        if (req.url().endsWith('/api/voice')) batches.push(req.postDataJSON().items);
      });
      page.on('response', res => {
        if (!res.url().endsWith('/api/voice')) return;
        responses.push(
          res.json().then(body => {
            assert.equal(res.status(), 200, JSON.stringify(body));
            for (const row of body.items) replies.set(row.key, row.text);
          }),
        );
      });
      await page.addInitScript(
        ([key, data]) => localStorage.setItem(key, JSON.stringify(data)),
        [KEY, save],
      );
      await page.goto('http://127.0.0.1:' + server.address().port + '/?debug');
      await page.waitForFunction(() => window.__dao?.world.scene()?.player);
      await page.evaluate(() => window.__dao.shell.set({ modal: { kind: 'sleep' } }));
      await page.locator('[data-do="sleep"]').click();
      await page.locator('[data-kind="notes"]').waitFor();
      assert.equal(await page.evaluate(() => window.__dao.game.ask('clock').day), 38);
      const items = await page.evaluate(() => window.__dao.game.ask('narrate.requests'));
      if (online) {
        await Promise.all(responses);
        assert.deepEqual(batches.flat(), items);
        assert.ok(batches.every(batch => batch.length <= 12));
        t.diagnostic(
          '秋社过夜：' +
            items.filter(isFeast).length +
            ' 条宴席台词，总计 ' +
            items.length +
            ' 条，分 ' +
            batches.length +
            ' 批。',
        );
      }
      const openings = expected.filter(
        r => r.genre === 'banter' && r.key.endsWith('.0') && r.speaker < r.facts.listener,
      );
      const item = openings.find(r =>
        online ? replies.has(r.key) && replies.get(r.key) !== '记下了。' : true,
      );
      assert.ok(item, '至少一组有可用的闲聊开场，回包数：' + replies.size);
      await enterFeast(page);
      await checkPair(page, item, online, online ? replies.get(item.key) : item.fallback);
      await checkWelcome(page, expected, replies, online);
      if (!online) assert.deepEqual(batches, []);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
      await new Promise(resolve => server.close(resolve));
    }
  }
});
