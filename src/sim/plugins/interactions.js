// 同一份只读选项给按钮和点击时的复核使用。各条命令仍由原玩法在自己的事务里结算。
import { ENCOUNTER_WORDS as words, RESIDENT_MENU as menu } from '../../content/encounters.js';
import { TOPICS } from '../../content/talk.js';
import { near } from './people.js';

function forVisitor(v, ask, at) {
  const choices = [];
  if (!v.talkedToday)
    choices.push({
      key: 'listen',
      label: '听他讲来意',
      command: 'visitor.talk',
      input: { id: v.id },
      result: 'visitor.talked',
    });
  if (v.done) return choices;
  if (v.need.kind === 'dish') {
    const dishes = ask('kitchen', at).carried;
    for (const d of dishes)
      choices.push({
        key: 'serve.' + d.id,
        group: '交付饭菜',
        label: d.name,
        confirm: '把' + d.name + '交给' + v.name,
        command: 'visitor.fulfill',
        input: { id: v.id, dish: d.id },
        result: 'visitor.fulfilled',
      });
    if (!dishes.length)
      choices.push({
        key: 'need',
        label: '要带什么来？',
        line: words.bringDish(v.need.text),
      });
  } else {
    const item = ask('goods', at).find(i => i.id === v.need.item);
    const name = item?.name || v.need.text;
    const have = item?.carried || 0;
    choices.push({
      key: 'deliver.' + v.need.item,
      label: '交付' + v.need.n + '份' + name,
      icon: v.need.item,
      reason: have < v.need.n ? '带着' + have + '份，还差' + (v.need.n - have) + '份' : '',
      confirm: '把' + v.need.n + '份' + name + '交给' + v.name,
      command: 'visitor.fulfill',
      input: { id: v.id },
      result: 'visitor.fulfilled',
    });
  }
  return choices;
}
function ranked(row, category, rank = menu.rank[category]) {
  return { ...row, category, rank };
}

function situationRank(row, late) {
  const ranks = menu.situation;
  if (row.command === 'favor.help') return ranks.help;
  if (row.key.startsWith('heard.')) return ranks.heard;
  if (row.command === 'visit.meet') return ranks.appointment;
  if (row.command === 'scene.choose') return ranks.scene;
  if (row.command === 'debt.do') {
    const kind = row.input.kind;
    if (kind === 'dun' || (kind === 'repay' && late)) return ranks.dueDebt;
    if (kind === 'lend') return ranks.today;
  }
  if (menu.today.includes(row.command)) return ranks.today;
  return ranks.regular;
}

function menuRows(options, late) {
  const groups = new Map();
  for (const row of options) {
    let item;
    if (row.command === 'talk') item = ranked(row, 'chat');
    else if (row.command === 'gift') item = ranked(row, 'gift');
    else if (row.command === 'invite') item = ranked(row, 'meet');
    else if (menu.keepGroups.includes(row.group)) item = ranked(row, 'other');
    else if (menu.services.some(id => row.command === id || row.key.startsWith(id)))
      item = ranked(row, 'other', menu.serviceRank);
    else item = ranked(row, 'situation', situationRank(row, late));

    const key = row.group || row;
    const entry = groups.get(key) ?? { group: row.group, rank: item.rank, rows: [] };
    entry.rank = Math.min(entry.rank, item.rank);
    entry.rows.push(item);
    groups.set(key, entry);
  }
  const entries = [...groups.values()].sort((a, b) => a.rank - b.rank);
  // 一个组用它最急的选项参与排序，组内仍按原先的顺序。
  const isSituation = entry => entry.rows.some(row => row.category === 'situation');
  const pin = entries.find(isSituation);
  const more = new Set(
    entries.filter(
      entry => isSituation(entry) && entry !== pin && !menu.keepGroups.includes(entry.group),
    ),
  );
  const count = () => entries.length - more.size + Number(more.size > 0);
  for (const entry of entries.slice().reverse()) {
    if (count() <= menu.limit) break;
    if (entry !== pin && !menu.keepGroups.includes(entry.group)) more.add(entry);
  }
  const merged = entries
    .filter(entry => more.has(entry))
    .flatMap(entry =>
      entry.rows.map(row => ({
        ...row,
        group: menu.more,
        label: entry.group ? menu.mergedLabel(entry.group, row.label) : row.label,
      })),
    );
  // 「还有」占被收进去的第一个入口，下面的条目仍按原入口顺序排列。
  const first = entries.find(entry => more.has(entry));
  return entries.flatMap(entry => (entry === first ? merged : more.has(entry) ? [] : entry.rows));
}

