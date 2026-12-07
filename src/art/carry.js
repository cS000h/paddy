import { Grid } from './pixel.js';
import { P } from './palette.js';
import { FRAME_W, FRAME_H, lookColors, personFrame } from './people.js';

export const CARRY_POSES = Object.freeze(['stand', 'walkA', 'walkB']);
const dropOf = pose => Number(pose !== 'stand');
const centerOf = dir => (dir === 'left' ? 4 : dir === 'right' ? 12 : 8);

export function carryWareOffset(dir, pose, width) {
  return { x: centerOf(dir) - Math.floor(width / 2), y: 19 + dropOf(pose) };
}

/** 身体和手分层，器皿可以夹在两层之间。 */
export function carryFrame(look, dir, pose = 'stand') {
  const drop = dropOf(pose);
  const view = dir === 'left' ? 'right' : dir;
  const mirror = grid =>
    dir === 'left' ? new Grid(FRAME_W, FRAME_H).blit(grid, 0, 0, { flipX: true }) : grid;
  const base = personFrame(look, view, pose, false);
  const body = new Grid(FRAME_W, FRAME_H).blit(base, 0, drop);
  const hands = new Grid(FRAME_W, FRAME_H);
  const { cloth, shade } = lookColors(look);
  const y = 17 + drop;
  const hand = (grid, x, yy) => grid.hline(x, x + 1, yy, P.k0).set(x + 1, yy + 1, P.k1);

  if (view === 'right') {
    body.line(9, y, 12, y + 3, P.ink1).line(9, y + 1, 13, y + 4, shade);
    body.line(9, y + 2, 13, y + 5, cloth).hline(10, 14, y + 6, shade);
    hand(body, 13, y + 4);
    hand(hands, 13, y + 4);
  } else {
    const back = view === 'up';
    body.vline(2, y + 1, y + 5, P.ink1).vline(3, y, y + 4, cloth);
    body.vline(13, y + 1, y + 5, P.ink1).vline(12, y, y + 4, shade);
    body.hline(3, 5, y + 5, shade).hline(10, 12, y + 5, shade);
    hand(body, back ? 2 : 4, y + 4);
    hand(body, back ? 12 : 10, y + 4);
    if (!back) {
      hand(hands, 4, y + 4);
      hand(hands, 10, y + 4);
    }
  }
  return { body: mirror(body), hands: mirror(hands) };
}
