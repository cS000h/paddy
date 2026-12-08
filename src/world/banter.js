import { offlineVoiceLine } from '../shell/voice.js';

export {
  banterLine,
  greetLine,
  passerLine,
  keyHash,
  feastBanter,
  festiveBanter,
} from '../content/banter-items.js';

export function lineText(scene, item) {
  return scene?.deps?.voiceLine?.(item) ?? offlineVoiceLine(item);
}
