// 收拾屋子：置办一样摆设、换上收着的（规则在 sim/plugins/decor.js），往展陈位上摆件、收回（display.js）；换上那句旁白留在小窗里。
export function decorActions({ shell, run, here }) {
  const change = (type, slot, style) => {
    const r = run(type, { slot, style, at: here() });
    if (!r.ok) return;
    const fact = r.facts.find(f => f.type === 'decor.changed');
    shell.set({ modal: { ...shell.get().modal, line: fact.data.line } });
  };
  const show = (type, input) => {
    const r = run(type, { ...input, at: here() });
    if (!r.ok) return;
    const fact = r.facts.find(f => f.type === 'display.changed');
    shell.set({ modal: { ...shell.get().modal, line: fact.data.line } });
  };
  return {
    decorBuy({ slot, style }) {
      change('decor.buy', slot, style);
    },
    decorSet({ slot, style }) {
      change('decor.set', slot, style);
    },
    displayPut({ spot, item }) {
      show('display.put', { spot, item });
    },
    displayTake({ spot }) {
      show('display.take', { spot });
    },
  };
}
