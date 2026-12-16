import { plotWords } from '../shell/words.js';
import { TILE } from './logic.js';
import { DEPTH } from './depth.js';

let bodyFont;

export function createPlotTag(scene) {
  const { shell, platform } = scene.deps;
  // 与面板共用样式表里的正文设置，不在每帧或每次换图读取。
  bodyFont ??=
    getComputedStyle(document.getElementById('app'))
      .getPropertyValue('--font-body')
      .trim()
      .replace(/\s+/g, ' ') || 'sans-serif';
  const paper = scene.add.graphics();
  const name = scene.add
    .text(0, -47, '', {
      fontFamily: "'Dao Serif', serif",
      fontSize: '16px',
      fontStyle: '600',
      color: '#3e3427',
    })
    .setOrigin(0.5, 0)
    .setResolution(2);
  const words = scene.add
    .text(0, -26, '', {
      fontFamily: bodyFont,
      fontSize: '12px',
      color: '#655846',
    })
    .setOrigin(0.5, 0)
    .setResolution(2);
  const sign = scene.add
    .container(0, 0, [paper, name, words])
    .setDepth(DEPTH.emote - 1)
    .setName('plot-sign')
    .setVisible(false);
  let shown,
    layout = '',
    half = 0;

  function frame(target) {
    const plot = target?.kind === 'plot' && scene.plots.get(target.x + ',' + target.y)?.info;
    const { modal, seedBar, journal } = shell.get();
    const seedsCover = seedBar && platform.device.profile().narrow;
    shown = plot && !modal && !seedsCover && !journal ? target : null;
    sign.setVisible(!!shown);
    if (!shown) return;
    const title = plot.name || '锄好的地';
    const note = plotWords(plot)
      .slice(title.length)
      .replace(/^\s*·\s*/, '');
    const until = plot.paused
      ? '暂缓生长'
      : plot.ripe
        ? '今日可收'
        : plot.crop
          ? '约 ' + plot.daysLeft + ' 日可收'
          : '尚未下种';
    const detail =
      note.includes('再长') || note === '能收了' || plot.paused ? until : until + ' · ' + note;
    const next = title + '\n' + detail;
    if (next !== layout) {
      layout = next;
      name.setText(title);
      words.setText(detail);
      half = Math.ceil(Math.max(name.width, words.width) / 2) + 10;
      paper.clear();
      paper.fillStyle(0x54442f, 0.18).fillRoundedRect(-half + 1, -50, half * 2, 44, 2);
      paper.fillStyle(0xf8efd9).fillRoundedRect(-half, -52, half * 2, 44, 2);
      paper.lineStyle(1, 0x9c8867).strokeRoundedRect(-half, -52, half * 2, 44, 2);
      paper.fillStyle(0xf8efd9).fillTriangle(-6, -9, 6, -9, 0, 0);
      paper.lineStyle(1, 0x9c8867).lineBetween(-6, -8, 0, 0).lineBetween(0, 0, 6, -8);
    }
    sign
      .setPosition(shown.x * TILE + TILE / 2, shown.y * TILE + 1)
      .setScale(1 / scene.cameras.main.zoom);
  }

  return {
    frame,
    tap(x, y) {
      if (!shown || !sign.visible) return false;
      const top = (y - sign.y) / sign.scaleY;
      if (Math.abs(x - sign.x) > half * sign.scaleX || top < -52 || top > 0) return false;
      scene.openFieldSheet(shown);
      return true;
    },
  };
}
