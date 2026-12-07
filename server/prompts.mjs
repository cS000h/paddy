import { PERSONA_VOICES, PROMPT_TEMPLATES } from '../src/content/voice/prompts.js';
import { NARRATE_BANNED, NARRATE_CLAUSE, NARRATE_LIMITS } from '../src/content/voice/rules.js';

const special = {
  rumorHeadline: '只写风闻头条，末尾不署名。',
  rumorEcho: '只写一条余音，留半句钩子。',
  newDishName:
    '只取一个新菜名，含至少一样输入食材或做法的字，避开已有菜名。不要只在普通菜名上加减一两个字。' +
    '做法字只能用这锅实际的做法。',
};

export function voiceMessages({ genre, speaker, facts, limit, allowed }) {
  const persona = Object.hasOwn(PERSONA_VOICES, speaker) ? PERSONA_VOICES[speaker] : null;
  const direction =
    special[genre] ?? PROMPT_TEMPLATES.userByGenre[genre] ?? '依照文体，只润色给出的事实。';
  return [
    {
      role: 'system',
      content: [
        PROMPT_TEMPLATES.system,
        `单句不超过${NARRATE_CLAUSE}字；不得出现：${NARRATE_BANNED.slice(0, 12).join('、')}等。`,
        '每条只输出 {"text":""}。正文不用引号。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: JSON.stringify({
        direction,
        genre,
        speaker,
        persona,
        limit: Math.min(limit, NARRATE_LIMITS[genre] ?? limit),
        allowed,
        facts,
      }),
    },
  ];
}

export function modelBody(item, model) {
  return {
    model,
    messages: voiceMessages(item),
    response_format: { type: 'json_object' },
    thinking: { type: 'disabled' },
    max_tokens: 512,
  };
}
