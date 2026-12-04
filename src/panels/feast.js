import { PEOPLE } from '../content/people.js';
import { actions, close, para, title } from './html.js';

export function feastView({ result, brought }) {
  const tasted = Object.entries(result.meals).flatMap(([id, dishes]) =>
    dishes
      .filter(
        d =>
          brought.includes(d.name) && result.reactions.some(r => r.by === id && r.name === d.name),
      )
      .map(d => PEOPLE[id].name + '尝了' + d.name),
  );
  const praise = result.reactions
    .filter(r => r.kind === 'praise')
    .map(r => PEOPLE[r.by].name + '夸了' + r.name);
  return (
    title('秋社吃过了') +
    para(brought.length ? '你端上桌：' + brought.join('、') + '。' : '') +
    para(tasted.length ? tasted.join('；') + '。' : '') +
    para(praise.length ? praise.join('；') + '。' : '') +
    para(result.eaten.length ? '你吃了' + result.eaten.map(d => d.name).join('、') + '。' : '') +
    actions(close('起身'))
  );
}
