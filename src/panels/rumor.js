import { CHRONICLE_TEXT } from '../content/chronicle.js';
import { fill } from '../content/text.js';
import { RUMOR_NOTE_TITLE } from '../content/voice/rules.js';
import { offlineVoiceLine } from '../shell/voice.js';
import { esc } from './html.js';

export function voiceHtml(line) {
  const label = line.ai ? ` <small class="voice-label">${esc(CHRONICLE_TEXT.ai)}</small>` : '';
  return esc(line.text) + label;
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
    <h3>${esc(RUMOR_NOTE_TITLE)}</h3>
    <p class="rumor-headline">${voiceHtml(lead)}</p>
    ${name ? `<p class="rumor-byline">${esc(name)}</p>` : ''}
    ${tail?.text ? `<p class="rumor-echo">${voiceHtml(tail)}</p>` : ''}
  </article>`;
}
