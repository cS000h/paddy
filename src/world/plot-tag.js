import { plotWords } from '../shell/words.js';
import { TILE, facing } from './logic.js';

/** 字按屏幕像素排，不随像素画布一起采样；放在画布旁仍跟着手机横屏旋转。 */
export function createPlotTag(scene) {
  const label = document.createElement('span');
  label.className = 'plot-tag';
  label.hidden = true;
  Object.assign(label.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    pointerEvents: 'none',
    whiteSpace: 'nowrap',
    color: '#34423f',
    background: '#f6f1e3',
    border: '1px solid #a99573',
    borderRadius: '3px',
    padding: '2px 6px',
    fontSize: '15px',
    lineHeight: '20px',
  });
  scene.game.canvas.parentElement.append(label);
  scene.events.once('shutdown', () => label.remove());
  return () => {
    const tile = scene.player.tile;
    const front = facing(tile.x, tile.y, scene.player.dir);
    const plot = scene.plots.get(front.x + ',' + front.y)?.info;
    label.hidden = !plot || scene.busy || scene.deps.shell.paused();
    if (label.hidden) return;
    const words = plotWords(plot);
    if (label.textContent !== words) label.textContent = words;
    const { worldView, zoom } = scene.cameras.main;
    const x = Math.round((front.x * TILE + TILE / 2 - worldView.x) * zoom);
    const y = Math.round((front.y * TILE - 9 - worldView.y) * zoom);
    label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  };
}
