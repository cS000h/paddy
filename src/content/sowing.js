export const SOWING = {
  empty: '种子用完了，去村口杂货铺买一些',
  county: '种子用完了，可以托阿满从县城捎来',
  cupboard: '菜种在家里的橱柜里，先回去拿上',
  bare: '这一格还没种东西',
  ripe: '已经能收了，收下来吧',
  recovered: '种子捡回来一份',
  lost: '苗长起来了，种子没捡回来',
  rest: season => `入${season}停着`,
  resume: (season, nextYear) =>
    nextYear ? (season === '春' ? '明年开春再长' : `明年${season}天再长`) : `入${season}接着长`,
  late: (stop, resume) => `季末了，这茬来不及长成，${stop}，${resume}`,
  wait: (name, seasons, days, next) => `${name}${seasons}才能种，还有${days}天入${next}`,
  arrivesLate: (name, season, next, nextYear) =>
    `这趟捎回来已经入${season}了，${name}得等${nextYear ? '明年' : ''}${next}天`,
  shortTrip: name => `这趟捎回来就到季末了，${name}来不及长成`,
};
