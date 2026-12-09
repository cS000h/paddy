// 看天、挑菜种、看一格地并照料它。
import { SEED_TEXT } from '../content/sowing.js';
import { seedLabel } from '../shell/seeds.js';
import { CROPS, SOIL } from '../content/items.js';
import { FIELD_WEATHER_TIP } from '../content/weather.js';
import { CALENDAR } from '../content/calendar.js';
import { FIELD_EFFECTS } from '../content/field-effects.js';
import { button, actions, close, esc, title, para } from './html.js';
import { itemImg } from './icons.js';

export function weatherView(m, game) {
  const w = game.ask('weather');
  const body = game.ask('comfort');
  const clock = game.ask('clock');
  const feel = `身上觉得${body.word}${body.chill ? '，有些着凉，喝碗热汤歇歇' : ''}。`;
  const why = body.parts.map(p => p.label).join('、');
  const ground = w.tags.includes('wet')
    ? '雨水替你润地，连雨记得开沟；林边也许有新菌子。'
    : FIELD_WEATHER_TIP;
  const sowable = Object.values(CROPS)
    .filter(crop => crop.seasons.includes(clock.season))
    .map(crop => crop.name)
    .join('、');
  return `${title('抬头看天', `${clock.seasonName} · ${w.name} · ${w.temperature}°`)}
    ${para(feel + why)}
    ${para(`看云色，明天可能${w.forecast.name}，把握${w.forecast.acc}%。仔细看天，经验和把握都会长一点。`)}
    ${para(ground, 'aside')}
    <h3>当季可种</h3>${para(sowable)}
    ${actions(
      close('知道了', false),
      button('skyLook', w.looked ? '今天仔细看过了' : '仔细看天', { disabled: w.looked }),
    )}`;
}

export function seedBar(game, at) {
  const { season } = game.ask('clock');
  const rows = game
    .ask('farm.seeds', at)
    .filter(row => row.n)
    .map(row =>
      button('seedChoose', row.name, {
        cls: row.inTime ? 'seed-choice' : 'seed-choice seed-late',
        data: { seed: row.seed },
        disabled: !row.canSow,
        html: `${itemImg(row.seed)}<span>${esc(row.name)} ×${row.n}
          ${row.where === 'home' ? `<b>${SEED_TEXT.home}</b>` : ''}
          <small>${esc(seedLabel(row, season))}</small></span>`,
      }),
    );
  return `<div class="seed-choices">
      ${button('seedChoose', SEED_TEXT.auto, { data: { seed: '' } })}
      ${rows.join('') || `<span>${SEED_TEXT.empty}</span>`}
    </div>${para(SEED_TEXT.sources)}`;
}

const CARE = {
  can: '浇水',
  hand: '采收',
  weed: '拔草',
  bugs: '捉虫',
  drain: '开沟',
  manure: '施肥',
  uproot: '铲掉',
};

function oddsView(odds) {
  if (!odds) return '';
  const sign = d => (d > 0 ? '+' : '−') + Math.abs(d);
  const parts = odds.parts.map(p => `${p.label} ${p.id === 'base' ? p.delta : sign(p.delta)}`);
  const sum = odds.parts.reduce((n, p) => n + p.delta, 0);
  const edge = sum > odds.value ? '，到顶了' : sum < odds.value ? '，最少也有这些' : '';
  return `<details><summary>出极品的把握 ${odds.value}%</summary>
    ${para(parts.join('　') + edge, 'aside')}</details>`;
}

export function fieldView(peek, game, at) {
  const { x, y, confirm } = peek;
  const p = game.ask('farm.detail', x, y);
  if (!p) return '';
  const growth = p.resumes
    ? FIELD_EFFECTS.season(p.resumes)
    : p.daysLeft === null
      ? '等你下种'
      : p.daysLeft === 0
        ? '能收了'
        : p.daysLeft === 1
          ? '明早能收'
          : `再长 ${p.daysLeft} 日`;
  const dots = Array.from(
    { length: p.days },
    (_, i) => `<i class="${!p.paused && i < p.age ? 'grown' : ''}"></i>`,
  ).join('');
  const effects = p.effects
    .filter(e => e.id !== 'season')
    .map(
      e =>
        `<li class="${esc(e.tone)}"><span class="field-icon" data-effect="${esc(e.id)}" aria-hidden="true"></span>
      ${esc(e.text)}</li>`,
    )
    .join('');
  const farm = ['can', 'hand'].map(kind => ({
    kind,
    reason: game.ask('farm.why', kind, x, y, at),
    cost: game.ask('action.cost', kind),
  }));
  const energy = game.ask('hero').energy;
  const buttons = [...farm, ...p.options]
    .filter(o => !o.reason && o.cost.value <= energy)
    .map(o => {
      const label = o.kind === 'uproot' && confirm ? '再点一下铲掉' : CARE[o.kind];
      return button('fieldCare', `${label} · ${o.cost.value} 体力`, {
        data: { kind: o.kind },
        cls: o.kind === 'uproot' ? 'field-uproot' : '',
      });
    })
    .join('');
  const night = p.bugs && p.options.some(o => o.kind === 'bugs' && o.reason);
  return `<header><strong>${esc(p.name)}</strong>
      <span class="field-growth" aria-hidden="true">${dots}</span><span>${esc(growth)}</span>
      ${button('fieldExpand', '展开', { cls: 'field-expand' })}
      ${button('fieldClose', '×', { title: '收起看地卡' })}</header>
    <ul class="field-effects">${effects}</ul>
    <div class="field-actions">${buttons}</div>
    ${night ? para(FIELD_EFFECTS.night) : ''}
    ${!p.drained ? para(FIELD_EFFECTS.drain) : ''}
    ${!p.fed ? para(FIELD_EFFECTS.manure(2, SOIL.fertRich)) : ''}
    ${oddsView(p.odds)}`;
}
