import { BANQUET_AFTER as timing } from '../content/banquet.js';

export function feastAfterFlow({ game, shell, world }, intents) {
  let visit = null;

  return {
    actions: {
      feastLinger() {
        if (shell.get().modal?.kind !== 'feastAfter') return;
        shell.set({ modal: null });
        if (visit || game.ask('clock').minute >= timing.leaveAt) return;
        const feast = world.scene()?.feast;
        if (!feast?.linger) return;
        const pending = { feast, here: false, next: 0 };
        visit = pending;
        pending.active = feast.linger(() => (pending.here = true));
        if (!pending.active) visit = null;
      },
    },
    frame(now) {
      if (!visit) return false;
      const { x, y } = intents.move();
      if (visit.feast !== world.scene()?.feast || !visit.feast.open()) {
        visit = null;
        return false;
      }
      if (x || y) {
        visit.feast.rise();
        visit = null;
        return true;
      }
      if (!visit.active() || game.ask('clock').minute >= timing.leaveAt) {
        visit = null;
        return true;
      }
      if (visit.here && now >= visit.next) {
        visit.next = now + timing.stepMs;
        const out = game.dispatch('clock.advance', { minutes: timing.stepMinutes });
        if (!out.ok) visit = null;
      }
      return true;
    },
  };
}
