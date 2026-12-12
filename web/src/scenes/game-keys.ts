export type GameKey = 'left' | 'right' | 'up' | 'use';

const GAME_KEYS: ReadonlyMap<string, GameKey> = new Map([
  ['ArrowLeft', 'left'],
  ['ArrowRight', 'right'],
  ['ArrowUp', 'up'],
  ['Space', 'use'],
]);

const TEXT_FIELDS: readonly unknown[] = ['INPUT', 'TEXTAREA'];

export function gameKey({ code }: KeyboardEvent): GameKey | undefined {
  return GAME_KEYS.get(code);
}

// false for typing and for a shortcut of the browser
export function isGameKeyPress({ altKey, ctrlKey, metaKey, target }: KeyboardEvent): boolean {
  const isTyping = target !== null && 'tagName' in target && TEXT_FIELDS.includes(target.tagName);
  return !altKey && !ctrlKey && !metaKey && !isTyping;
}
