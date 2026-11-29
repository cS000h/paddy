// 屋里的展陈位（重构第 7 步）：窗台、书架顶上、书案一角，各摆一件攒下的稀罕物。只是摆着好看，不加数。
// 进院的乡邻再搭话时，会点名夸摆着的东西；屋里换了好摆设的，G-34 回稿里每处那一句串门夸奖也在这时说。
// 规则在 sim/plugins/display.js，画在 world/decor.js（用物品图标）。
//   SPOTS   哪几处能摆：name 叫什么；on 摆在屋里哪件物件上，off [横, 竖] 像素，从那件物件的锚点（脚下正中）
//           挪到摆件的脚下正中；图标裁掉四周空白，压在那件物件上面一层
//   ON_SHOW 能摆的东西：by 哪位乡邻见了会夸，look 他说的那句（Claude 定的，回稿里没写）
//   DECOR_PRAISE 六处摆设换了不是原样，对口那位说的一句（G-34 回稿）

// prettier-ignore
export const SPOTS = Object.freeze({
  sill: { name: '窗台', on: 'sill', off: [-4, -4] },
  shelf: { name: '书架顶上', on: 'bookshelf', off: [0, -23] },
  desk: { name: '书案一角', on: 'desk', off: [14, -8] },
});
export const SPOT_IDS = Object.freeze(Object.keys(SPOTS));

// prettier-ignore
export const ON_SHOW = Object.freeze({
  shard: { by: 'qiao', look: '“屋里摆的那块青瓷片，天青色真透亮，我都想描下来！”' },
  oldCoin: { by: 'zhou', look: '“那枚老铜钱我认得，早年渡口收船钱用的就是这种。”' },
  camphorWood: { by: 'shi', look: '“屋里搁块樟木好，不招虫，进门就闻着清爽。”' },
  pinecone: { by: 'yun', look: '“松果摆着好看，后山松林里就数这样饱满的难找。”' },
  cicadaShell: { by: 'aman', look: '“你还留着知了壳？我小时候攒一串，让我娘卖给药铺了。”' },
  jadeBell: { by: 'yun', look: '“这小青玉铃润得像山泉水，摆在屋里看着心里静。”' },
  woodBoat: { by: 'zhou', look: '“哟，雕得真像老头子那条渡船，连船篷的弯儿都对得上！”' },
  celadonVase: { by: 'qiao', look: '“粉青釉色真清亮，回头我照着这瓶子画张小画！”' },
  clayCarp: { by: 'gui', look: '“红白泥鲤鱼胖嘟嘟的，摆在窗台看着就招喜气！”' },
});
export const SHOW_IDS = Object.freeze(Object.keys(ON_SHOW));

// prettier-ignore
export const DECOR_PRAISE = Object.freeze({
  bed: { by: 'gui', look: '“换了这床被褥，屋里看着才像个过日子的样儿，夜里睡得也踏实。”' },
  table: { by: 'aman', look: '“哟，这张桌子气派！回头打壶酒来，咱俩就在这儿整两口。”' },
  scroll: { by: 'qiao', look: '“挂正了挂正了！屋里墙上一有画，整间屋的气色都不一样了。”' },
  sill: { by: 'yun', look: '“窗台搁上这个，风吹进来都带着点清气，看着心里静。”' },
  rug: { by: 'zhou', look: '“踩上去软绵绵的，老头子这双草鞋可不敢往上面踩，得脱在门坎外头。”' },
  corner: { by: 'shi', look: '“屋角收拾利索了，不堆杂物，扫地也省得绕弯。”' },
});

export const DISPLAY_TEXT = Object.freeze({
  where: '回小屋里再摆',
  cant: '这样东西不好往外摆',
  none: '这里空着',
  same: '摆的就是这样',
  put: '把{item}摆上{spot}，屋里多了点自己的样子。',
  take: '把{item}从{spot}上收回橱柜。',
});
