import { PADDY } from '../content/paddy.js';
import { SOIL } from '../content/items.js';

export function paddyBand(stage, day) {
  if (day > PADDY.waterLastDay) return null;
  return stage === 'ripe' || stage === 'stubble' ? [0, 8] : PADDY.stages[stage].water;
}

export const inPaddyBand = (value, band) => !!band && value >= band[0] && value <= band[1];

export function shiGate(level, band) {
  return !band ? 'shut' : level < band[0] ? 'in' : level > band[1] ? 'out' : 'shut';
}

export const paddyLevel = (level, weather, to) =>
  Math.max(0, Math.min(SOIL.waterMax, level + weather + PADDY.gateWater[to]));

export const savedGate = state =>
  Object.keys(PADDY.gateSaved).find(key => PADDY.gateSaved[key] === state) ?? null;

export const riceQuality = off => (off <= 4 ? 8 : off >= 13 ? -4 : 0);
