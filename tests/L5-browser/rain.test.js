import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { WEATHER_TYPES } from '../../src/content/weather.js';
import { launch, root, serve, shot, tap, until } from './browser.js';

test('雨势三档、三种窗口，雨声随室内外和静音切换，第三天清早小雨', async t => {
  const browser = await launch();
  if (!browser) return t.skip('本机没有可用的 Chrome');
  t.after(() => browser.close());
  const outDir = '.cache/69-browser';
  const built = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', outDir],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const server = await serve(path.join(root, outDir));
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/?debug';
  const sizes = [
    ['desktop', 1280, 800],
    ['landscape', 844, 390],
    ['portrait', 360, 640],
  ];
  for (const [name, width, height] of sizes) {
    const touch = name !== 'desktop';
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: touch,
      hasTouch: touch,
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(String(e)));
      page.on('console', m => m.type() === 'error' && errors.push(m.text()));
      await page.addInitScript(() => {
        const levels = { started: 0, stopped: 0, cutoff: 0, gain: 0 };
        window.rainAudio = levels;
        const create = AudioContext.prototype.createBufferSource;
        AudioContext.prototype.createBufferSource = function () {
          const source = create.call(this);
          const { start, stop, connect } = source;
          source.start = function (...args) {
            if (this.loop) levels.started++;
            return start.apply(this, args);
          };
          source.stop = function (...args) {
            if (this.loop) levels.stopped++;
            return stop.apply(this, args);
          };
          source.connect = function (...args) {
            const node = connect.apply(this, args);
            if (this.loop) {
              const frequency = node.frequency.setTargetAtTime.bind(node.frequency);
              node.frequency.setTargetAtTime = (value, ...rest) => {
                levels.cutoff = value;
                return frequency(value, ...rest);
              };
              const chain = node.connect.bind(node);
              node.connect = (...nodes) => {
                const amp = chain(...nodes);
                const gain = amp.gain.setTargetAtTime.bind(amp.gain);
                amp.gain.setTargetAtTime = (value, ...rest) => {
                  levels.gain = value;
                  return gain(value, ...rest);
                };
                return amp;
              };
            }
            return node;
          };
          return source;
        };
      });
      await page.goto(url);
      await page.waitForFunction(() => window.__dao?.world.scene()?.visualWeather);
      const preview = code => page.evaluate(code => window.__dao.world.previewWeather(code), code);
      const audio = () => page.evaluate(() => window.rainAudio);
      await preview('drizzle');
      assert.equal((await audio()).started, 0);
      await page.locator('[data-do="originSettle"]').click();
      await page.locator('[data-do="close"]').click();
      await page.evaluate(() => window.__dao.shell.set({ toast: null }));
      const actual = await page.evaluate(() => window.__dao.game.ask('weather').code);
      const volumes = [];
      for (const code of ['drizzle', 'rain', 'storm']) {
        assert.equal(await preview(code), true);
        await page.waitForFunction(code => window.__dao.world.scene().visualWeather === code, code);
        await page.evaluate(
          () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))),
        );
        await shot(page, '69-' + name + '-' + code + '.png');
        const sound = await audio();
        assert.equal(sound.cutoff, 2700);
        assert.equal(sound.started, 1);
        volumes.push(sound.gain);
      }
      assert.ok(volumes[0] > 0 && volumes[0] < volumes[1] && volumes[1] < volumes[2]);
      assert.equal(await page.evaluate(() => window.__dao.game.ask('weather').code), actual);
      if (!touch) {
        await tap(page, 8, 7);
        await until(page, () => window.__dao.world.scene().map.id === 'cottage');
        const room = await audio();
        assert.equal(room.cutoff, 530);
        assert.ok(room.gain < volumes[2]);
        await page.locator('[data-do="menu"]').click();
        const mute = page.locator('[data-do="mute"]');
        await mute.click();
        assert.equal((await audio()).stopped, 1);
        await mute.click();
        assert.equal((await audio()).started, 2);
        await page.evaluate(() => window.__dao.shell.set({ modal: null }));
        await tap(page, 8, 12);
        await until(page, () => window.__dao.world.scene().map.id === 'yard');
        assert.equal((await audio()).cutoff, 2700);

        // 无界面 Chrome 切标签不一定改变可见性，直接驱动页面的可见性事件。
        const setVisibility = state =>
          page.evaluate(state => {
            Object.defineProperty(document, 'visibilityState', {
              value: state,
              configurable: true,
            });
            document.dispatchEvent(new Event('visibilitychange'));
          }, state);
        const foreground = await audio();
        await setVisibility('hidden');
        assert.equal((await audio()).stopped, foreground.stopped + 1);
        await preview('rain');
        assert.equal((await audio()).started, foreground.started);
        await setVisibility('visible');
        const resumed = await audio();
        assert.equal(resumed.started, foreground.started + 1);
        assert.equal(resumed.cutoff, 2700);
        assert.equal(resumed.gain, volumes[1]);
      }
      await preview(null);
      assert.equal(await page.evaluate(() => window.__dao.world.scene().visualWeather), actual);
      assert.equal((await audio()).started, (await audio()).stopped);
      const planted = await page.evaluate(() => {
        const field = { x: 6, y: 19, at: { x: 6, y: 18, dir: 'down' } };
        return ['farm.till', 'farm.sow', 'farm.water'].map(
          cmd => window.__dao.game.dispatch(cmd, field).ok,
        );
      });
      assert.deepEqual(planted, [true, true, true]);
      let expected = 'drizzle';
      for (const day of [2, 3]) {
        await page.evaluate(() => window.__dao.shell.set({ modal: { kind: 'sleep' } }));
        await page.locator('button[data-do="sleep"]').click();
        await page.waitForFunction(day => window.__dao.game.ask('clock').day === day, day);
        await page.waitForFunction(() => window.__dao.shell.get().veil === 0);
        const close = page.locator('[data-do="close"]');
        if (await close.isVisible()) await close.click();
        if (day === 2) {
          const natural = await page.evaluate(
            () => window.__dao.game.save().state.world.weather.tomorrow,
          );
          if (WEATHER_TYPES[natural].tags.includes('wet')) expected = natural;
        }
      }
      assert.match(
        await page.locator('[data-do="weather"]').textContent(),
        new RegExp(WEATHER_TYPES[expected].name),
      );
      const soil = await page.evaluate(() => window.__dao.game.ask('farm.detail', 6, 19));
      assert.ok(soil.water > 0);
      assert.equal(soil.needsWater, false);
      assert.ok(
        await page.locator('[data-id="weatherIcon"]').evaluate(img => img.naturalWidth === 16),
      );
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
});
