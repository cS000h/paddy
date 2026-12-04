import { esc } from './html.js';

export const festivalLabel = name =>
  `<span class="festival-label" title="今天${esc(name)}，吃它应景">应景</span>`;
