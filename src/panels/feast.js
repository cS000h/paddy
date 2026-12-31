import { PEOPLE } from '../content/people.js';
import { feastAllows } from '../content/feast-flow.js';
import { RECIPES } from '../content/recipes.js';
import { button, esc } from './html.js';
import { heroPortraitUrl } from './icons.js';
import { servedImg } from './stove-picture.js';

// 短评只转述已经发生的反应。每家语气不同，但不凭空补夸奖或吃光。
const SHORT = {
  shi: { praise: '火候好，吃着香。', plain: '家常，正好。', bad: '下回火放小些。' },
  gui: { praise: '做得实在，真爽口。', plain: '热乎乎的，挺好。', bad: '下回我陪你看火。' },
  aman: { praise: '放了筷子还想吃！', plain: '下饭，再盛点饭。', bad: '这锅火跑快了吧？' },
  qiao: { praise: '尝完还留着香。', plain: '味道淡些也好。', bad: '这回不大合口。' },
  zhou: { praise: '这个味儿，我记得。', plain: '慢慢吃，正好。', bad: '喝口茶顺一顺。' },
  yun: { praise: '好吃，我还想尝。', plain: '清淡，也吃得惯。', bad: '我少吃一口。' },
};

const join = names => names.map(esc).join(' · ');
const tag = (text, kind) => `<span class="feast-chip ${kind}">${text}</span>`;

function dishPicture(dish) {
  if (!dish) return '';
  const recipe = RECIPES.find(([name]) => name === dish.base);
  const [, method, items, spices] = recipe || [];
  return servedImg({ ...dish, method, items, spices });
}

export function feastView({ result }, game, _here, _voiceLine, _voiceAlias, phase) {
  const hero = game.ask('hero').id;
  const brought = game.ask('banquet').dishes.filter(d => d.by === hero);
  const tastedIds = new Set(
    Object.values(result.meals)
      .flat()
      .map(meal => meal.id),
  );
  const main =
    brought.find(d => d.id === result.firstEmpty?.id) ||
    brought.find(d => d.name === result.favorite?.name && tastedIds.has(d.id)) ||
    brought.find(d => tastedIds.has(d.id)) ||
    brought[0];
  const other = [
    ...new Set(brought.filter(d => d !== main && d.name !== main?.name).map(d => d.name)),
  ];
  const diners = main
    ? Object.keys(result.meals).filter(
        id => PEOPLE[id] && result.meals[id].some(d => d.id === main.id),
      )
    : [];
  const comments = diners
    .flatMap(id => {
      const reaction = result.reactions.find(r => r.by === id && r.name === main.name);
      const text = SHORT[id]?.[reaction?.kind];
      return text ? [{ person: PEOPLE[id], text }] : [];
    })
    .slice(0, 3);
  const eaten = [...new Set(result.eaten.map(d => d.name))];
  const names = diners.map(id => PEOPLE[id].name);

  return `<header class="feast-card-head">
      <h2 id="feast-card-title">席间小结</h2><span>秋分 · 樟树下</span>
    </header>
    <section class="feast-card-dish">
      ${dishPicture(main)}
      <div>${
        main
          ? `<div class="feast-card-name"><b>${esc(main.name)}</b>
        ${main.fits ? tag('应景', 'festive') : ''}${main.left === 0 ? tag('一扫而空', 'empty') : ''}
        </div>${other.length ? `<p class="feast-card-other">也端来了：${join(other)}</p>` : ''}`
          : '空手来坐坐，也有人留了一碗饭。'
      }</div>
    </section>
    <section class="feast-card-replies">
      <p>${names.length ? `${join(names)} 都动了筷` : main ? '这道菜还留在桌上。' : '乡亲们围坐着吃了一席。'}</p>
      ${
        comments.length
          ? `<ul>${comments
              .map(
                ({ person, text }) => `<li><img class="pixel" width="32" height="36" alt=""
        src="${heroPortraitUrl(person.look)}">
        <b>${esc(person.name)}</b><span>${esc(text)}</span></li>`,
              )
              .join('')}</ul>`
          : ''
      }
    </section>
    <footer class="feast-card-foot">
      <p>${eaten.length ? `同席尝了：${join(eaten)}` : '和乡亲们一同坐了坐。'}</p>
      ${feastAllows(phase, 'close') ? button('close', '起身', { cls: 'feast-card-close' }) : ''}
    </footer>`;
}
