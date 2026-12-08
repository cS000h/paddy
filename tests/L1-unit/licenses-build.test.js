import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { thirdPartyLicensesPlugin } from '../../vite.config.js';

test('入口脚本保留运行依赖和字体的许可，缺少许可时拒绝打包', t => {
  const root = mkdtempSync(join(tmpdir(), 'dao-licenses-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  function write(path, contents) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof contents === 'string' ? contents : JSON.stringify(contents));
  }

  write('package.json', { dependencies: { phaser: '*' }, devDependencies: { vite: '*' } });
  write('node_modules/phaser/package.json', {
    version: '4.2.1',
    license: 'MIT',
    dependencies: { eventemitter3: '*' },
    exports: './index.js',
  });
  write('node_modules/phaser/LICENSE.md', 'Copyright Phaser\n条款含有 */ 字样');
  write('node_modules/eventemitter3/package.json', { version: '5.0.4', license: 'MIT' });
  write('src/panels/fonts/OFL.txt', 'SIL OPEN FONT LICENSE Version 1.1');

  const entry = { type: 'chunk', isEntry: true, code: 'game();' };
  const shared = { type: 'chunk', isEntry: false, code: 'shared();' };
  const bundle = { 'entry.js': entry, 'shared.js': shared };
  const plugin = thirdPartyLicensesPlugin(root);
  assert.throws(() => plugin.generateBundle({}, bundle), /eventemitter3@5\.0\.4.*LICENSE/);
  assert.equal(entry.code, 'game();');

  write('node_modules/eventemitter3/LICENSE', 'Copyright EventEmitter3');
  plugin.generateBundle({}, bundle);
  assert.equal(
    entry.code,
    [
      '/*! 第三方许可',
      '',
      'phaser@4.2.1 (MIT)',
      'Copyright Phaser',
      '条款含有 *\\/ 字样',
      '',
      'eventemitter3@5.0.4 (MIT)',
      'Copyright EventEmitter3',
      '',
      'SIL OPEN FONT LICENSE Version 1.1',
      '*/',
      'game();',
    ].join('\n'),
  );
  assert.equal(shared.code, 'shared();');
});
