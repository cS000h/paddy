import { PASSER_STAGE } from '../content/feast-stage.js';

const phase = (name, cue = null) => ({ phase: name, elapsed: 0, cue });

/**
 * 画面进度。到站和是否接过饭来自外壳，纯规则的过客仍留在原处。
 * @param {{phase: string, elapsed: number, cue?: string, leaving?: boolean,
 * watching?: boolean} | null} state
 * @param {{done?: boolean, restored?: boolean, visited?: boolean,
 * atGoal?: boolean, delta?: number}} [input]
 */
export function passerStage(state, { done, restored, visited, atGoal, delta = 0 } = {}) {
  if (!state) {
    if (done) return phase('gone');
    return phase(restored || visited ? 'wait' : 'arrive');
  }

  const elapsed = state.elapsed + delta;
  const next = { ...state, elapsed, cue: null };
  if (state.phase === 'gone') return { ...state, cue: null };
  if ((state.phase === 'arrive' || state.phase === 'wait') && done) return phase('eat', 'thanks');
  if (state.phase === 'arrive' && atGoal && elapsed >= PASSER_STAGE.arrive)
    return phase('wait', 'arrive');
  if (state.phase === 'eat' && elapsed < PASSER_STAGE.thanks) return next;
  if (state.phase === 'eat' && !atGoal) return { ...next, elapsed: PASSER_STAGE.thanks };
  if (state.phase === 'eat' && elapsed >= PASSER_STAGE.thanks + PASSER_STAGE.eat)
    return phase('watch');
  if (state.phase !== 'watch') return next;
  if (state.leaving) return atGoal && elapsed >= PASSER_STAGE.gone ? phase('gone') : next;
  if (!atGoal) return { ...next, elapsed: 0 };
  if (!state.watching) return { ...next, watching: true, elapsed: 0, cue: 'watch' };
  if (elapsed >= PASSER_STAGE.watch) return { ...phase('watch'), leaving: true };
  return next;
}
