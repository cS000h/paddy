// 看天、挑菜种、看一格地并照料它。
import { SEED_TEXT } from '../content/sowing.js';
import { seedLabel } from '../shell/seeds.js';
import { CROPS, cropStage } from '../content/items.js';
import { FIELD_WEATHER_TIP } from '../content/weather.js';
import { dateOf } from '../content/calendar.js';
import { FIELD_EFFECTS } from '../content/field-effects.js';
import { button, actions, close, esc, title, para } from './html.js';
import { itemImg } from './icons.js';
import { fieldPicture, fieldIcon } from './field-picture.js';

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

function harvestText(p) {
  if (!p.crop) return '尚未下种';
  if (p.resumes) return p.resumes;
  if (!p.daysLeft) return '今日可收';
  return '约 ' + p.daysLeft + ' 日后可收';
}

function statusRows(p) {
  const water = p.effects.find(e => e.id === 'water');
  const fert = p.effects.find(e => e.id === 'fert');
  return [
    ['water', '水', water?.text || FIELD_EFFECTS[p.soil], ['bad', 'warn'].includes(water?.tone)],
    ['fert', '肥', fert?.text, ['bad', 'warn'].includes(fert?.tone)],
    ['bugs', '虫', p.bugs ? FIELD_EFFECTS.bugs.replace(/^有虫：/, '') : '未见虫害', p.bugs],
    ['weeds', '草', p.weeds ? FIELD_EFFECTS.weeds.replace(/^有草：/, '') : '没有杂草', p.weeds],
  ]
    .map(
      ([kind, key, text, warn]) => `<div class="${warn ? 'field-warn' : ''}">
    <dt>${fieldIcon(kind)}${esc(key)}</dt><dd>${esc(text ?? '')}</dd></div>`,
    )
    .join('');
}

export function fieldView(field, game, at) {
  const { x, y, confirm, planted } = field;
  const p = game.ask('farm.detail', x, y);
  if (!p) return title('看地');
  const date = planted ? dateOf(planted) : null;
  const sowed = date ? `${date.seasonName}第 ${date.dayOfSeason} 日种下` : '播种日期未记';
  const small = p.crop ? sowed + ' · ' + harvestText(p) : harvestText(p);
  const progress = Array.from({ length: p.days }, (_, i) =>
    i < p.age ? '<i class="grown"></i>' : '<i></i>',
  ).join('');
  const farm = ['can', 'hand'].map(kind => ({
    kind,
    reason: game.ask('farm.why', kind, x, y, at),
    cost: game.ask('action.cost', kind),
  }));
  const energy = game.ask('hero').energy;
  const care = [...farm, ...p.options]
    .filter(o => !o.reason && o.cost.value <= energy)
    .map(o => {
      const label = o.kind === 'uproot' && confirm ? '再点一下铲掉' : CARE[o.kind];
      return button('fieldCare', label, {
        data: { kind: o.kind },
        cls: o.kind === 'uproot' ? 'field-uproot' : '',
        html: `<span>${esc(label)}</span><small>${o.cost.value} 体力</small>`,
      });
    })
    .join('');
  const picture = fieldPicture({
    crop: p.crop,
    stage: p.crop ? cropStage(p.crop, p.age) : -1,
    soil: p.soil,
    weeds: p.weeds,
    bugs: p.bugs,
    paused: p.paused,
  });
  const growth = p.crop
    ? `<div class="field-progress" aria-label="已长 ${p.age} / ${p.days} 日">${progress}</div>`
    : '';
  const issue = p.bugs ? '<span class="field-plot-issue">有虫</span>' : '';
  return (
    title(p.name, small) +
    `<div class="field-spread">
    <div class="field-notes">
      <dl class="field-status">${statusRows(p)}</dl>${oddsView(p.odds)}
      <div class="field-care">${care}</div>
    </div>
    <figure class="field-portrait">${picture}${issue}${growth}</figure>
  </div>`
  );
}
