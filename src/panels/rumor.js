import { CHRONICLE_TEXT } from '../content/chronicle.js';
import { fill } from '../content/text.js';
import { RUMOR_NOTE_TITLE } from '../content/voice/rules.js';
import { offlineVoiceLine } from '../shell/voice.js';
import { esc } from './html.js';

function voiceBadge() {
  return `<span class="voice-label" title="由 AI 生成">${esc(CHRONICLE_TEXT.ai)}</span>`;
}

export function voiceHtml(line) {
  const message = esc(line.text);
  return line.ai ? `<span class="voice-text">${message}</span> ${voiceBadge()}` : message;
}

export function rumorBlock(game, voiceLine = offlineVoiceLine, modal) {
  if (!game || modal.day !== game.ask('clock').day) return '';
  const { headline, echo } = game.ask('narrate.morning');
  if (!headline) return '';
  const lead = voiceLine(headline);
  if (!lead.text) return '';
  const tail = echo && voiceLine(echo);
  const name = lead.speaker && fill(CHRONICLE_TEXT.byline, { speaker: lead.speaker });
  return `<article class="morning-rumor">
    <div class="rumor-heading">
      <h3>${esc(RUMOR_NOTE_TITLE)}</h3>
      ${lead.ai || tail?.ai ? voiceBadge() : ''}
    </div>
    <p class="rumor-headline">${esc(lead.text)}</p>
    ${name ? `<p class="rumor-byline">${esc(name)}</p>` : ''}
    ${tail?.text ? `<p class="rumor-echo">${esc(tail.text)}</p>` : ''}
  </article>`;
}
