// 收拾屋子：上头是三处摆件（窗台、书架顶、书案一角），下面是六处摆设，一处一栏，四种样子一排。已经置办的点「换上」，没置办的写着托谁做、几文。
// 县城货写「托阿满进城捎」（和阿满说话时托，sim/plugins/town.js）。规则在 sim/plugins/decor.js，这里只问 'decor'。
import { title, button, actions, close, esc, para } from './html.js';

export function decorView(modal, game) {
  const decor = game.ask('decor');
  const coins = game.ask('home').coins;
  const slots = Object.entries(decor).map(([slot, d]) => {
    const rows = d.styles.map(s => {
      const act = s.on
        ? '<span class="decor-on">摆着</span>'
        : s.owned
          ? button('decorSet', '换上', { data: { slot, style: s.id } })
          : s.from === 'town'
            ? '<span class="decor-town">托阿满进城捎</span>'
            : button('decorBuy', `托${s.maker} · ${s.price}文`, {
                data: { slot, style: s.id },
                disabled: coins < s.price,
              });
      return `<li${s.on ? ' class="chosen"' : ''}><b>${esc(s.name)}</b><small>${esc(s.desc)}</small>${act}</li>`;
    });
    return `<section class="decor-slot"><h3>${esc(d.name)}</h3><ul>${rows.join('')}</ul></section>`;
  });
  return `${title('收拾屋子', `手头 ${coins} 文`)}
    ${modal.line ? para(modal.line, 'say') : para('只换好看，不添别的。置办过的收着，随时换回。', 'aside')}
    ${shownView(game)}
    <div class="decor-slots">${slots.join('')}</div>
    ${actions(close('收起', false))}`;
}

/** 展陈位：窗台、书架顶、书案一角各摆一件攒下的稀罕物（规则在 sim/plugins/display.js，问 'display'）。 */
function shownView(game) {
  const { spots, can } = game.ask('display');
  const rows = spots.map(s => {
    const put = can
      .filter(c => c.id !== s.item)
      .map(c => button('displayPut', `摆${c.name}`, { data: { spot: s.id, item: c.id } }));
    const take = s.item ? button('displayTake', '收回', { data: { spot: s.id } }) : '';
    const what = s.item ? `<small>摆着${esc(s.itemName)}</small>` : '<small>空着</small>';
    return `<li${s.item ? ' class="chosen"' : ''}><b>${esc(s.name)}</b>${what}<span class="decor-acts">${take}${put.join('')}</span></li>`;
  });
  const hint = can.length ? '' : para('攒下青瓷片、古钱、樟木块这些稀罕物，就能摆出来。', 'aside');
  return `<section class="decor-slot decor-show"><h3>摆件</h3>${hint}<ul>${rows.join('')}</ul></section>`;
}
