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

export const SEED_TEXT = {
  auto: '自动',
  home: '家',
  empty: '手边没有菜种。',
  sources: '想种别的：村口杂货铺、集上的摊子；县城的菜种托阿满捎。',
  noSeeds: '没有当季能种的菜种，可以去村口杂货铺看看',
  noSeedsInSeason: (season, crops) => `没有当季能种的菜种：${season}天能种${crops}，村口杂货铺有卖`,
  seasons: (when, days) => `能种：${when} · ${days} 日长成`,
  enoughTime: days => `这季还剩 ${days} 天，来得及`,
  shortTime: days => `这季只剩 ${days} 天，来不及长成`,
  outOfSeason: '这个时节不能种',
  inSeason: days => `当季 · ${days} 日长成`,
  late: '季末了，这茬来不及长成',
  stopsIn: season => `来不及长成，入${season}就停`,
};
