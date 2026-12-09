import { seedNotes } from '../shell/seeds.js';
import { voiceHtml } from './rumor.js';
// 柜台（杂货铺、茶点摊、路南的摊子）和樟树下的茶桌。
import { TEA_DEEDS } from '../content/market.js';
import { ITEMS } from '../content/items.js';
import { TEA_TEXT } from '../content/life-text.js';
import { offlineVoiceLine } from '../shell/voice.js';
import { fill, signed } from '../content/text.js';
import { takeKind, kindOf } from '../content/pantry.js';
import { button, actions, close, title, para, itemRow, itemList, esc } from './html.js';

/** 价钱为什么涨落：“刚上市+1，傍晚处理−1”。 */
const priceWhy = why => why.map(([text, n]) => text + signed(n)).join('，');

export function marketView(m, game, here) {
  const shop = m.shop || 'market';
  const market = game.ask('market', shop, here);
  const coins = game.ask('home').coins;
  const seeds = new Map(game.ask('farm.seeds').map(row => [row.seed, row]));
  const season = game.ask('clock').season;
  const wares = market.wares.map(ware =>
    itemRow({
      icon: ware.item,
      name: ware.name,
      notes: [
        `${ware.price}文 · ${ware.qty}份 · 余${ware.left}`,
        priceWhy(ware.why),
        ...seedNotes(seeds.get(ware.item), season),
      ],
      acts: button('marketBuy', '买一回', {
        data: { item: ware.item },
        disabled: coins < ware.price || !ware.left,
      }),
    }),
  );
  const stall = market.stall;
  const sellable = game
    .ask('goods', here)
    .filter(item => item.sell > 0 && (!stall || stall.takes.includes(kindOf(item.id))))
    .map(item => {
      const t = stall ? stall.left : market.takes[takeKind(item.id)];
      const left = t.full
        ? `今天原价还收${t.full}份`
        : t.half
          ? `收满了，再收${t.half}份半价`
          : '今天收够了';
      return itemRow({
        icon: item.id,
        name: item.name,
        count: item.n,
        notes: [
          t.full ? `每份${item.sell}文起` : `半价每份${Math.max(1, Math.floor(item.sell / 2))}文`,
          left,
        ],
        acts: button('marketSell', '卖一份', {
          data: { item: item.id },
          disabled: !t.full && !t.half,
        }),
      });
    });
  const sellNote = stall
    ? `${stall.owner}收这几样：${stall.takes.map(k => ITEMS[k]?.name || k).join('、')}。一天只收几份，集日收得多。`
    : '铺子每样每天只收几份，收满了只给半价。鱼和鲜货也可以卖给想要的乡邻。';
  const sellSide = market.buys
    ? `${itemList(sellable, stall ? '行囊里没有这个摊子收的东西。' : '行囊里还没有可卖的东西。')}
        ${para(sellNote, 'aside')}`
    : para('茶摊只卖不收。要卖东西去杂货铺，或者问问想要的乡邻。', 'aside');
  const name = stall ? `${stall.name} · ${stall.owner}` : shop === 'tea' ? '茶点摊' : '杂货铺';
  const play =
    !stall || !market.fair
      ? ''
      : stall.id === 'peddler'
        ? peddlerGames(game.ask('fair.game', 'lot', here), game.ask('fair.game', 'toss', here), m)
        : fairGame(game.ask('fair.game', stall.id, here), game, here, m.line);
  const ware = stall?.id === 'peddler' ? wareShop(game.ask('ware.shop', here), coins) : '';
  return `${title(name, `${market.fair ? '今日赶集 · ' : ''}手头 ${coins} 文`)}
    ${stall ? para(`“${stall.hawk}”`, 'say') + para(stall.who, 'aside') : ''}
    <div class="two">
      <section><h3>今日的货</h3>${itemList(wares, '今天的货卖完了，明早再来。')}</section>
      <section><h3>卖点随身带的</h3>${sellSide}</section>
    </div>
    ${ware}
    ${play}
    ${actions(close('收好东西，继续走', false))}`;
}

/** 货郎摊上添家什：海碗、浅盘、托盘（规则在 sim/plugins/table.js）。 */
function wareShop(rows, coins) {
  const items = rows.map(r =>
    itemRow({
      name: r.name,
      notes: [`${r.coins}文 · 家里有${r.have}${r.kind === 'tray' ? '个' : '只'}`, r.reason],
      acts: button('wareBuy', '买一个', {
        data: { kind: r.kind },
        disabled: !!r.reason || coins < r.coins,
      }),
    }),
  );
  return `<section><h3>添置家什</h3>${itemList(items, '')}
    ${para('碗盘多几只，一顿能多摆几样；有了托盘一次端三样进屋。', 'aside')}</section>`;
}

