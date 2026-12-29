// 村民拿主意的缘由，翻译成玩家看得懂的人话（规则在 sim/reason-text.js）。
// 每项分两头：high 是这项的分高（或这么做的人身上这样更重），low 是分低。
// 只写缘由本身，怎么串起来由 sim/reason-text.js 管。

export const TRAIT_REASONS = Object.freeze({
  greed: { high: '图个进项', low: '不贪这点' },
  honor: { high: '守着规矩', low: '不守那些规矩' },
  social: { high: '爱跟人走动', low: '不爱跟人来往' },
  bold: { high: '胆子大，敢出头', low: '胆子小，不想出头' },
  vengeful: { high: '记着旧怨', low: '不记仇' },
  energy: { high: '闲不住，爱折腾', low: '不爱折腾' },
  trust: { high: '愿意信人', low: '不轻信人' },
  ambition: { high: '要强，图得多', low: '知足，图得少' },
});

export const SITUATION_REASONS = Object.freeze({
  opinion: { high: '跟对方处得来', low: '跟对方处不来' },
  stress: { high: '心里正烦', low: '心里清静' },
  coins: { high: '家里拿得出', low: '家里没余钱' },
  short: { high: '手头紧', low: '手头还宽裕' },
  needy: { high: '那户正缺钱', low: '那户并不缺钱' },
  secrets: { high: '知道些别人不知道的事', low: '没什么秘密可说' },
  temper: { high: '这事正合性子', low: '这事不合性子' },
  free: { high: '当时得空', low: '当时腾不出手' },
  effort: { high: '不太费力气', low: '太费力气' },
  present: { high: '当时在场', low: '当时没人在场' },
});

export const STRAIN_REASONS = Object.freeze({ high: '顺着性子', low: '违着性子' });

export const ROLL_REASONS = Object.freeze({ high: '赶巧了', low: '不太凑巧' });
