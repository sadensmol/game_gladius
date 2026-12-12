import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import indexHtml from '../index.html?raw';
import { CharacterSetupScene } from './scenes/character-setup';
import { GameSettingsScene } from './scenes/game-settings';
import { TitleScene } from './scenes/title';
import { TrainingScene } from './scenes/training';

type GameConfig = {
  parent?: unknown;
  backgroundColor?: unknown;
  scale?: { mode?: unknown; parent?: unknown };
  scene?: unknown;
  input?: { activePointers?: unknown };
};

const started = vi.hoisted(() => ({ configs: [] as unknown[], pages: [] as { lang: unknown; title: unknown }[] }));

vi.mock('phaser', () => ({
  AUTO: 'phaser-auto',
  Scale: {
    NONE: 'scale-none',
    WIDTH_CONTROLS_HEIGHT: 'scale-width-controls-height',
    HEIGHT_CONTROLS_WIDTH: 'scale-height-controls-width',
    FIT: 'scale-fit',
    ENVELOP: 'scale-envelop',
    RESIZE: 'scale-resize',
    EXPAND: 'scale-expand',
    NO_CENTER: 'center-none',
    CENTER_BOTH: 'center-both',
    CENTER_HORIZONTALLY: 'center-horizontally',
    CENTER_VERTICALLY: 'center-vertically',
    Events: { RESIZE: 'resize' },
  },
  Game: class {
    constructor(config: unknown) {
      started.configs.push(config);
      const page: unknown = Reflect.get(globalThis, 'document');
      const root: unknown = typeof page === 'object' && page !== null ? Reflect.get(page, 'documentElement') : undefined;
      started.pages.push({
        lang: typeof root === 'object' && root !== null ? Reflect.get(root, 'lang') : undefined,
        title: typeof page === 'object' && page !== null ? Reflect.get(page, 'title') : undefined,
      });
    }
  },
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

const RESIZE_MODE = 'scale-resize';
// Phaser follows one finger when the game does not ask for more
const PHASER_FINGERS = 1;
const GAME_PARENT_ID = 'game';
const WHITE: readonly [number, number, number] = [255, 255, 255];
const LANGUAGE_KEY = 'gladius.language';
// index.html starts as an English page
const PAGE_BEFORE = { lang: 'en', title: 'Gladius — BJJ training' };
const UKRAINIAN_PAGE = { lang: 'uk', title: 'Gladius — тренування BJJ' };

type Page = { documentElement: { lang: string }; title: string };

function stubPage(): Page {
  const page: Page = { documentElement: { lang: PAGE_BEFORE.lang }, title: PAGE_BEFORE.title };
  vi.stubGlobal('document', page);
  return page;
}

// a Map-backed Storage, as strict as the browser's: absent keys read as null, values are kept as strings
class DeviceStorage {
  readonly items = new Map<string, string>();

  get length(): number {
    return this.items.size;
  }

  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, String(value));
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }

  clear(): void {
    this.items.clear();
  }
}

async function startedConfig(): Promise<GameConfig> {
  await import('./main');
  expect(started.configs, 'main.ts starts one game').toHaveLength(1);
  const config = started.configs[0];
  if (typeof config !== 'object' || config === null) {
    throw new Error('the game config is not an object');
  }
  return config;
}

function rgbOf(color: unknown): [number, number, number] | undefined {
  if (typeof color === 'number') {
    return [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];
  }
  if (typeof color !== 'string') {
    return undefined;
  }
  const value = color.trim().toLowerCase();
  if (value === 'white') {
    return [255, 255, 255];
  }
  if (value === 'black') {
    return [0, 0, 0];
  }
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value)?.[1];
  if (hex === undefined) {
    return undefined;
  }
  const digits = hex.length === 3 ? Array.from(hex, (d) => `${d}${d}`).join('') : hex;
  return [0, 2, 4].map((i) => Number.parseInt(digits.slice(i, i + 2), 16)) as [number, number, number];
}

function cssDeclarations(html: string, selector: string): Map<string, string> {
  const declarations = new Map<string, string>();
  const styles = Array.from(html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g), (m) => m[1] ?? '').join('\n');
  for (const rule of styles.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const selectors = (rule[1] ?? '').split(',').map((s) => s.trim());
    if (!selectors.includes(selector)) {
      continue;
    }
    for (const declaration of (rule[2] ?? '').split(';')) {
      const [name, ...value] = declaration.split(':');
      if (name !== undefined && value.length > 0) {
        declarations.set(name.trim().toLowerCase(), value.join(':').trim());
      }
    }
  }
  return declarations;
}

function pageBackground(selector: string): string | undefined {
  const declarations = cssDeclarations(indexHtml, selector);
  return declarations.get('background-color') ?? declarations.get('background');
}

describe('game entry', () => {
  beforeEach(() => {
    stubPage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts the game in a mode where the canvas follows the window size, inside the full-window page element', async () => {
    const config = await startedConfig();

    expect(config.scale?.mode, 'scale mode').toBe(RESIZE_MODE);
    expect(config.scale?.parent ?? config.parent, 'parent element of the canvas').toBe(GAME_PARENT_ID);
    const gameElement = cssDeclarations(indexHtml, `#${GAME_PARENT_ID}`);
    expect(gameElement.get('width')).toBe('100%');
    expect(gameElement.get('height')).toBe('100%');
    expect(cssDeclarations(indexHtml, 'body').get('margin')).toBe('0');
  });

  it('gives the game a white background', async () => {
    const config = await startedConfig();

    expect(rgbOf(config.backgroundColor), `game background ${String(config.backgroundColor)}`).toEqual(WHITE);
  });

  it('registers the intro screen first, so it starts the game, then the character setup screen, then the training screen', async () => {
    const config = await startedConfig();

    expect(Array.isArray(config.scene), 'the game gets a list of screens').toBe(true);
    const scenes: unknown[] = Array.isArray(config.scene) ? config.scene : [];
    expect(scenes, 'screens of the game').toHaveLength(4);
    expect(scenes[3], 'separate game settings follow the existing screens').toBe(GameSettingsScene);
    expect(scenes[0], 'first screen').toBe(TitleScene);
    expect(scenes[1], 'second screen').toBe(CharacterSetupScene);
    expect(scenes[2], 'third screen').toBe(TrainingScene);
  });

  it('follows several fingers at once, so the player jumps while walking (TECH-113 AC6)', async () => {
    const config = await startedConfig();

    const fingers = config.input?.activePointers;
    expect(typeof fingers === 'number' ? fingers : PHASER_FINGERS, 'fingers').toBeGreaterThanOrEqual(2);
  });

  it('gives the page a white background behind the game', () => {
    for (const selector of ['html', 'body']) {
      const background = pageBackground(selector);
      expect(rgbOf(background), `${selector} background ${String(background)}`).toEqual(WHITE);
    }
  });
});

describe('game entry in the chosen language', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sets the page language mark and the tab title of the saved language before the game starts', async () => {
    const storage = new DeviceStorage();
    storage.setItem(LANGUAGE_KEY, 'uk');
    vi.stubGlobal('localStorage', storage);
    const page = stubPage();
    vi.resetModules();
    const before = started.pages.length;

    await import('./main');

    expect(started.pages.slice(before), 'the page when the game starts').toEqual([UKRAINIAN_PAGE]);
    expect({ lang: page.documentElement.lang, title: page.title }).toEqual(UKRAINIAN_PAGE);
  });
});
