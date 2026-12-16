import { plotWords } from '../shell/words.js';
import { TILE, facing } from './logic.js';
import { DEPTH } from './depth.js';

// 只记本次确知的播种日；遇旱停长时不能拿长势倒算。
const SOWED = new WeakMap();
const key = ({ x, y, map }) => [map, x, y].join(':');

export function createPlotTag(scene) {
  const { game, shell, platform } = scene.deps;
  if (!SOWED.has(game)) SOWED.set(game, new Map());
  const planted = SOWED.get(game);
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
      fontFamily: "'Microsoft YaHei', 'PingFang SC', sans-serif",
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
  scene.events.once(
    'shutdown',
    game.onCommit(facts => {
      for (const { type, data } of facts) {
        if (type === 'plot.sown') planted.set(key(data), game.ask('clock').day);
      }
    }),
  );

  function frame() {
    const tile = scene.player.tile;
    const front = facing(tile.x, tile.y, scene.player.dir);
    const plot = scene.plots.get(front.x + ',' + front.y)?.info;
    const { modal, seedBar, journal } = shell.get();
    const seedsCover = seedBar && platform.device.profile().narrow;
    shown = plot && !scene.busy && !modal && !seedsCover && !journal ? front : null;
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
      .setPosition(front.x * TILE + TILE / 2, front.y * TILE + 1)
      .setScale(1 / scene.cameras.main.zoom);
  }

  return {
    frame,
    planted: t => planted.get(key({ ...t, map: scene.map.id })),
    tap(x, y) {
      if (!shown || !sign.visible) return false;
      const top = (y - sign.y) / sign.scaleY;
      if (Math.abs(x - sign.x) > half * sign.scaleX || top < -52 || top > 0) return false;
      scene.openFieldSheet(shown);
      return true;
    },
  };
}
