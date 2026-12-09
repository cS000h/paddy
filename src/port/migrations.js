// 存档的逐级升级：MIGRATIONS[n] 把版本 n 的 state 变成版本 n+1 的。读档、版本号在 save.js。
// 升级里的数值一律写死，不引用 content 里“现在”的数：旧档升到某一版的结果不能跟着以后的调整变。
import { migratePaddy } from './migrations-paddy.js';
import { RECENT } from './migrations-recent.js';

export const MIGRATIONS = {
  ...RECENT,
  53: migratePaddy,
};