function forResident(person, ask, at, walking, compute) {
  const to = person.id,
    bond = ask('bonds').find(b => b.id === to);
  const day = ask('clock').day;
  const finish = options => {
    const late = ask('debts').owe.some(debt => debt.who === to && day >= debt.due);
    return menuRows(options, late);
  };
  const options = walking ? [] : compute.run('resident.options', { person, ask, at, day }, []);
  const visits = ask('visits'),
    visit = visits.active;
  if (visit?.due && visit.npc === to && person.waiting && !walking)
    options.unshift({
      key: 'meet.' + visit.day,
      label: '坐下赴约',
      command: 'visit.meet',
      input: {},
      result: 'appointment.fulfilled',
    });
  if (!bond.talkedToday)
    options.push({
      key: 'talk',
      label: bond.known ? '招呼一声' : '报上名字',
      command: 'talk',
      input: { to, walking, reply: true },
      result: 'person.talked',
    });
  else {
    // 照原来的说话纸：招呼过了才往下问；近况、安排、天色各一天一回，天黑不问安排，熟了才约。
    for (const topic of ['news', 'plan', 'sky'])
      if (!bond.asked.includes(topic) && !(topic === 'plan' && person.atDoor))
        options.push({
          key: 'topic.' + topic,
          group: '聊聊',
          label: TOPICS[topic],
          command: 'talk',
          input: { to, topic, walking },
          result: 'person.talked',
        });
    if (visits.canInvite && bond.known >= 1 && !person.atDoor)
      options.push({
        key: 'invite.' + to,
        label: '约明天午前茶摊坐坐',
        command: 'invite',
        input: { to },
        result: 'appointment.made',
      });
  }
  if (bond.giftedToday) return finish(options);
  for (const i of ask('goods', at).filter(i => i.gift && i.carried > 0))
    options.push({
      key: 'gift.' + i.id,
      group: '递东西',
      label: i.name + ' ×' + i.carried,
      icon: i.id,
      confirm: '递出' + i.name,
      command: 'gift',
      input: { to, item: i.id },
      result: 'gift.given',
    });
  for (const d of ask('kitchen', at).carried)
    options.push({
      key: 'dish.' + d.id,
      group: '递东西',
      label: d.name,
      confirm: '递出' + d.name,
      command: 'gift',
      input: { to, dish: d.id },
      result: 'gift.given',
    });
  return finish(options);
}
export const interactions = {
  id: 'sim.interactions',
  requires: ['queries', 'people', 'residents', 'compute'],
  writes: [],
  install(ctx) {
    const { queries, people, residents } = ctx.services;
    queries.define('interaction.options', (w, id, at, walking = false) => {
      const ask = (name, ...args) => queries.run(name, w, ...args);
      const me = people.me(w),
        here = at || me;
      const person = residents.positions(w).find(p => p.id === id && p.visible && p.map === me.map);
      if (person) return forResident(person, ask, here, walking, ctx.services.compute);
      // 集日渡口立木牌的外乡钓客（sim/plugins/fair-match.js）
      const host = ask('match');
      if (host && host.id === id && host.map === me.map && near(here, host))
        return ask('match.options');
      // 比完第二天上门来的钓客（sim/plugins/match-visit.js）
      const caller = ask('match.visit');
      if (caller && caller.id === id && caller.map === me.map && near(here, caller))
        return ask('match.visit.options');
      // 路过的外乡过客（sim/plugins/passers.js）
      const passer = ask('passers').find(p => p.id === id && p.map === me.map && near(here, p));
      if (passer) return ask('passer.options', id);
      const visitor = ask('visitors').active.find(
        v => v.id === id && v.map === me.map && near(here, v),
      );
      return visitor ? forVisitor(visitor, ask, here) : [];
    });
  },
};
