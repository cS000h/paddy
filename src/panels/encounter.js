import { PEOPLE } from '../content/people.js';
import { actions, button, close, esc } from './html.js';
import { itemImg } from './icons.js';
import { voiceHtml } from './rumor.js';

function options(m, rows) {
  if (!rows.length) return '';
  if (!m.open) return button('encounterMenu', '接话', { main: true });
  const back = button('encounterMenu', '返回', { data: { group: m.pending ? m.group || '' : '' } });
  const selected = m.pending && rows.find(r => r.key === m.pending);
  if (selected)
    return (
      button('encounterPick', selected.confirm, {
        main: true,
        data: { key: selected.key, confirm: 'yes' },
      }) + back
    );
  // 规则已把置顶的情境项排在最前；只在最前面那一项上做记号，不另外判断该谁置顶。
  const first = rows[0];
  const firstRows = first.group ? rows.filter(row => row.group === first.group) : [first];
  const pinned = firstRows.some(row => row.category === 'situation') ? first : null;
  const groups = new Set();
  const buttons = [];
  for (const row of rows) {
    if (row.group && !m.group) {
      if (!groups.has(row.group)) {
        const cls = ['expandable', pinned?.group === row.group && 'situation']
          .filter(Boolean)
          .join(' ');
        buttons.push(
          button('encounterMenu', row.group, {
            data: row.plot ? { group: row.group, picker: 'field' } : { group: row.group },
            cls,
          }),
        );
      }
      groups.add(row.group);
    } else if ((row.group || '') === (m.group || '')) {
      const cls = !row.group && pinned?.key === row.key ? 'situation' : '';
      buttons.push(
        button('encounterPick', '', {
          data: { key: row.key },
          disabled: !!row.reason,
          cls,
          html:
            (row.icon ? itemImg(row.icon) : '') +
            esc(row.label) +
            (row.reason ? ' · ' + esc(row.reason) : ''),
        }),
      );
    }
  }
  if (m.group) buttons.push(back);
  return buttons.join('');
}
export function encounterView(m, game, here) {
  const id = m.who || m.id;
  const match = m.kind === 'visitor' ? game.ask('match') : null;
  const caller = m.kind === 'visitor' ? game.ask('match.visit') : null;
  const host = match?.id === id ? match : caller?.id === id ? caller : null;
  const passer = m.kind === 'visitor' ? game.ask('passers').find(p => p.id === id) : null;
  const visitor =
    m.kind === 'visitor'
      ? game.ask('visitors').active.find(v => v.id === id) ||
        (host?.id === id ? host : null) ||
        passer
      : null;
  const name = visitor?.name || PEOPLE[id]?.name || '过客';
  const rows = game.ask('interaction.options', id, here, m.walking);
  if (m.field) {
    const view = m.fieldView;
    const marks = rows
      .filter(r => r.plot)
      .map(r => {
        if (!view) return '';
        const { x, y } = r.plot;
        const chosen = m.field.x === x && m.field.y === y;
        const label = esc(
          r.label + '，第 ' + (y - view.top + 1) + ' 行第 ' + (x - view.left + 1) + ' 畦',
        );
        return `<button class="crop-pick" data-do="encounterPick" data-key="${esc(r.key)}" aria-label="${label}" aria-pressed="${chosen}" style="left:${view.x + x * view.step}px;top:${view.y + y * view.step}px;width:${view.step}px;height:${view.step}px"></button>`;
      });
    return `<div class="field-caption">${m.field === true ? '点田里的一畦，请石伯看看。' : '<b>' + esc(name) + '</b> ' + esc(m.line)}</div>${marks.join('')}
      <div class="npc-actions">${actions(button('encounterMenu', '回到石伯身边'), close('告辞', false))}</div>`;
  }
  const x = Number(m.anchor?.x) || 160,
    y = Number(m.anchor?.y) || 140;
  return `<div class="npc-bubble" style="--npc-x:${x}px;--npc-y:${y}px"><b>${esc(name)}</b>
    <p class="say">${esc(m.line || '')}</p>${m.chat ? '<p class="say">' + voiceHtml(m.chat) + '</p>' : ''}${m.favorite ? '<small>记下了最爱吃的' + esc(m.favorite) + '</small>' : ''}</div>
    <div class="npc-actions">${actions(options(m, rows), host?.id === id || passer ? '' : button('bookWho', '看人', { data: { who: id } }), close('告辞', false))}</div>`;
}
