import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// 版本角标：包版本号加提交短哈希，玩的人反馈时报这一串，就知道是哪一版。
// GitHub Actions 里用 GITHUB_SHA，本机用 git；都拿不到就写 dev。
function buildStamp() {
  const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
  let sha = process.env.GITHUB_SHA?.slice(0, 7);
  if (!sha) {
    try {
      sha = execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
        .toString()
        .trim();
    } catch {
      sha = 'dev';
    }
  }
  return `v${version} · ${sha}`;
}

/** 把版本角标塞进 #ui 前面：面板盖在它上面，它跟着 #app 一起转屏；不挡点击，用系统等宽字，不进字体子集。 */
function stampPlugin() {
  const stamp = buildStamp();
  return {
    name: 'dao-build-stamp',
    transformIndexHtml(html) {
      const tag =
        `<div id="build-stamp" aria-hidden="true" style="position:absolute;right:4px;bottom:2px;` +
        `font:10px/1 ui-monospace,Menlo,Consolas,monospace;color:#2b3436;opacity:.4;` +
        `pointer-events:none;user-select:none">${stamp}</div>`;
      return html.replace('<div id="ui">', `${tag}\n      <div id="ui">`);
    },
  };
}

// 平台构建时填入网关地址；不设时产物与默认构建一致。
export function voiceGatewayPlugin(value = process.env.VOICE_GATEWAY) {
  return {
    name: 'voice-gateway',
    transformIndexHtml(html) {
      if (!value) return html;
      if (/["<>\s]/u.test(value)) throw new Error('VOICE_GATEWAY 的值不合法');
      const meta = 'name="voice-gateway" content=""';
      if (!html.includes(meta)) throw new Error('index.html 的 voice-gateway meta 已变更');
      return html.replace(meta, () => `name="voice-gateway" content="${value}"`);
    },
  };
}

function dependencyDirectory(from, name) {
  for (let directory = from; ; directory = dirname(directory)) {
    const candidate = join(directory, 'node_modules', name);
    if (existsSync(join(candidate, 'package.json'))) return realpathSync(candidate);
    if (directory === dirname(directory)) throw new Error(`找不到运行依赖 ${name}`);
  }
}

export function thirdPartyLicensesPlugin(root = fileURLToPath(new URL('.', import.meta.url))) {
  return {
    name: 'dao-third-party-licenses',
    generateBundle(_options, bundle) {
      const sections = [];
      const visited = new Set();

      function collectDependencies(directory) {
        const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
        for (const name of Object.keys(manifest.dependencies ?? {}).sort()) {
          const dependency = dependencyDirectory(directory, name);
          if (visited.has(dependency)) continue;
          visited.add(dependency);

          const info = JSON.parse(readFileSync(join(dependency, 'package.json'), 'utf8'));
          const files = readdirSync(dependency, { withFileTypes: true })
            .filter(file => /^LICENSE/i.test(file.name) && (file.isFile() || file.isSymbolicLink()))
            .map(file => file.name)
            .sort();
          if (!files.length) throw new Error(`运行依赖 ${name}@${info.version} 缺少 LICENSE 文件`);

          const licenses = files.map(file => readFileSync(join(dependency, file), 'utf8').trim());
          sections.push(
            [`${name}@${info.version} (${info.license ?? '见下文'})`, ...licenses].join('\n'),
          );
          collectDependencies(dependency);
        }
      }

      collectDependencies(root);
      sections.push(readFileSync(join(root, 'src/panels/fonts/OFL.txt'), 'utf8').trim());
      const notice = sections.join('\n\n').replaceAll('*/', '*\\/');
      // 此时脚本已完成压缩，许可正文可以完整保留。
      const banner = `/*! 第三方许可\n\n${notice}\n*/\n`;
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk' && chunk.isEntry) chunk.code = banner + chunk.code;
      }
    },
  };
}

// 浏览器优先。base 用相对路径，这样 dist/ 放到任何静态站点的子目录里都能跑
// （GitHub Pages 的 /paddy/ 也是子目录，不用另配）。
export default defineConfig({
  base: './',
  plugins: [stampPlugin(), voiceGatewayPlugin(), thirdPartyLicensesPlugin()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
});
