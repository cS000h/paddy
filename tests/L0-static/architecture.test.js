// L0 分层检查：谁可以引用谁。规则写在 AGENTS.md 的“分层”一节，这里是它的自动执行。
//   kernel  ← 什么都不依赖
//   content ← 什么都不依赖（纯数据）
//   sim     ← kernel, content
//   port    ← sim, content
//   art     ← 什么都不依赖（纯像素运算）
//   platform← 什么都不依赖（运行环境的差异：存储、生命周期、设备）
//   shell   ← content（外壳共用的东西：输入意图、界面状态；不碰浏览器）
//   world   ← port, content, art, platform, shell, phaser
//   panels  ← port, content, art, platform, shell
//   app     ← port, content, art, platform, shell, world, panels
// 另外：规则一侧（kernel/sim/port/content/art）不许碰浏览器、时钟和无种子的随机数。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { isBuiltin } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = path.join(root, 'src');
const server = path.join(root, 'server');
const content = path.join(src, 'content');
const voiceCheck = path.join(src, 'sim', 'voice-check.js');

const MAY_IMPORT = {
  kernel: [],
  content: [],
  sim: ['kernel', 'content'],
  port: ['sim', 'content'],
  art: [],
  platform: [],
  shell: ['content'],
  world: ['port', 'content', 'art', 'platform', 'shell'],
  panels: ['port', 'content', 'art', 'platform', 'shell'],
  app: ['port', 'content', 'art', 'platform', 'shell', 'world', 'panels'],
};
const PACKAGES = { world: ['phaser'] };
const PURE = ['kernel', 'content', 'sim', 'port', 'art', 'shell'];
const FORBIDDEN_IN_PURE = [
  /\bdocument\./,
  /\bwindow\./,
  /\blocalStorage\b/,
  /\bMath\.random\(/,
  /\bDate\.now\(/,
  /\bsetTimeout\(/,
  /\brequestAnimationFrame\(/,
];
const WARN_LINES = 400;
const MAX_LINES = 600;

function files(dir, extensions = ['.js']) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...files(full, extensions));
    else if (extensions.includes(path.extname(name))) out.push(full);
  }
  return out;
}
const layerOf = file => path.relative(src, file).split(path.sep)[0];
const rel = file => path.relative(root, file).split(path.sep).join('/');
const all = files(src);
const serverFiles = files(server, ['.mjs', '.js']);
const within = (dir, file) => file.startsWith(dir + path.sep);
const resolveImport = (file, target) => path.resolve(path.dirname(file), target);

function importsOf(file) {
  const code = readFileSync(file, 'utf8');
  const variants = [
    /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]/,
    /import\(\s*['"]([^'"]+)['"]\s*\)/,
    /import\s*['"]([^'"]+)['"]/,
  ];
  const imports = code.matchAll(new RegExp(variants.map(pattern => pattern.source).join('|'), 'g'));
  return [...imports].map(match => match[1] || match[2] || match[3]);
}

test('src 下只有规定的这几层', () => {
  for (const layer of new Set(all.map(layerOf)))
    assert.ok(layer in MAY_IMPORT, `src/${layer} 不是规定的层`);
});

test('每一层只引用它被允许引用的层', () => {
  const problems = [];
  for (const file of all) {
    const layer = layerOf(file);
    for (const target of importsOf(file)) {
      if (!target.startsWith('.')) {
        if (!(PACKAGES[layer] || []).includes(target.split('/')[0]))
          problems.push(`${rel(file)} 引用了外部包 ${target}`);
        continue;
      }
      const resolved = path.resolve(path.dirname(file), target);
      if (!resolved.startsWith(src)) problems.push(`${rel(file)} 引用了 src 之外的 ${target}`);
      else if (layerOf(resolved) !== layer && !MAY_IMPORT[layer].includes(layerOf(resolved)))
        problems.push(`${rel(file)}（${layer}）不能引用 ${layerOf(resolved)}：${target}`);
    }
  }
  assert.deepEqual(problems, []);
});

test('server 只引用 Node 内建、content 和 voice-check', () => {
  for (const file of serverFiles) {
    for (const target of importsOf(file)) {
      const resolved = resolveImport(file, target);
      const allowed = target.startsWith('.')
        ? within(server, resolved) || within(content, resolved) || resolved === voiceCheck
        : target.startsWith('node:') && isBuiltin(target);
      assert.ok(allowed, `${rel(file)} 不能引用 ${target}`);
    }
  }
});

test('voice-check 只引用 content', () => {
  for (const target of importsOf(voiceCheck))
    assert.ok(
      target.startsWith('.') && within(content, resolveImport(voiceCheck, target)),
      `${rel(voiceCheck)} 不能引用 ${target}`,
    );
});

test('规则一侧不碰浏览器、时钟和无种子的随机数', () => {
  const problems = [];
  for (const file of all.filter(f => PURE.includes(layerOf(f)))) {
    const code = readFileSync(file, 'utf8')
      .replace(/\/\/.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    for (const pattern of FORBIDDEN_IN_PURE)
      if (pattern.test(code)) problems.push(`${rel(file)} 用了 ${pattern.source}`);
  }
  assert.deepEqual(problems, []);
});

test(`单个源文件超过 ${WARN_LINES} 行提醒，超过 ${MAX_LINES} 行失败`, t => {
  const tooLong = [];
  for (const file of [...all, ...serverFiles]) {
    const code = readFileSync(file, 'utf8');
    const lines = code.replace(/\r?\n$/, '').split('\n').length;
    if (lines > MAX_LINES) tooLong.push([rel(file), lines]);
    else if (lines > WARN_LINES)
      t.diagnostic(`${rel(file)} 有 ${lines} 行，请在 PR 里说明为何不拆`);
  }
  assert.deepEqual(tooLong, [], `以下源文件超过 ${MAX_LINES} 行`);
});
