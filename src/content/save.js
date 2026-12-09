// 存档读取与版本拒绝提示。
export const SAVE_TEXT = Object.freeze({
  tooOld: version => `这份进度是很早以前的版本（第 ${version} 版），现在的游戏读不了了，请新开一局`,
});
