import { CALENDAR } from '../content/calendar.js';
import { SEED_TEXT } from '../content/sowing.js';
import { CROPS } from '../content/items.js';

export function selectSeed(rows, state) {
  return (
    rows.find(row => row.seed === state.seed && row.canSow) ??
    rows.find(row => row.canSow && row.inTime)
  );
}

export function noSeed(rows, clock) {
  const crops = rows
    .filter(row => row.seasons.includes(clock.season))
    .map(row => CROPS[row.crop].name)
    .join('、');
  return crops ? SEED_TEXT.noSeedsInSeason(clock.seasonName, crops) : SEED_TEXT.noSeeds;
}

export function seedNotes(row, season) {
  if (!row) return [];
  const when = row.seasons.map(i => CALENDAR.seasons[i]).join('、');
  const window = row.seasons.includes(season)
    ? row.inTime
      ? SEED_TEXT.enoughTime(row.room)
      : SEED_TEXT.shortTime(row.room)
    : SEED_TEXT.outOfSeason;
  return [SEED_TEXT.seasons(when, row.days), window];
}

export function seedLabel(row, season) {
  if (!row.canSow) return row.why;
  if (row.inTime) return SEED_TEXT.inSeason(row.days);
  const seasons = CALENDAR.seasons.map((_, index) => index);
  const ahead = seasons.slice(season + 1).concat(seasons.slice(0, season));
  const stop = ahead.find(index => !row.seasons.includes(index));
  return stop === undefined ? SEED_TEXT.late : SEED_TEXT.stopsIn(CALENDAR.seasons[stop]);
}
