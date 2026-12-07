import { ON_MAP } from '../../content/people.js';
import { QIUSHE_AFTER, QIUSHE_MORNING } from '../../content/qiushe-day.js';
import { createQiushePlan } from '../qiushe-plan.js';
import { feastOn } from './almanac.js';

export const qiusheDay = {
  id: 'sim.qiushe-day',
  requires: ['compute', 'people', 'opinion', 'weather'],
  writes: [],
  install({ services }) {
    const { compute, people, opinion, weather } = services;
    const plan = createQiushePlan({ people, opinion, weather });

    compute.tap('resident.lead', (r, { w, id }) => {
      if (feastOn(w.clock.day) === 'qiushe') r.value = plan(w, id).lead;
    });

    compute.tap(
      'resident.positions',
      (r, { w, slot }) => {
        if (slot === null || feastOn(w.clock.day) !== 'qiushe') return;
        // 债务、围观等临时去处不能把村民从节里的营生或六席长桌上叫走。
        r.fixed = Object.fromEntries(
          ON_MAP.map(id => {
            const { early, leave, doing } = plan(w, id);
            const where =
              slot === 3 && leave
                ? QIUSHE_AFTER[id]
                : slot < 2 && !(slot === 1 && early)
                  ? QIUSHE_MORNING[id]
                  : { place: 'tea', spot: id + '.tea' };
            return [id, { ...where, doing }];
          }),
        );
      },
      { priority: 45 },
    );
  },
};
