import { feastTableSize } from '../art/feast-table.js';
import { TEA_FEAST_CENTER, TEA_FEAST_SEATS } from '../content/maps/village.js';

export const feastEllipse = (x, y, rx, ry) =>
  ((x - TEA_FEAST_CENTER.x) / rx) ** 2 + ((y - TEA_FEAST_CENTER.y) / ry) ** 2;

export const feastSurface = (x, y) => feastEllipse(x, y, feastTableSize.rx, feastTableSize.ry) <= 1;

export const seatAtPixel = (x, y) =>
  TEA_FEAST_SEATS.findIndex(c => Math.abs(x - c.px) <= 7 && Math.abs(y - c.py) <= 6);

export const seatAtTile = (x, y) => TEA_FEAST_SEATS.findIndex(c => c.x === x && c.y === y);

export function pickFeastProp(props, px, py) {
  return props
    .filter(p => Math.abs(px - p.px) <= p.rx && Math.abs(py - p.py) <= p.ry)
    .sort((a, b) => b.depth - a.depth)[0]?.target;
}
