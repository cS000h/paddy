import { groundAt, waterSource } from '../content/maps/index.js';
import { PADDY } from '../content/paddy.js';

const WORDS = { reap: '割稻', thresh: '掼稻', pound: '舂米' };

export function isPaddyTile(map, x, y) {
  return map.id === PADDY.map && groundAt(map, x, y).id === 'paddy';
}

export function paddyTarget(scene, x, y) {
  if (!isPaddyTile(scene.map, x, y)) return null;
  const { game, shell } = scene.deps;
  const { tool, manualTool } = shell.get();
  const fill =
    manualTool && tool === 'can' && waterSource(scene.map, x, y, game.ask('paddy').level);
  return { kind: fill ? 'water' : 'paddy', x, y, rank: 3 };
}

function details(scene, action, target) {
  const { game, shell } = scene.deps;
  const field = game.ask('paddy', scene.at(), target);
  if (action === 'reap') return { field, reason: field.reapWhy };
  if (action === 'thresh') return { field, reason: field.threshWhy };
  const heldKey = shell.get().held;
  const held = heldKey && game.ask('pack', scene.at()).slots.find(s => s.key === heldKey)?.id;
  const option =
    field.pound.find(o => o.item === held) || field.pound.find(o => o.item === field.poundItem);
  return {
    field,
    item: option?.item,
    reason: option?.reason ?? (option ? null : field.pound[0].reason),
  };
}

export function paddyHint(scene, action, target) {
  const { field, reason } = details(scene, action, target);
  return {
    text: (action === 'reap' ? `石伯的水田 · ${field.label} · ` : '') + (reason || WORDS[action]),
    verb: WORDS[action],
    ok: !reason,
  };
}

export function workPaddy(scene, action, target) {
  const { item, reason } = details(scene, action, target);
  if (reason) return scene.refuse(reason);
  const command = 'paddy.' + action;
  const out = scene.send(command, target, item ? { item } : {});
  if (!out.ok) return out;
  const result = out.facts.find(f => f.type.startsWith('paddy.'));
  if (result?.data.line) scene.deps.shell.toast(result.data.line);
  scene.deps.platform.audio.play('talk');
  return out;
}
