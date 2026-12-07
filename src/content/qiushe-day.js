export const QIUSHE_PLAN = Object.freeze({
  helpers: ['aman'],
  workers: ['zhou', 'yun'],
  earlyMax: 2,
  earlySocial: 40,
  earlyOdds: 0.5,
  hostLead: 45,
  leadMax: 45,
  leadBase: 21,
  socialLead: 0.12,
  opinionLead: 0.08,
  leadJitter: 6,
  wetLead: 8,
  staySocial: 10,
  leaveOdds: 0.4,
  rolls: { early: 1, lead: 2, leave: 3 },
});

// 午前未去摆桌的村民还在准备节里的活。桂嫂站在同张院图上的自家院里。
export const QIUSHE_MORNING = Object.freeze({
  shi: { place: 'field', spot: 'shi.paddy' },
  gui: { place: 'yard', spot: 'gui.yard' },
  aman: { place: 'tea', spot: 'aman.tea' },
  qiao: { place: 'market', spot: 'qiao.market' },
  zhou: { place: 'river', spot: 'zhou.river' },
  yun: { place: 'hill', spot: 'yun.hill' },
});

export const QIUSHE_AFTER = Object.freeze({
  ...QIUSHE_MORNING,
  aman: { place: 'market', spot: 'aman.market' },
});

export const QIUSHE_DOING = Object.freeze({
  shi: {
    morning: '在水田垄头割稻，等你来搭把手',
    early: '在长桌边摆碗',
    setOff: '赶到樟树下张罗公锅',
    feast: '守着公锅给大家盛社饭',
    after: '回到垄头收拾镰刀',
  },
  gui: {
    morning: '在自家院里蒸社饭',
    early: '在长桌边摆碗筷',
    setOff: '捧着蒸好的社饭来赴席',
    feast: '招呼大家来尝社饭',
    after: '回自家灶间收拾蒸笼',
  },
  aman: {
    morning: '在茶摊清点碗盏',
    early: '在茶摊搬桌凳',
    setOff: '赶到长桌边招呼乡邻',
    feast: '挨着长桌给乡邻添茶',
    after: '回铺子清点货物',
  },
  qiao: {
    morning: '在铺子开门包糍团',
    early: '在长桌边摆糍团',
    setOff: '提着刚包好的糍团来赴席',
    feast: '在长桌边分糍团',
    after: '回铺子把剩下的糍团包好',
  },
  zhou: {
    morning: '在渡口收早网',
    early: '帮着把长凳抬到树下',
    setOff: '收好早网，赶来赴席',
    feast: '在桌边说早网上的鱼',
    after: '回渡口理网',
  },
  yun: {
    morning: '在后山采菌子',
    early: '在树下摆碟子',
    setOff: '拎着一篮菌子来赴席',
    feast: '在桌边说今早采到了什么菌子',
    after: '回后山收拾采菌子的篮子',
  },
});
