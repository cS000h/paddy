// 点击前再向规则询问一次。命令仍走各玩法自己的入口，费用、物品和关系只结算一次。
export function encounterActions({ game, shell, run, here, world, voice, report }) {
  const current = () => {
    const m = shell.get().modal;
    return m && ['talk', 'visitor'].includes(m.kind) ? m : null;
  };
  const edit = (m, change) =>
    shell.set({ modal: { ...m, opening: m.opening ?? m.line, chat: null, ...change } });
  return {
    encounterMenu({ group = '', picker }) {
      const m = current();
      if (m) edit(m, { open: true, group, field: picker === 'field', pending: null });
    },
    encounterPick({ key, confirm }) {
      const m = current();
      if (!m) return;
      const at = here();
      const row = game
        .ask('interaction.options', m.who || m.id, at, m.walking)
        .find(o => o.key === key);
      if (!row || row.reason)
        return edit(m, { line: row?.reason || '这件事眼下做不了了。', pending: null, group: '' });
      if (row.confirm && confirm !== 'yes') return edit(m, { pending: key });
      if (row.confirm && m.pending !== key) return;
      if (!row.command)
        return edit(m, { line: row.line, field: row.plot || false, group: '', pending: null });
      const out = run(row.command, { ...row.input, at });
      if (!out.ok) return edit(m, { line: out.reason, pending: null, group: '' });
      const guide = out.facts.find(f => f.type === 'fish.guided')?.data;
      if (guide && game.ask('fishing', here()).spot) {
        shell.set({
          modal: { kind: 'fishing', phase: 'ready', x: guide.x, y: guide.y, line: guide.line },
        });
        return;
      }
      const result = out.facts.find(f => f.type === row.result)?.data;
      const line = result?.line || row.line;
      // 「聊近况」一天只能成功一次，打招呼已经结算过的好感不影响附句。
      const item =
        result?.topic === 'news' ? game.ask('chat.voice', result.to, m.opening ?? m.line) : null;
      if (row.command === 'visit.meet') {
        shell.set({ modal: null });
        world.perform('sip', { then: () => shell.toast(line) });
        return;
      }
      edit(m, {
        line: line || m.line,
        chat: item ? voice.line(item) : null,
        favorite: result?.favorite === true ? result.dish : result?.favorite || result?.learned,
        pending: null,
        group: '',
        open: true,
      });
      if (item) {
        const shown = shell.get().modal;
        voice
          .now([item], {
            onUpdate() {
              if (shell.get().modal === shown) edit(shown, { chat: voice.line(item) });
            },
          })
          .catch(error => report(error, 'chat.voice'));
      }
    },
  };
}
