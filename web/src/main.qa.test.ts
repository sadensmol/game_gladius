import { describe, expect, it, vi } from 'vitest';

import indexHtml from '../index.html?raw';
import { CharacterSetupScene } from './scenes/character-setup';
import { TitleScene } from './scenes/title';
import { TrainingScene } from './scenes/training';

type GameConfig = {
  parent?: unknown;
  backgroundColor?: unknown;
  scale?: { mode?: unknown; parent?: unknown };
  scene?: unknown;
};

const started = vi.hoisted(() => ({ configs: [] as unknown[] }));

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
    }
  },
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

const RESIZE_MODE = 'scale-resize';
const GAME_PARENT_ID = 'game';
const WHITE: readonly [number, number, number] = [255, 255, 255];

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
    expect(scenes, 'screens of the game').toHaveLength(3);
    expect(scenes[0], 'first screen').toBe(TitleScene);
    expect(scenes[1], 'second screen').toBe(CharacterSetupScene);
    expect(scenes[2], 'third screen').toBe(TrainingScene);
  });

  it('gives the page a white background behind the game', () => {
    for (const selector of ['html', 'body']) {
      const background = pageBackground(selector);
      expect(rgbOf(background), `${selector} background ${String(background)}`).toEqual(WHITE);
    }
  });
});
