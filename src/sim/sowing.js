import { CALENDAR, dateOf } from '../content/calendar.js';
import { CROPS, ITEMS, isRipe } from '../content/items.js';
import { SOWING as W } from '../content/sowing.js';

const inSeason = (crop, day) => crop.seasons.includes(dateOf(day).season);
function nextStart(crop, day) {
  const { season, dayOfSeason } = dateOf(day);
  if (crop.seasons.includes(season)) return day;
  const year = CALENDAR.seasons.length;
  const ahead = Math.min(...crop.seasons.map(s => (s - season + year) % year));
  return day + ahead * CALENDAR.seasonDays - dayOfSeason + 1;
}

export function pauseOf(plot, day) {
  const crop = CROPS[plot.crop];
  if (!crop || isRipe(plot.crop, plot.age) || inSeason(crop, day))
    return { paused: null, resumes: null };
  const next = dateOf(nextStart(crop, day));
  return { paused: 'season', resumes: W.resume(next.seasonName, next.year > dateOf(day).year) };
}

export function sowingWindow(crop, day) {
  if (!inSeason(crop, day)) {
    const next = nextStart(crop, day);
    const when = crop.seasons.map(i => CALENDAR.seasons[i] + '天').join('、');
    const why = W.wait(ITEMS[crop.seed].name, when, next - day, dateOf(next).seasonName);
    return { room: 0, inTime: false, why, line: null };
  }
  let end = day + 1;
  let room = 0;
  const year = CALENDAR.seasonDays * CALENDAR.seasons.length;
  while (end <= day + year && inSeason(crop, end)) {
    if (!(crop.hardy && dateOf(end).season === 3 && end % 2 === 0)) room++;
    end++;
  }
  const inTime = room >= crop.days;
  const next = dateOf(nextStart(crop, end));
  const line = inTime
    ? null
    : W.late(
        W.rest(dateOf(end).seasonName),
        W.resume(next.seasonName, next.year > dateOf(day).year),
      );
  return { room, inTime, why: null, line };
}

export function deliveryWarning(crop, arrival) {
  const growing = sowingWindow(crop, arrival);
  if (growing.inTime) return null;
  const date = dateOf(arrival);
  const next = dateOf(nextStart(crop, arrival));
  return growing.why
    ? W.arrivesLate(ITEMS[crop.seed].name, date.seasonName, next.seasonName, next.year > date.year)
    : W.shortTrip(ITEMS[crop.seed].name);
}
