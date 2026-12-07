import { feastTableSize } from '../art/feast-table.js';
import { TEA_FEAST_CENTER, TEA_FEAST_SEATS } from '../content/maps/village.js';
import { fitView, TILE } from './logic.js';

const table = TEA_FEAST_CENTER;
const top = Math.min(...TEA_FEAST_SEATS.map(seat => seat.py - 30));
const edge = Math.max(table.y + feastTableSize.ry, ...TEA_FEAST_SEATS.map(seat => seat.py + 5));
const bottom = Math.max(edge, table.y + feastTableSize.height - feastTableSize.originY);

// 放映时窄屏只留左上角日期，画面下沿为两行字幕保留空间。
export function stageFraming(width, height, normalZoom, compact) {
  const above = compact ? 10 : 68;
  const below = compact ? 48 : 104;
  const available = Math.max(1, height - above - below);
  const zoom = compact
    ? Math.max(2, Math.ceil(normalZoom))
    : Math.min(normalZoom, width / 152, Math.max(1, available / (bottom - top)));
  // 桌腿不够放时，先保证上排头顶在顶栏下面。
  const spare = Math.max(0, available - (bottom - top) * zoom);
  const viewTop = top - (above + spare / 2) / zoom;
  return { x: table.x, y: viewTop + height / (2 * zoom), zoom, above, below, top, edge, bottom };
}

export function feastStageCamera(scene) {
  const { platform } = scene.deps;
  const camera = scene.cameras.main;
  let base, last;
  return {
    open() {
      base = { x: camera.followOffset.x, y: camera.followOffset.y };
      last = '';
      camera.stopFollow();
      this.frame();
    },
    frame() {
      const { width, height } = platform.viewport.size();
      const { compact } = platform.device.profile();
      const key = [width, height, compact].join(':');
      if (key === last && camera.zoom === base.stageZoom) return;
      last = key;
      const fit = fitView(width, height, scene.map);
      const { x, y, zoom } = stageFraming(width, height, fit.zoom, compact);
      base.stageZoom = zoom;
      const mapWidth = scene.map.width * TILE;
      const pad = Math.ceil(Math.max(0, (width / zoom - mapWidth) / 2));
      camera.setBounds(-pad, fit.bounds[1], mapWidth + pad * 2, fit.bounds[3]);
      camera.setZoom(zoom).centerOn(pad ? mapWidth / 2 : x, y);
    },
    close() {
      if (!base) return;
      const { width, height } = platform.viewport.size();
      const fit = fitView(width, height, scene.map);
      camera.setZoom(fit.zoom).setBounds(...fit.bounds);
      camera.startFollow(scene.player.sprite, true, 1, 1, base.x, base.y);
      base = null;
    },
  };
}
