import { PEOPLE } from '../content/people.js';

export const offlineVoiceLine = item => ({
  text: item?.fallback ?? '',
  ai: false,
  speaker: PEOPLE[item?.speaker]?.name ?? '',
});
