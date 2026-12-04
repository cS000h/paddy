import { sketch } from './items-kit.js';

// 先给新东西留一眼就认得出的图；稻田四季的画由下一步一起画。
const grains = (a, b) =>
  sketch([
    '',
    '',
    '',
    '',
    `.....${a}${a}...${a}${a}....`,
    `....${a}${b}${a}..${a}${b}${a}....`,
    `..${a}${a}.${a}${a}..${a}${a}.....`,
    `..${a}${b}${a}....${a}${a}..`,
    `...${a}${a}..${a}${a}.${a}${b}${a}..`,
    `.....${a}${a}${b}${a}..${a}${a}...`,
    `....${a}${b}${a}${a}${a}......`,
    `.....${a}${a}.........`,
  ]);

export const riceItems = {
  newRice: () => grains('w', 'W'),
  stickyRice: () => grains('l', 'W'),
  grain: () => grains('y', 'Y'),
  stickyGrain: () => grains('H', 'y'),
  bran: () => grains('h', 'y'),
  riceFlour: () => grains('C', 'W'),
  riceSeed: () => grains('H', 'Y'),
  riceSeedling: () =>
    sketch([
      '',
      '',
      '...G.......G....',
      '...GG.....GG....',
      '.....G...G......',
      '......G.G.......',
      '.......g........',
      '....GG.g.G......',
      '.....GggGG......',
      '.......g........',
      '......ggg.......',
      '.....h.h.h......',
    ]),
};
