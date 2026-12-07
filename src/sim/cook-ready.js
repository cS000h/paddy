// 掌火前校验：按 cook 命令原有顺序检查灶台、做法、摆满、体力、柴与食材。
import { ENERGY_LINES } from '../content/body.js';
import { MAPS } from '../content/maps/index.js';
import { refuse } from '../kernel/dispatch.js';
import { near } from './plugins/people.js';

export function atStove(w, input, people, checkOnly = false) {
  const p = checkOnly ? { ...people.me(w), ...(input.at || {}) } : people.place(w, input.at);
  const stove = MAPS[p.map].objects.find(([k, x, y]) => k === 'stove' && near(p, { x, y }));
  if (!stove || !people.atHome(w, people.who(w), input.at)) refuse('回檐下灶台边才能做饭');
}

export function cookReady(w, input, { people, home, preview, pack }, checkOnly = false) {
  atStove(w, input, people, checkOnly);
  const id = people.who(w),
    k = home(w),
    p = preview(w, input);
  if (k.dishes.length + p.servings > 40) refuse('灶台摆满了，先吃掉一些');
  const action = (p.method === 'mix' ? 'mix' : 'cook') + (p.cut === 'shred' ? 'Shred' : '');
  if (people.me(w).energy < people.quote(w, action).value) refuse(ENERGY_LINES.tired);
  const need = new Map();
  const checkItem = item => {
    const n = (need.get(item) || 0) + 1;
    need.set(item, n);
    const err = pack.canUse(w, id, item, n, checkOnly ? input.at : null);
    if (err) refuse(err);
  };
  if (p.method !== 'mix') checkItem('wood');
  for (const item of [...input.items, ...p.spices]) checkItem(item);
}
