import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameSettingsScene } from './game-settings';

vi.mock('phaser', () => ({ Scene: class {} }));

type Button = { tap: () => void };
type Words = { text: string };
type Handler = () => void;

function fluent<T extends object>(target: T): T {
  const proxy: T = new Proxy(target, {
    get: (own, key) => key in own ? Reflect.get(own, key) : () => proxy,
  });
  return proxy;
}

function screen(): {
  open: () => void;
  buttons: Button[];
  words: Words[];
  apply: ReturnType<typeof vi.fn>;
  lifecycle: string[];
} {
  const scene = new GameSettingsScene();
  const buttons: Button[] = [];
  const words: Words[] = [];
  const lifecycle: string[] = [];
  const apply = vi.fn();
  let shutdown: Handler | undefined;
  Object.assign(scene, {
    registry: { get: (key: string) => key === 'game-audio' ? { applySettings: apply } : undefined },
    scene: {
      wake: (key: string) => lifecycle.push(`wake:${key}`),
      stop: () => lifecycle.push('stop:game-settings'),
    },
    scale: { width: 1180, height: 820, on: vi.fn(), off: vi.fn() },
    events: { once: (event: string, handler: Handler) => { if (event === 'shutdown') shutdown = handler; } },
    add: {
      container: () => fluent({}),
      text: (_x: number, _y: number, text: string) => {
        const shown = { text };
        words.push(shown);
        const label = fluent({ width: 100, setText: (value: string) => { shown.text = value; return label; } });
        return label;
      },
      rectangle: () => {
        const button: Button = { tap: () => { throw new Error('button has no handler'); } };
        buttons.push(button);
        const hit = fluent({ on: (event: string, handler: Handler) => { if (event === 'pointerdown') button.tap = handler; return hit; } });
        return hit;
      },
    },
  });
  return {
    buttons, words, apply, lifecycle,
    open: () => {
      shutdown?.();
      buttons.length = 0;
      words.length = 0;
      scene.create();
    },
  };
}

describe('game settings controls', () => {
  let stored: Map<string, string>;

  beforeEach(() => {
    stored = new Map([['gladius.language', 'en'], ['gladius.character', '{"name":"Nika"}']]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
  });

  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('applies each actual switch without changing the other channel', () => {
    const game = screen();
    game.open();

    game.buttons[0]?.tap();
    expect(game.apply).toHaveBeenLastCalledWith({ musicEnabled: false, sfxEnabled: true });
    expect(game.words.map(({ text }) => text)).toEqual(['Game settings', 'Music', 'Off', 'Sound effects', 'On', 'Back', 'Online players']);
    game.buttons[1]?.tap();
    expect(game.apply).toHaveBeenLastCalledWith({ musicEnabled: false, sfxEnabled: false });
    expect(JSON.parse(stored.get('gladius.settings') ?? '{}')).toEqual({ musicEnabled: false, sfxEnabled: false });
    expect(stored.get('gladius.character')).toBe('{"name":"Nika"}');
    expect(stored.get('gladius.language')).toBe('en');
  });

  it('retains runtime choices on later visits when storage refuses writes', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => key === 'gladius.language' ? 'en' : null,
      setItem: () => { throw new DOMException('Unavailable', 'QuotaExceededError'); },
    });
    const game = screen();
    game.open();
    game.buttons[0]?.tap();

    game.open();

    expect(game.words.map(({ text }) => text)).toEqual(['Game settings', 'Music', 'Off', 'Sound effects', 'On', 'Back', 'Online players']);
    game.buttons[1]?.tap();
    expect(game.apply).toHaveBeenLastCalledWith({ musicEnabled: false, sfxEnabled: false });
  });

  it('wakes the retained training scene and stops only settings on Back', () => {
    const game = screen();
    game.open();

    game.buttons[2]?.tap();

    expect(game.lifecycle).toEqual(['wake:training', 'stop:game-settings']);
  });
});
