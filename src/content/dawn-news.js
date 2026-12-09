// 清早「院里院外」便条里关于菜地干湿、积水与换季停长的话。
export const DAWN_FIELD = Object.freeze({
  rainToday: '下着雨，地都润了，今天不用浇。',
  rainNight: '昨夜下过雨，地都润了，今天不用浇。',
  thirsty: n => `有${n}畦地该浇了，留心别干着。`,
  soggy: n => `菜地积了水，${n}畦泡着没长，开条排水沟就不怕淹。`,
  paused: (season, n, resumes) => `入${season}了，${n}畦菜过了时令停着不长，${resumes}。`,
});
