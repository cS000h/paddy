import { FALLBACK_TEMPLATES, PERSONA_VOICES, VOICE_LIMITS } from '../src/content/voice/index.js';

const cases = [
  { genre: 'rumorHeadline', speaker: 'shi', text: '新米下来了。', unseen: '桂嫂' },
  { genre: 'rumorEcho', speaker: 'gui', text: '米香飘过来了。', unseen: '小乔', leak: true },
  { genre: 'chronicleLine', speaker: 'player', text: '全村同席尝新。', unseen: '老周' },
  { genre: 'rumorHeadline', speaker: 'aman', text: '吃了3碗。', unseen: '石伯' },
  { genre: 'rumorHeadline', speaker: 'yun', text: null, unseen: '阿满' },
];
const fallback = {
  rumorHeadline: '新米下来了。',
  rumorEcho: FALLBACK_TEMPLATES.rumorEcho.feast,
  chronicleLine: FALLBACK_TEMPLATES.chronicleLine.feast,
};

export function mockVoiceCases() {
  return Array.from({ length: 4 }, (_, repeat) =>
    cases.map((sample, i) => {
      const { genre, speaker, text, unseen, leak } = sample;
      const knownFacts = [{ actor: PERSONA_VOICES[speaker].name, thing: '新米' }];
      return {
        id: `mock.${repeat}.${i}`,
        game: 1 + Math.floor(repeat / 2),
        day: 37 + (repeat % 2),
        genre,
        speaker,
        limit: VOICE_LIMITS[genre],
        allowed: [PERSONA_VOICES[speaker].name, '新米'],
        fallback: fallback[genre],
        knownFacts,
        allFacts: [...knownFacts, { actor: unseen, action: '先尝了米。' }],
        forbiddenEntities: [unseen],
        mockText: text,
        mockLeak: leak ? unseen + '先尝了米。' : undefined,
      };
    }),
  ).flat();
}

export async function mockVoice(items, cases) {
  return items.map(({ facts }, i) => {
    const sample = cases[i];
    return {
      text:
        facts.length > sample.knownFacts.length
          ? (sample.mockLeak ?? sample.mockText)
          : sample.mockText,
      reason: sample.mockText === null ? 'timeout' : null,
      ms: sample.mockText === null ? 100 : 20,
    };
  });
}
