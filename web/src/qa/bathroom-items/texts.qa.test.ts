import { describe, expect, it } from 'vitest';

import { TEXTS } from '../../texts';

describe('household language labels', () => {
  it('provides a toothbrush name and both household actions in every supported language', () => {
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      expect.soft(TEXTS[language].inventory, language).toHaveProperty('dry', expect.stringMatching(/\S/));
      expect.soft(TEXTS[language].inventory, language).toHaveProperty('brush', expect.stringMatching(/\S/));
      expect.soft(TEXTS[language].inventory.items, language).toHaveProperty('toothbrush', expect.stringMatching(/\S/));
    }
  });

  it('does not fall back to English for non-English household labels', () => {
    for (const [language, script] of [['ka', /[\u10a0-\u10ff]/], ['ru', /[А-Яа-я]/], ['uk', /[А-Яа-яІіЇїЄєҐґ]/]] as const) {
      for (const key of ['dry', 'brush'] as const) expect.soft(TEXTS[language].inventory).toHaveProperty(key, expect.stringMatching(script));
      expect.soft(TEXTS[language].inventory.items).toHaveProperty('toothbrush', expect.stringMatching(script));
    }
  });
});
