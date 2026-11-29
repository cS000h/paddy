// 托桂嫂缝衣（G-42 三·方案 A）：托阿满从县城捎一匹苏绣云纹绸缎，交给桂嫂，两天后缝好一件云纹青绸衫
// 放进衣箱。只是一件合场合的衣裳（content/attire.js），不加好感、不加钱、不加数。话在 content/tailor.js。
// 存档记缝好那天（0 是没托她缝）。
//   tailor.sew {at}  走到桂嫂跟前，把身上的绸缎交给她 → tailor.taken {due, line}
//     已经有这件衣裳、正在缝：拒绝，绸缎留在身上
//   缝好那天清早：衣箱里多一件，手记里记一笔
//   查询 tailor → {due, owned, has}
import { is } from '../../kernel/schema.js';
import { refuse } from '../../kernel/dispatch.js';
import { fill } from '../../content/text.js';
import { TAILOR as T } from '../../content/tailor.js';
import { near } from './people.js';
import { registerResidentOptions } from '../resident-options.js';

export const tailor = {
  id: 'sim.tailor',
  requires: [
    'schema',
    'commands',
    'queries',
    'reactions',
    'core',
    'people',
    'pack',
    'residents',
    'wardrobe',
    'compute',
  ],
  writes: ['tailor'],
  install(ctx) {
    const { schema, commands, queries, reactions, core, people, pack, residents, wardrobe } =
      ctx.services;
    schema.slice('tailor', {
      initial: () => ({ due: 0 }),
      validate: t => is.int(t.due, 0) || 'tailor',
    });
    const owned = w => wardrobe.owns(w, people.who(w), 'coat', T.coat);

    commands.register('tailor.sew', ({ draft, input, fact }) => {
      const w = draft.world;
      people.place(w, input.at);
      const her = residents.positions(w).find(p => p.id === T.by);
      const me = people.me(w);
      if (!her?.visible || her.map !== me.map || !near(me, her)) refuse(T.far);
      if (owned(w)) refuse(T.had);
      if (w.tailor.due) refuse(fill(T.busy, { day: w.tailor.due }));
      if (pack.count(w, people.who(w), T.cloth) < 1) refuse(T.none);
      pack.use(w, people.who(w), T.cloth, 1, '交给桂嫂缝衣裳');
      w.tailor.due = w.clock.day + T.days;
      fact('tailor.taken', { due: w.tailor.due, line: '桂嫂说：“' + T.take + '”' });
    });

    reactions.on(
      'day.started',
      s => {
        const w = s.world;
        if (!w.tailor.due || w.clock.day < w.tailor.due) return;
        w.tailor.due = 0;
        wardrobe.grant(w, people.who(w), 'coat', T.coat);
        core.post(w, { title: T.title, text: '桂嫂说：“' + T.done + '”' });
      },
      { priority: 37 },
    );

    queries.define('tailor', w => ({
      due: w.tailor.due,
      owned: owned(w),
      has: pack.count(w, people.who(w), T.cloth) > 0,
    }));

    // 和桂嫂说话：身上带着绸缎、还没这件衣裳，多一行「托她缝」；正在缝说哪天好
    registerResidentOptions(ctx, T.by, ({ ask, day }) => {
      const t = ask('tailor');
      if (t.owned) return [];
      if (t.due)
        return [
          {
            key: 'tailor.wait.' + t.due,
            group: '缝衣',
            label: '青绸衫缝得怎样了',
            line: '“' + fill(T.busy, { day: t.due }) + '”',
          },
        ];
      if (!t.has) return [];
      return [
        {
          key: 'tailor.sew.' + day,
          group: '缝衣',
          label: T.label,
          icon: T.cloth,
          confirm: T.confirm,
          command: 'tailor.sew',
          input: {},
          result: 'tailor.taken',
        },
      ];
    });
  },
};
