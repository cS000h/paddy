// 每局从春一开始，用端口统计白天任一时段下过雨的日期。
import { createGame } from '../src/port/game.js';
import { CALENDAR } from '../src/content/calendar.js';

const [runs, days] = [process.argv[2] ?? 200, process.argv[3] ?? 56].map(Number);
if (![runs, days].every(n => Number.isSafeInteger(n) && n > 0)) {
  throw new Error('局数和天数须为正整数');
}
const rain = new Set(['drizzle', 'rain', 'storm']);
const heavy = new Set(['rain', 'storm']);
const seasons = CALENDAR.seasons.map(() => ({ days: 0, rain: 0, heavy: 0 }));
const firsts = [];
// 跟测出原始春夏降雨占比的落脚单一致。
const sheet = {
  reason: 'keeper',
  keepsake: 'sickle',
  family: 'boat',
  own: 'gregarious',
  friend: 'gui',
};

function must(game, type, input = {}) {
  const out = game.dispatch(type, input);
  if (!out.ok) throw new Error(type + ' 被拒绝：' + out.reason);
}

for (let seed = 1; seed <= runs; seed++) {
  const game = createGame({ seed });
  must(game, 'origin.settle', sheet);
  let first = Infinity;
  for (let d = 1; d <= days; d++) {
    const { season, day } = game.ask('clock');
    let code = game.ask('weather').code;
    let rained = rain.has(code);
    let big = heavy.has(code);
    for (let i = 0; i < 8; i++) {
      const advanced = game.dispatch('clock.advance', { minutes: 120 });
      if (advanced.fault) throw new Error(advanced.reason);
      if (!advanced.ok) break;
      code = game.ask('weather').code;
      rained ||= rain.has(code);
      big ||= heavy.has(code);
    }
    const s = seasons[season];
    s.days++;
    if (rained) {
      s.rain++;
      first = Math.min(first, day);
    }
    if (big) s.heavy++;
    must(game, 'sleep');
  }
  firsts.push(first);
}

const pct = (n, total) => ((100 * n) / total).toFixed(1) + '%';
console.log(runs + ' 局，每局 ' + days + ' 天');
for (const [i, s] of seasons.entries()) {
  if (!s.days) continue;
  console.log(
    CALENDAR.seasons[i] +
      '：下过雨 ' +
      pct(s.rain, s.days) +
      '，下过大雨雷雨 ' +
      pct(s.heavy, s.days),
  );
}
firsts.sort((a, b) => a - b);
const date = d => (Number.isFinite(d) ? '第 ' + d + ' 天' : '统计期内没下雨');
console.log('头一场雨：中位' + date(firsts[Math.floor(runs / 2)]) + '，最晚' + date(firsts.at(-1)));
for (const d of [3, 7]) {
  if (days >= d)
    console.log('头 ' + d + ' 天没下雨 ' + pct(firsts.filter(day => day > d).length, runs));
}
