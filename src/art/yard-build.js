// 院里添置（G-38）新添的几样：竹木晾晒架、木板堆肥箱、屋门前石阶，和还没添时那块打了桩的空地。
// 颜色往原木、竹、稻草、粗陶上靠，少用朱红。每个函数返回 {grid, ax, ay}，跟 wild.js 一样。
import { Grid } from './pixel.js';
import { P, SHADOW } from './palette.js';

const made = (grid, ax, ay) => ({ grid, ax, ay });

export const yardBuildProps = {
  // 晾晒架：两根竹竿支起素木横梁，横梁上搭着一条素白棉被，底下搁一只扁圆竹晒匾
  dryingRack: () => {
    const g = new Grid(28, 28);
    g.ellipse(14, 25, 12, 2, SHADOW);
    for (const x of [3, 24])
      g.vline(x, 5, 24, P.b2)
        .vline(x + 1, 5, 24, P.b3)
        .set(x, 4, P.b1);
    g.hline(2, 26, 5, P.t1).hline(2, 26, 6, P.t3);
    g.rect(7, 7, 14, 9, P.l1).vline(7, 7, 15, P.l2).vline(20, 7, 15, P.l3);
    for (const y of [9, 12]) g.hline(8, 19, y, P.l2);
    g.hline(7, 20, 16, P.l3);
    g.ellipse(14, 22, 9, 2.5, P.h3).ellipse(14, 22, 8, 1.8, P.h1);
    for (const [x, y] of [
      [10, 22],
      [13, 21],
      [16, 22],
      [18, 23],
    ])
      g.set(x, y, P.g5);
    return made(g, 14, 27);
  },

  // 堆肥箱：几块旧杉木板拼成的矮方槽，半掩着湿土与干草
  compostBox: () => {
    const g = new Grid(24, 18);
    g.ellipse(12, 16, 11, 1.5, SHADOW);
    g.rect(2, 6, 20, 10, P.t2).hline(2, 21, 15, P.t4).vline(2, 6, 15, P.t1).vline(21, 6, 15, P.t4);
    for (const y of [9, 12]) g.hline(3, 20, y, P.t3);
    g.ellipse(12, 6, 9, 2, P.wet2).ellipse(11, 5, 6, 1.4, P.wet1);
    g.line(5, 5, 9, 3, P.h2).line(14, 4, 18, 5, P.h1).set(12, 3, P.h0).set(7, 6, P.g6);
    return made(g, 12, 17);
  },

  // 屋门前石阶：一块磨平的青灰条石，贴着地面
  stoop: () => {
    const g = new Grid(16, 8);
    g.rect(1, 2, 14, 5, P.s3).hline(1, 14, 2, P.s1).hline(1, 14, 6, P.s5);
    g.set(4, 4, P.s4).set(10, 3, P.s2).set(12, 5, P.s4);
    return made(g, 8, 7);
  },
};

// 还没添置：地上打了几根桩、扯着一道草绳，标出这里留着放什么
function site(w = 20) {
  const g = new Grid(w, 12);
  const c = Math.floor(w / 2);
  g.ellipse(c, 9, c - 2, 2, P.e2).ellipse(c, 9, c - 4, 1.2, P.e1);
  const posts = [2, w - 3];
  for (const x of posts) g.vline(x, 3, 9, P.t3).set(x, 2, P.t1);
  g.line(posts[0], 4, posts[1], 4, P.h2);
  g.set(c - 2, 9, P.h1).set(c + 1, 8, P.h2);
  return made(g, c, 11);
}

/** 院里要先添置的物件没添时的样子（世界按 'yard.built' 来挑）。 */
export const yardBuildLooks = {
  workbench: { site: () => site(18) },
  pickleJar: { site: () => site(18) },
  dryingRack: { site: () => site(22) },
  compostBox: { site: () => site(20) },
};
export const benchSite = () => site(30);
