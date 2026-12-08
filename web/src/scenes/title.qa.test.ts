import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOGO } from '../assets';
import { TitleScene } from './title';

vi.mock('phaser', () => ({
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

const CANVAS_WIDTH = 1280;
const CANVAS_HEIGHT = 720;
const LOGO_KEY = 'gladius-logo';
const LOGO_URL = '/src/assets/images/gladius-logo.png';
const TITLE = 'GLADIUS';
const SUBTITLE = 'BJJ training and teaching';
const BUILD = 'game_gladius sha-abc1234';
// a rendered line is taller than its font size; 1.2 is the usual line height of a sans-serif font
const LINE_HEIGHT = 1.2;

type LoadedImage = { key: string; url: string };
type ShownImage = { key: string; x: number; y: number; width: number; height: number };
type ShownText = { x: number; y: number; text: string; fontSize: number; originX: number; originY: number };

type FakeScene = { loaded: LoadedImage[]; images: ShownImage[]; texts: ShownText[] };

function startScene(): FakeScene {
  const fake: FakeScene = { loaded: [], images: [], texts: [] };
  const scene = new TitleScene();
  Object.assign(scene, {
    scale: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT },
    load: {
      image: (key: string, url: string) => {
        fake.loaded.push({ key, url });
      },
    },
    add: {
      image: (x: number, y: number, key: string) => {
        const image: ShownImage = { key, x, y, width: 0, height: 0 };
        fake.images.push(image);
        return {
          setDisplaySize: (width: number, height: number) => {
            image.width = width;
            image.height = height;
          },
        };
      },
      text: (x: number, y: number, text: string, style: { fontSize: string }) => {
        const shown: ShownText = { x, y, text, fontSize: Number.parseFloat(style.fontSize), originX: 0, originY: 0 };
        fake.texts.push(shown);
        const handle = {
          setOrigin: (originX: number, originY?: number) => {
            shown.originX = originX;
            shown.originY = originY ?? originX;
            return handle;
          },
          setText: (value: string) => {
            shown.text = value;
            return handle;
          },
        };
        return handle;
      },
    },
  });
  scene.preload();
  scene.create();
  return fake;
}

function textNamed(fake: FakeScene, text: string): ShownText {
  const shown = fake.texts.find((t) => t.text === text);
  expect(shown, `text "${text}" is shown`).toBeDefined();
  if (shown === undefined) {
    throw new Error(`text "${text}" is not shown`);
  }
  return shown;
}

function textTop(t: ShownText): number {
  return t.y - t.originY * t.fontSize * LINE_HEIGHT;
}

function textBottom(t: ShownText): number {
  return t.y + (1 - t.originY) * t.fontSize * LINE_HEIGHT;
}

describe('TitleScene', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', async () => new Response(`${BUILD}\n`));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads the logo by its shared name before it draws', () => {
    const fake = startScene();

    expect(fake.loaded).toEqual([{ key: LOGO_KEY, url: LOGO_URL }]);
    expect(LOGO.url).toBe(LOGO_URL);
  });

  it('shows the logo square, centred horizontally and fully on the canvas', () => {
    const fake = startScene();

    expect(fake.images).toHaveLength(1);
    const logo = fake.images[0];
    expect(logo?.key).toBe(LOGO_KEY);
    expect(logo?.x).toBe(CANVAS_WIDTH / 2);
    expect(logo?.width).toBeGreaterThan(0);
    expect(logo?.height).toBe(logo?.width);
    expect((logo?.y ?? 0) - (logo?.height ?? 0) / 2).toBeGreaterThanOrEqual(0);
    expect((logo?.y ?? 0) + (logo?.height ?? 0) / 2).toBeLessThanOrEqual(CANVAS_HEIGHT);
  });

  it('shows the title and then the subtitle centred below the logo, with no overlap', () => {
    const fake = startScene();
    const logo = fake.images[0];
    const logoBottom = (logo?.y ?? 0) + (logo?.height ?? 0) / 2;

    const title = textNamed(fake, TITLE);
    const subtitle = textNamed(fake, SUBTITLE);

    expect(title.x).toBe(CANVAS_WIDTH / 2);
    expect(title.originX).toBe(0.5);
    expect(subtitle.x).toBe(CANVAS_WIDTH / 2);
    expect(subtitle.originX).toBe(0.5);
    expect(textTop(title)).toBeGreaterThan(logoBottom);
    expect(textTop(subtitle)).toBeGreaterThan(textBottom(title));
    expect(textBottom(subtitle)).toBeLessThanOrEqual(CANVAS_HEIGHT);
  });

  it('shows the build version in the bottom-right corner', async () => {
    const fake = startScene();

    await vi.waitFor(() => {
      expect(fake.texts.some((t) => t.text === BUILD)).toBe(true);
    });
    const version = textNamed(fake, BUILD);
    expect(version.originX).toBe(1);
    expect(version.originY).toBe(1);
    expect(version.x).toBeGreaterThan(CANVAS_WIDTH - 50);
    expect(version.y).toBeGreaterThan(CANVAS_HEIGHT - 50);
  });
});
