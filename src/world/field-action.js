import { CROPS } from '../content/items.js';
import { selectSeed, noSeed } from '../shell/seeds.js';
import { costText } from '../shell/words.js';
import { toolVerb } from './logic.js';

export function fieldAction(scene, t, state, tool, care, verb) {
  const { game } = scene.deps;
  const at = scene.at();
  const rows = tool === 'seed' ? game.ask('farm.seeds', at) : [];
  const selected = selectSeed(rows, state);
  const reason =
    tool === 'seed' && !selected
      ? noSeed(rows, game.ask('clock'))
      : game.ask('farm.why', tool, t.x, t.y, at, selected?.seed);
  const cost = costText(game.ask('action.cost', tool));
  const text =
    (reason || `${toolVerb(tool)} · ${selected ? CROPS[selected.crop].name + ' · ' : ''}${cost}`) +
    (care ? ` · ${care}` : '');
  return { tool, seed: selected?.seed, text, verb, ok: !reason, care: !!care };
}
