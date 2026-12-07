// 柜台买卖、布摊和茶摊上的几件事。买卖成了，人在柜台前掏钱、接过东西（小窗开着，世界里照样看得见）。
export function marketActions({ shell, run, here, world }) {
  const trade = (type, item) => {
    const out = run(type, { shop: shell.get().modal.shop || 'market', item, at: here() });
    if (out.ok) world.perform('trade');
    return out;
  };
  return {
    marketBuy({ item }) {
      trade('market.buy', item);
    },
    marketSell({ item }) {
      trade('market.sell', item);
    },
    // 布摊：买一件成衣、学一种发式（规则在 sim/plugins/wardrobe.js）
    clothTab({ tab }) {
      shell.set({ modal: { ...shell.get().modal, tab } });
    },
    clothBuy({ kind, id }) {
      if (run('wardrobe.buy', { kind, id, at: here() }).ok) world.perform('trade');
    },
    // 斗笠、草帽（规则在 sim/plugins/gear.js）
    hatBuy({ id }) {
      const out = run('hat.buy', { id, at: here() });
      if (!out.ok) return;
      world.perform('trade');
      shell.toast(out.facts.find(f => f.type === 'hat.bought').data.line);
    },
    // 货郎摊上添碗盘、托盘（规则在 sim/plugins/table.js）
    wareBuy({ kind }) {
      const out = run('ware.buy', { kind, at: here() });
      if (!out.ok) return;
      world.perform('trade');
      shell.toast(out.facts.find(f => f.type === 'ware.bought').data.line);
    },
    // 集日摊子上的小玩意：猜斤两、比大瓜（规则在 sim/plugins/fair-games.js）；结果那句留在小窗里
    fairPlay({ kind, choice, item }) {
      const type = kind === 'guess' ? 'fair.guess' : 'fair.weigh';
      const r = run(type, { choice, item, at: here() });
      if (!r.ok) return;
      world.perform('trade');
      const fact = r.facts.find(
        f => f.type === (kind === 'guess' ? 'fair.guessed' : 'fair.weighed'),
      );
      shell.set({ modal: { ...shell.get().modal, line: fact.data.line } });
    },
    // 货郎摊抽签、套圈：结果那句留在小窗里（play 记是哪一样的）
    fairLot() {
      const r = run('fair.lot', { at: here() });
      if (!r.ok) return;
      world.perform('trade');
      const line = r.facts.find(f => f.type === 'fair.drew').data.line;
      shell.set({ modal: { ...shell.get().modal, play: 'lot', line } });
    },
    fairToss({ power }) {
      const r = run('fair.toss', { power, at: here() });
      if (!r.ok) return;
      const f = r.facts.find(x => x.type === 'fair.tossed').data;
      if (f.done) world.perform('trade');
      shell.set({ modal: { ...shell.get().modal, play: 'toss', line: f.line } });
    },
    teaDo({ kind }) {
      const r = run('tea.do', { kind, at: here() });
      if (!r.ok) return;
      world.perform('sip');
      const { line, voice, forecast } = r.facts.find(f => f.type === 'tea.done').data;
      const { voice: _voice, forecast: _forecast, ...modal } = shell.get().modal;
      shell.set({
        modal: { ...modal, line, ...(voice ? { voice } : {}), ...(forecast ? { forecast } : {}) },
      });
    },
  };
}
