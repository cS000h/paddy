import { termOf } from '../src/content/calendar.js';
import { CROPS } from '../src/content/items.js';
import { RECIPES } from '../src/content/recipes.js';

// 已留给手写对照的桂嫂、小乔、云姑盼头不再分给试写。
const leads = ['shi', 'aman', 'qiao', 'gui', 'zhou', 'yun'];
const topics = [
  '盼头',
  '盼头',
  '手头的活',
  '近日见闻',
  '手头的活',
  '手头的活',
  '手头的活',
  '近日见闻',
  '近日见闻',
  '手头的活',
];
const sampleDays = [15, 40, 70, 100, 6, 21, 34, 49, 57, 84];
function present(q) {
  return [
    ...q('bonds').map(({ id, name, moodWord }) => ({ id, name, mood: moodWord })),
    ...[...q('passers'), ...q('visitors').active].map(({ id, name, title }) => ({
      id,
      name,
      title,
      mood: '未知',
    })),
  ];
}
const hopes = q =>
  q('hopes').map(({ who, want, stage, state }) => ({
    who,
    want: state === 'idle' ? '尚未说起' : want,
    stage: stage ?? { done: '已如愿', failed: '没能如愿', idle: '尚未起念' }[state],
  }));
function heard(q, from) {
  const rows = q('heard')
    .filter(r => !r.secret && r.day >= from)
    .map(({ day, act, who, to, line }) => ({ day, act, who, to, line }));
  const chat = r => r.act === 'chat' || r.line.includes('闲聊');
  return [...rows.filter(r => !chat(r)).slice(0, 11), ...rows.filter(chat).slice(0, 1)];
}
function snapshot(q) {
  const c = q('clock'),
    a = q('almanac'),
    w = q('weather'),
    m = q('market');
  const available = new Set(m.wares.filter(x => x.left > 0).map(x => x.item));
  for (const crop of Object.values(CROPS))
    if (crop.seasons.includes(c.season)) available.add(crop.produce);
  return {
    day: c.day,
    season: c.seasonName,
    term: termOf(c),
    festival: a.today?.name,
    next: a.next?.name,
    year: a.yearName,
    people: present(q),
    playerMood: q('body').moodWord,
    heard: heard(q, c.day - 6),
    hopes: hopes(q),
    households: q('purse').map(({ id, name, fortuneWord }) => ({ id, name, fortune: fortuneWord })),
    weather: { today: w.name, tomorrow: w.forecast.name },
    recipes: RECIPES.filter(([, , items]) => items.every(id => available.has(id))).map(
      ([name]) => name,
    ),
    market: {
      fair: m.fair,
      wares: m.wares
        .filter(x => x.left > 0)
        .map(({ item, name, price }) => ({ item, name, price: price + '文' })),
    },
  };
}
export function sample(settle, toEvening) {
  return sampleDays.map((day, i) => {
    const seed = i + 1,
      g = settle(seed),
      q = k => g.ask(k);
    let log = null;
    const sleep = () => {
      toEvening(g);
      if (log) log.push(...heard(q, q('clock').day));
      const r = g.dispatch('sleep', {});
      if (!r.ok) throw Error(r.reason);
    };
    const visits = [];
    while (q('clock').day < day) {
      const before = q('clock').day >= day - 7 ? present(q) : null;
      sleep();
      if (before) {
        const after = present(q);
        for (const [left, right, verb] of [
          [before, after, '离村了'],
          [after, before, '进村了'],
        ])
          for (const p of left)
            if (!right.some(x => x.id === p.id))
              visits.unshift({ day: q('clock').day, who: p.id, line: p.name + verb + '。' });
      }
    }
    const pack = snapshot(q);
    const id = leads[i % leads.length];
    const resident = q('residents').find(p => p.id === id);
    pack.lead = {
      id,
      name: resident.name,
      topic: topics[i],
      doing: resident.doing,
      place: resident.place,
    };
    pack.heard = [
      ...pack.heard.filter(x => x.act !== 'chat'),
      ...visits.slice(0, 3),
      ...pack.heard.filter(x => x.act === 'chat'),
    ];
    // 掷骰用的属性和未来实况永远不拼进第一幕。
    const attrs = Object.fromEntries(q('persona').attrs.map(x => [x.id, x.value]));
    let previous = pack.people;
    const future = [];
    for (let n = 1; n <= 5; n++) {
      sleep();
      const people = present(q),
        now = q('weather').name;
      const events = [
        {
          day: day + n,
          line:
            n === 1 && now !== pack.weather.tomorrow
              ? '原报' + pack.weather.tomorrow + '，实际是' + now + '。'
              : '天色是' + now + '。',
          weather: true,
        },
      ];
      for (const [before, after, verb] of [
        [previous, people, '离村了'],
        [people, previous, '进村了'],
      ])
        for (const p of before)
          if (!after.some(x => x.id === p.id))
            events.push({ day: day + n, who: p.id, line: p.name + verb + '。' });
      previous = people;
      log = events;
      future.push({
        day: day + n,
        people: people.map(({ id, name }) => ({ id, name })),
        hopes: hopes(q),
        events,
      });
    }
    // 每天单独截取，避免后一天才听到的消息倒灌到第三天。
    toEvening(g);
    log.push(...heard(q, day + 5));
    return { seed, pack, attrs, future };
  });
}
