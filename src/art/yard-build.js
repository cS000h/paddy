// 院里添置（G-38）新添的几样：竹木晾晒架、木板堆肥箱、屋门前石阶，和还没添时那块打了桩的空地。
// 图是 A-40 回稿（字符画在 yard-sketches.js），用屋外那张字符表、描中墨，接地影让给描边。
import { P } from './palette.js';
import { LEGEND } from './yard-fix.js';
import { sketchSprite } from './room-kit.js';
import { YARD_SKETCHES as Y } from './yard-sketches.js';

/** 一张屋外的字符画 → {grid, ax, ay, lined}，锚点在最低一行实心像素下面。 */
export const yardSprite = rows => sketchSprite(rows, { legend: LEGEND, line: P.ink1 });

export const yardBuildProps = {
  // 晾晒架：两根竹竿支起素木横梁，搭一条素白棉被，底下搁一只扁圆竹晒匾
  dryingRack: () => yardSprite(Y.dryingRack),
  // 堆肥箱：几块旧杉木板拼成的矮方槽，半掩着湿土与干草
  compostBox: () => yardSprite(Y.compostBox),
  // 屋门前石阶：一块磨平的青灰条石，贴着地面
  stoop: () => yardSprite(Y.stoop),
};

// 还没添置：地上打了几根桩、扯着一道草绳，标出这里留着放什么（宽 18、20、22、30 四种）
const site = w => () => yardSprite(Y['site_' + w]);

/** 院里要先添置的物件没添时的样子（世界按 'yard.built' 来挑）。 */
export const yardBuildLooks = {
  workbench: { site: site(18) },
  pickleJar: { site: site(18) },
  dryingRack: { site: site(22) },
  compostBox: { site: site(20) },
};
export const benchSite = site(30);
