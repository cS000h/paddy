import { BANQUET_AFTER as timing, BANQUET_LINES as words } from '../content/banquet.js';
import { feastUi } from '../content/feast-flow.js';
import { showEmote } from './emotes.js';

const hash = id => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0);

export function createFeastAfter(scene, laid) {
  let next = null;
  let beat = 0;
  let cue = null;
  return {
    frame(breath, phase) {
      if (!feastUi(phase, 'chatter')) {
        next = null;
        cue = null;
        return;
      }
      if (next === null) next = breath + timing.chatterMin;
      if (cue && (!laid.has(cue.id) || cue.until <= breath)) cue = null;
      if (breath < next) return;
      const guests = scene.villagers.filter(v => laid.has(v.id) && v.present);
      if (!guests.length) return;
      const offset = hash(guests.map(v => v.id).join('/'));
      const actor = guests[(offset + beat) % guests.length];
      const seed = hash(actor.id) + beat * 971;
      cue = { id: actor.id, until: breath + timing.poseMs, pose: beat % 2 ? 'bite' : 'raise' };
      next = breath + timing.chatterMin + (seed % timing.chatterSpread);
      beat++;
      showEmote(scene, actor, 'dots');
    },
    pose: id => (cue?.id === id ? cue.pose : 'rest'),
    open(view, reason, phase) {
      if (!feastUi(phase, 'afterDialog') || !view?.open || !view.result || reason !== words.done)
        return false;
      scene.deps.shell.set({ modal: { kind: 'feastAfter' } });
      return true;
    },
  };
}