/** 集日摊子上的小玩意：猜斤两三个按钮；比大瓜列出行囊里能上秤的菜。玩过了只留一句。 */
function fairGame(g, game, here, line) {
  if (!g) return '';
  const head = `<h3>集日小玩意 · ${esc(g.title)}</h3>`;
  if (g.reason)
    return `<section>${head}${line ? para(line, 'say') : ''}${para(g.reason, 'aside')}</section>`;
  if (g.kind === 'guess')
    return `<section>${head}${para(g.intro, 'say')}${para(`押${g.cost}文，猜中退押钱、白得一块肉。`, 'aside')}
      <div class="acts">${Object.entries(g.choices)
        .map(([choice, label]) => button('fairPlay', label, { data: { kind: 'guess', choice } }))
        .join('')}</div></section>`;
  const crops = game
    .ask('goods', here)
    .filter(item => item.carried > 0 && g.crops.includes(kindOf(item.id)))
    .map(item =>
      itemRow({
        icon: item.id,
        name: item.name,
        count: item.carried,
        notes: ['称完还归你'],
        acts: button('fairPlay', '上秤', { data: { kind: 'weigh', item: item.id } }),
      }),
    );
  return `<section>${head}${para(g.intro, 'say')}
    ${itemList(crops, '行囊里没有能上秤的当季大菜（南瓜、白菜、萝卜、黄瓜）。')}</section>`;
}

/** 货郎摊上的抽签、套小瓦罐（规则在 sim/plugins/fair-games.js）。抽完、扔完的那句留在小窗里。 */
function peddlerGames(lot, toss, m) {
  const say = (kind, text) => (m.play === kind && m.line ? para(m.line, 'say') : text);
  const lotPart = lot.reason
    ? say('lot', '') + para(lot.reason, 'aside')
    : say('lot', para(lot.intro, 'say')) +
      para(`${lot.cost}文一支。上签给一件摆件，中签一颗糖，下签一把炒豆。`, 'aside') +
      `<div class="acts">${button('fairLot', `抽一支（${lot.cost}文）`, { main: true })}</div>`;
  const bar = toss.targets
    .map(
      t =>
        `<em class="${t.far ? 'hot' : 'ok'}" style="left:${t.zone[0]}%;width:${t.zone[1] - t.zone[0] + 1}%" title="${esc(t.name)}${t.had ? '（家里有了）' : ''}"></em>`,
    )
    .join('');
  const tossPart = toss.reason
    ? say('toss', '') + para(toss.reason, 'aside')
    : say('toss', para(toss.intro, 'say')) +
      para(
        (toss.going ? '' : `${toss.cost}文一轮。`) +
          '按住蓄力、松手掷出：前段（绿）够着近处的零嘴罐，后段（红）够着远处的摆件。一轮只兑套中最好的那一个。',
        'aside',
      ) +
      `<p class="fire-bar needle"><span>力道</span><i>${bar}<b data-toss-needle></b></i><span>还剩${toss.rings}个圈</span></p>
      <div class="acts"><button class="main" data-toss-hold>${toss.going ? '按住，松手掷圈' : `按住，松手掷圈（${toss.cost}文）`}</button></div>`;
  return `<section><h3>集日小玩意 · 抽签</h3>${lotPart}</section>
    <section><h3>集日小玩意 · 套小瓦罐</h3>${tossPart}</section>`;
}

/** 茶摊上一件事的说明：花多少时辰、钱和身上会怎样。数从 TEA_DEEDS 来，和规则结算的是同一份。 */
function deedNote(deed) {
  if (deed.note) return deed.note;
  const effects = [
    deed.coins > 0 && `钱${signed(deed.coins)}`,
    deed.water && `水分${signed(deed.water)}`,
    deed.mood && `心情${signed(deed.mood)}`,
    deed.relation && `人情${signed(deed.relation)}`,
  ].filter(Boolean);
  const head = deed.coins < 0 ? `${-deed.coins}文` : deed.minutes ? '一段时辰' : '';
  return [head, effects.join('，')].filter(Boolean).join(' · ');
}

function teaStory(m, game, voiceLine) {
  if (m.voice && m.forecast) {
    const { headline } = game.ask('narrate.morning');
    if (headline?.key === m.voice) {
      const line = voiceLine(headline);
      if (line.text) {
        const [before, after] = TEA_TEXT.listen.split('{gossip}');
        return esc(fill(before, { forecast: m.forecast })) + voiceHtml(line) + esc(after);
      }
    }
  }
  return voiceHtml({ text: m.line || '树荫落在桌上。坐一会儿，听听村里的事。' });
}

export function teaView(m, game, _here, voiceLine = offlineVoiceLine) {
  const t = game.ask('tea');
  const [tea, taste] = t.tea;
  const rows = t.options.map(({ kind, reason }) => {
    const deed = TEA_DEEDS[kind];
    return itemRow({
      name: deed.label.replace('{tea}', tea),
      notes: [reason || deedNote(deed)],
      acts: button('teaDo', deed.act, { data: { kind }, disabled: !!reason }),
    });
  });
  return `${title('樟树下坐坐', taste)}
    <p>${teaStory(m, game, voiceLine)}</p>
    ${itemList(rows, '')}
    ${actions(close('起身', false))}`;
}
