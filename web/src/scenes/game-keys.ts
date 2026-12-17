export type GameKey = 'left' | 'right' | 'up' | 'use';

const GAME_KEYS: ReadonlyMap<string, GameKey> = new Map([
  ['ArrowLeft', 'left'],
  ['ArrowRight', 'right'],
  ['ArrowUp', 'up'],
  ['Space', 'use'],
]);

const CONTROL_KEYS: ReadonlySet<string> = new Set(['ControlLeft', 'ControlRight']);
const TEXT_FIELDS: readonly unknown[] = ['INPUT', 'TEXTAREA'];

export function gameKey({ code }: KeyboardEvent): GameKey | undefined {
  return GAME_KEYS.get(code);
}

export function isControlKey({ code, key }: KeyboardEvent): boolean {
  return CONTROL_KEYS.has(code) || key === 'Control';
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (target === null) {
    return false;
  }
  if ('tagName' in target && TEXT_FIELDS.includes(target.tagName)) {
    return true;
  }
  return 'isContentEditable' in target && target.isContentEditable === true;
}

// false for typing and for browser shortcuts except Ctrl with horizontal arrows
export function isGameKeyPress(event: KeyboardEvent): boolean {
  const { altKey, ctrlKey, metaKey, target } = event;
  if (altKey || metaKey || isTypingTarget(target)) {
    return false;
  }
  if (!ctrlKey) {
    return true;
  }
  const key = gameKey(event);
  return key === 'left' || key === 'right';
}
