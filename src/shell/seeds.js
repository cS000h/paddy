import { CALENDAR } from '../content/calendar.js';
import { CROPS } from '../content/items.js';

export function selectSeed(rows, state) {
  const held = rows.find(row => row.seed === state.held && row.n);
  return (
    held ??
    rows.find(row => row.seed === state.seed && row.canSow) ??
    rows.find(row => row.canSow && row.inTime)
  );
}

export function noSeed(rows, clock) {
  const crops = rows
    .filter(row => row.seasons.includes(clock.season))
    .map(row => CROPS[row.crop].name)
    .join('、');
  return crops
    ? `没有当季能种的菜种：${clock.seasonName}天能种${crops}，村口杂货铺有卖`
    : '没有当季能种的菜种，可以去村口杂货铺看看';
}

export function seedNotes(row, season) {
  if (!row) return [];
  const when = row.seasons.map(i => CALENDAR.seasons[i]).join('、');
  const window = row.seasons.includes(season)
    ? row.inTime
      ? `这季还剩 ${row.room} 天，来得及`
      : `这季只剩 ${row.room} 天，来不及长成`
    : '这个时节不能种';
  return [`能种：${when} · ${row.days} 日长成`, window];
}

export function seedLabel(row, season) {
  if (!row.canSow) return row.why;
  if (row.inTime) return `当季 · ${row.days} 日长成`;
  const seasons = CALENDAR.seasons.map((_, index) => index);
  const ahead = seasons.slice(season + 1).concat(seasons.slice(0, season));
  const stop = ahead.find(index => !row.seasons.includes(index));
  return stop === undefined
    ? '季末了，这茬来不及长成'
    : `来不及长成，入${CALENDAR.seasons[stop]}就停`;
}
