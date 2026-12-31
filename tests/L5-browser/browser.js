// L5 浏览器测试共用的几样：本机 Chrome、构建一份来伺服、让引擎走几帧、用意图点一格。
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webmanifest': 'application/manifest+json',
};

// Linux 上 Chrome 按系统的语言环境给下载的文件起名：没设 LANG 的机器（云端容器、CI）
// 认不出中文文件名，一律叫成 “download”。玩家的机器都设了，这里替测试补上。
export const CHROME = {
  channel: 'chrome',
  headless: true,
  env: { ...process.env, LANG: process.env.LANG || 'C.UTF-8' },
};

export async function launch() {
  try {
    const { chromium } = await import('playwright-core');
    return await chromium.launch(CHROME);
  } catch (error) {
    // 本机没装 Chrome 就跳过；自动检查里必须有，不能一条没跑也显示通过
    if (process.env.CI) throw error;
    return null;
  }
}

/** 把游戏构建到 dir。tools/test.mjs 在浏览器测试开跑前调一回，各文件共用那一份。 */
export function build(dir) {
  const made = spawnSync(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'build', '--outDir', dir, '--emptyOutDir'],
    { cwd: root, encoding: 'utf8' },
  );
  if (made.status !== 0) throw new Error('构建失败：\n' + made.stdout + made.stderr);
  return dir;
}

let own = null;
/**
 * 构建好的目录。用 npm run test:browser 跑，就是大家共用的那一份（DAO_BUILT）；
 * 单独跑一个文件，每回都重新构建一份自己的：不拿上回留下的来用，免得测的是改之前的代码。
 */
export const built = () =>
  process.env.DAO_BUILT ||
  (own ??= build(path.join(root, '.cache', 'built-' + path.basename(process.argv[1], '.js'))));

/** 伺服一个目录，端口随便挑一个空的。 */
export function serve(dir) {
  const server = createServer(async (req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(dir, name === '/' ? 'index.html' : name);
    try {
      const body = await readFile(file);
      const type = TYPES[path.extname(file)] || 'application/octet-stream';
      res.writeHead(200, { 'content-type': type });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// 不等真实时间：直接让引擎走 n 帧（每帧 1/60 秒）。中间那些帧规则、走路、动画照算，只是不画：
// 没有显卡的机器上画一帧要几十毫秒，走路多的测试时间全花在这上面。最后一帧照常画出来。
export const frames = (page, n) =>
  page.evaluate(count => {
    const { world } = window.__dao;
    const game = world.scene().game;
    let t = performance.now();
    for (let i = 1; i < count; i++) {
      game.headlessStep((t += 16.67), 16.67);
      world.scene()?.cameras.main?.preRender(); // 镜头平时在画的时候才跟上人
    }
    if (count > 0) game.step(t + 16.67, 16.67);
  }, n);

/** 路上碰到的小事会弹出小窗，把人拦在半道：关上接着走。返回真表示关过。 */
export const skipEvent = page =>
  page.evaluate(() => {
    const { shell } = window.__dao;
    if (shell.get().modal?.kind !== 'event') return false;
    shell.set({ modal: null });
    return true;
  });

/**
 * 一边让引擎走帧、一边等 check（在页面里跑）成立，最多走 most 帧。
 * 走到门口换地图、走到跟前冒出小窗这类事，不要先走死数再用 waitForFunction 等：机器慢的时候
 * 无界面 Chrome 自己的画面循环一秒只走几帧，提示、气泡这些按真实时间排队的东西会落在死数后面。
 * 要等的不是小事、却被小事的小窗拦住时，替它关上。
 * 等不到就报出此刻的地图、站位和小窗，方便看是卡在哪儿。
 */
export async function until(page, check, most = 3000) {
  for (let done = 0; ; done += 60) {
    if (await page.evaluate(check)) return;
    if (done >= most) {
      const now = await page.evaluate(() => {
        const s = window.__dao.world.scene();
        return { map: s.map.id, at: s.player.tile, shell: window.__dao.shell.get() };
      });
      throw new Error(`走了 ${most} 帧还没等到：${check}\n此刻：${JSON.stringify(now)}`);
    }
    await skipEvent(page);
    await frames(page, 60);
    await page.waitForTimeout(10); // 让按真实时间排队的气泡、提示有机会冒出来
  }
}

/** 走到 (x, y) 站定。半道被小事拦下就再点一回。 */
export async function walk(page, x, y, most = 3000) {
  await tap(page, x, y);
  for (let done = 0; ; done += 60) {
    const at = await page.evaluate(() => {
      const { player } = window.__dao.world.scene();
      return { ...player.tile, still: !player.path.length };
    });
    if (at.still && at.x === x && at.y === y) return;
    if (done >= most) throw new Error(`走了 ${most} 帧还没到 ${x},${y}：${JSON.stringify(at)}`);
    if ((await skipEvent(page)) || at.still) await tap(page, x, y);
    await frames(page, 60);
  }
}

// 用意图“点”一格（不经过真实的鼠标或手指）。
export const tap = (page, x, y) =>
  page.evaluate(
    ([tx, ty]) => window.__dao.intents.emit('tap', { x: tx * 16 + 8, y: ty * 16 + 8 }),
    [x, y],
  );
export const plot = (page, x, y) =>
  page.evaluate(
    ([px, py]) => window.__dao.game.ask('farm.plots', 'yard').find(p => p.x === px && p.y === py),
    [x, y],
  );
// 世界里的一格，此刻在屏幕上的哪个位置（画面转过来的时候也算对）。
export const onScreen = (page, x, y) =>
  page.evaluate(
    ([tx, ty]) => {
      const camera = window.__dao.world.scene().cameras.main;
      const lx = (tx * 16 + 8 - camera.worldView.x) * camera.zoom;
      const ly = (ty * 16 + 8 - camera.worldView.y) * camera.zoom;
      return window.__dao.platform.viewport.size().rotated
        ? { x: window.innerWidth - ly, y: lx }
        : { x: lx, y: ly };
    },
    [x, y],
  );

export async function open(browser, port, options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => message.type() === 'error' && errors.push(message.text()));
  await page.goto(`http://127.0.0.1:${port}/?debug`);
  await page.waitForFunction(() => window.__dao?.world.scene()?.player, null, { timeout: 15000 });
  await page.locator('[data-do="originSettle"]').click();
  // 落了脚有人迎门，听完跟着进院
  await page.locator('[data-do="close"]').click();
  return { page, errors };
}

/** 等世界里正在演的那件活演完（最多 15 秒）。 */
export const performed = page =>
  page.waitForFunction(() => !window.__dao.world.scene()?.performer?.active, null, {
    timeout: 15000,
  });

export const shot = (page, name) => page.screenshot({ path: path.join(root, '.cache', name) });

/** 按「跳过本段」直到宴席放映收尾：开席段和席间段各按一下。 */
export async function skipFeastFilm(page, touch = false) {
  const skip = page.locator('[data-do="feastSkip"]');
  const result = page.getByRole('dialog', { name: '席间小结' });
  for (let i = 0; i < 4; i++) {
    if (await result.isVisible()) return;
    if (await skip.isVisible()) await (touch ? skip.tap() : skip.click());
    await page.waitForTimeout(80);
  }
  await result.waitFor({ timeout: 5000 });
}
