import { FEASTS } from '../content/almanac.js';
import { dateOf } from '../content/calendar.js';
import { CHRONICLE_TEXT as words } from '../content/chronicle.js';
import { fill } from '../content/text.js';
import { offlineVoiceLine } from '../shell/voice.js';
import { button, esc } from './html.js';
import { voiceHtml } from './rumor.js';

export const CHRONICLE_PAGE = 28;
/** @type {Array<{name: string, season: number, day: number, from?: number}>} */
const feastDates = Object.values(FEASTS);
const hasKey = row => typeof row?.key === 'string' && !!row.key;

function seasons(rows, voiceLine) {
  const groups = [];
  for (const item of rows) {
    const date = dateOf(item.day);
    const key = `${date.year}:${date.season}`;
    if (groups.at(-1)?.key !== key) {
      const title = fill(words.season, { year: date.year, season: date.seasonName });
      groups.push({ key, title, rows: [] });
    }
    const feast = feastDates.find(
      f => f.season === date.season && f.day === date.dayOfSeason && date.year >= (f.from ?? 1),
    );
    const dateText = fill(words.day, { season: date.seasonName, day: date.dayOfSeason });
    const label = feast ? `${dateText} · ${feast.name}` : dateText;
    const line = voiceLine(item);
    if (!line.text) continue;
    const cls = item.mine ? 'chronicle-row chronicle-mine' : 'chronicle-row';
    groups.at(-1).rows.push(`<li class="${cls}" tabindex="-1">
      <span class="chronicle-date">${esc(label)}</span>
      <span class="chronicle-line">${voiceHtml(line)}</span></li>`);
  }
  return groups
    .filter(group => group.rows.length)
    .map(group => `<h3>${esc(group.title)}</h3><ul>${group.rows.join('')}</ul>`)
    .join('');
}

export function createChronicle(game, voiceLine = offlineVoiceLine) {
  let summary;
  return (shown = CHRONICLE_PAGE, opened = false) => {
    const day = game.ask('clock').day;
    // 端口按日倒序给最新几行，无需让每次重画都重建整本。
    const page = game.ask('narrate.book', shown);
    const rows = page.filter(hasKey);
    const newest = rows[0]?.key;
    const previousKey = JSON.stringify([day, summary?.total, newest]);
    const sizeChanged =
      page.length > summary?.total || (page.length < shown && page.length !== summary?.total);
    if (opened || previousKey !== summary?.key || sizeChanged) {
      const book = page.length < shown ? page : game.ask('narrate.book');
      const year = dateOf(day).year;
      const thisYear = book.filter(row => hasKey(row) && dateOf(row.day).year === year);
      const mine = thisYear.filter(row => row.mine).length;
      summary = {
        total: book.length,
        key: JSON.stringify([day, book.length, newest]),
        text: fill(words.summary, { days: thisYear.length, mine }),
      };
    }
    const body = seasons(rows, voiceLine);
    if (!body) return `<p class="chronicle-empty">${esc(words.empty)}</p>`;
    const more = page.length < summary.total ? button('chronicleMore', words.more) : '';
    return `<div class="chronicle-page">${body}${more}
      <p class="chronicle-summary">${esc(summary.text)}</p></div>`;
  };
}
