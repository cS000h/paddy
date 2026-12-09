// 看天、挑菜种、查看和照料面前那一格地。
export function fieldActions({ game, shell, run, here, world, report }) {
  let confirmTimer;
  return {
    weather() {
      shell.set({ modal: { kind: 'weather' } });
    },
    skyLook() {
      run('sky.look', { at: here() });
    },
    seeds() {
      shell.set({ seedBar: !shell.get().seedBar, modal: null, peek: null });
    },
    seedChoose({ seed }) {
      shell.set({ seed: seed || null, held: null, tool: 'seed', manualTool: true, seedBar: false });
    },
    field() {
      const scene = world.scene();
      const t = scene.target();
      if (!game.ask('farm.detail', t.x, t.y)) {
        // 从“菜单”里点进来的：菜单收起来，人才看得见提示里说的那格地
        if (shell.get().modal?.kind === 'menu') shell.set({ modal: null });
        return shell.toast('走到锄过的地边，面朝那格地再查看。');
      }
      scene.openFieldPeek(t);
    },
    fieldClose() {
      clearTimeout(confirmTimer);
      shell.set({ peek: null });
    },
    fieldCare({ kind }) {
      const { peek } = shell.get();
      if (!peek || !world.scene()?.matchesFieldPeek(peek)) return;
      if (kind === 'uproot' && !(peek.confirm > performance.now())) {
        clearTimeout(confirmTimer);
        const armed = { ...peek, confirm: performance.now() + 3000 };
        shell.set({ peek: armed });
        confirmTimer = setTimeout(() => {
          try {
            if (shell.get().peek === armed) shell.set({ peek: { ...peek, confirm: 0 } });
          } catch (error) {
            report(error, '看地卡铲苗确认');
          }
        }, 3000);
        return;
      }
      if (kind === 'uproot') {
        clearTimeout(confirmTimer);
        shell.set({ peek: { ...peek, confirm: 0 } });
      }
      const { x, y } = peek;
      const input = { x, y, at: here() };
      if (kind === 'can') return run('farm.water', input);
      if (kind === 'hand') return run('farm.harvest', input);
      return run('farm.care', { ...input, kind });
    },
  };
}
