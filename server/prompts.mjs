import {
  BANNED_PATTERNS,
  BANNED_WORDS,
  PERSONA_VOICES,
  PROMPT_TEMPLATES,
  VOICE_LIMITS,
} from '../src/content/voice/index.js';

const forbidden = BANNED_PATTERNS.map(pattern => new RegExp(pattern, 'u'));
const punctuation = /[\s，、。！？；：,.!?;:…—·]/gu;
const clauseBreak = /[，、。！？；：,.!?;:…—]/u;
const unsupported =
  /[\r\n\p{N}\p{Script=Latin}\p{Extended_Pictographic}#*\uFE0F\p{Pi}\p{Pf}"'()[\]（）【】《》「」『』]/u;
const count = text => [...text.replace(punctuation, '')].length;

export function checkVoiceText(text, genre, limit = VOICE_LIMITS[genre]) {
  if (typeof text !== 'string' || !text.trim() || !count(text)) return 'empty';
  if (count(text) > limit) return 'too_long';
  if (unsupported.test(text) || forbidden.some(pattern => pattern.test(text))) return 'characters';
  if (BANNED_WORDS.some(word => text.includes(word))) return 'banned_word';
  if (text.split(clauseBreak).some(clause => count(clause) > VOICE_LIMITS.maxClauseLen)) {
    return 'clause_too_long';
  }
  return null;
}

const special = {
  rumorHeadline: '只写风闻头条，末尾不署名。',
  rumorEcho: '只写一条余音，留半句钩子。',
  newDishName: '只取一个新菜名，含至少一样输入食材或做法的字，避开已有菜名。',
};

export function voiceMessages({ genre, speaker, facts, limit, allowed }) {
  const persona = Object.hasOwn(PERSONA_VOICES, speaker) ? PERSONA_VOICES[speaker] : null;
  const direction =
    special[genre] ??
    PROMPT_TEMPLATES.userByGenre[genre]?.split('输出：')[0] ??
    '依照文体，只润色给出的事实。';
  return [
    {
      role: 'system',
      content: PROMPT_TEMPLATES.system + '\n每条只输出 {"text":""}。正文不用引号。',
    },
    {
      role: 'user',
      content: JSON.stringify({
        direction,
        genre,
        speaker,
        persona,
        limit,
        allowed,
        facts,
      }),
    },
  ];
}
