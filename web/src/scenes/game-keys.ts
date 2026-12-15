const SLOT_KEYS = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6', 'slot7', 'slot8', 'slot9', 'slot10'] as const;

export type GameKey = 'left' | 'right' | 'up' | 'use' | (typeof SLOT_KEYS)[number];

const GAME_KEYS: ReadonlyMap<string, GameKey> = new Map([
  ['ArrowLeft', 'left'],
  ['ArrowRight', 'right'],
  ['ArrowUp', 'up'],
  ['Space', 'use'],
]);

const TEXT_FIELDS: readonly unknown[] = ['INPUT', 'TEXTAREA'];

export function gameKey({ code }: KeyboardEvent): GameKey | undefined {
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(code)?.[1];
  return digit === undefined ? GAME_KEYS.get(code) : SLOT_KEYS[digit === '0' ? 9 : Number(digit) - 1];
}

// false for typing and for a shortcut of the browser
export function isGameKeyPress({ altKey, ctrlKey, metaKey, target }: KeyboardEvent): boolean {
  const isTyping = target !== null && (('tagName' in target && TEXT_FIELDS.includes(target.tagName)) ||
    ('isContentEditable' in target && target.isContentEditable === true));
  return !altKey && !ctrlKey && !metaKey && !isTyping;
}
