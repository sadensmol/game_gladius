import { describe, expect, it, vi } from 'vitest';

import {
  BELT_GREY_WHITE,
  BELT_WHITE,
  BOY,
  BOY_BEARD,
  BOY_GI,
  BOY_HAIR,
  BOY_NO_GI,
  GIRL,
  GIRL_BRAIDS,
  GIRL_GI,
  GIRL_HAIR,
  GIRL_NO_GI,
  KIMONO,
  WORN_BELT_GREY_WHITE,
  WORN_BELT_WHITE,
} from '../assets';
import type { Belt, Character, Gender, Kimono } from '../character';
import { TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
const ROOM_PICTURES = 4;
const FURNITURE_FLOOR_LINE = 550;
const BED_RIGHT = 735;
const FULL_SIZE = 460;
// in the 400x400 frame of a person the drawing is 240 wide, and the soles of the feet are at y 387
const DRAWN_WIDTH_SHARE = 240 / 400;
const SOLE_SHARE = 387 / 400;
const TOLERANCE = 0.5;

const YOUNGEST_AGE = 3;
const CHILD_AGE = 10;
const ADULT_AGE = 30;
const OLDEST_AGE = 50;
const WHITE_TINT = 0xffffff;

const GENDERS: readonly Gender[] = ['girl', 'boy'];
const EVERY_BELT: readonly Belt[] = ['none', 'white', 'grey-white'];
const EVERY_KIMONO: readonly Kimono[] = [
  'none',
  'white',
  'blue',
  'light-blue',
  'black',
  'grey',
  'yellow',
  'orange',
  'red',
  'green',
  'pink',
];

const BODY_URL: Readonly<Record<Gender, string>> = { girl: GIRL.url, boy: BOY.url };
const HAIR_URL: Readonly<Record<Gender, string>> = { girl: GIRL_HAIR.url, boy: BOY_HAIR.url };
const OWN_LOOK_URLS = [GIRL, BOY, GIRL_HAIR, BOY_HAIR, GIRL_BRAIDS, BOY_BEARD].map(({ url }) => url);
const TRAINING_CLOTHES_URLS = [
  GIRL_GI,
  GIRL_NO_GI,
  BOY_GI,
  BOY_NO_GI,
  KIMONO,
  WORN_BELT_WHITE,
  WORN_BELT_GREY_WHITE,
  BELT_WHITE,
  BELT_GREY_WHITE,
].map(({ url }) => url);

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

type WindowSize = { readonly width: number; readonly height: number };

const LANDSCAPE_DESKTOP: WindowSize = { width: 1280, height: 720 };
const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const FOUR_TO_THREE: WindowSize = { width: 1024, height: 768 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };
const VERY_TALL: WindowSize = { width: 320, height: 2160 };
const EVERY_WINDOW = [IPAD_LANDSCAPE, IPAD_PORTRAIT, FOUR_TO_THREE, LANDSCAPE_DESKTOP, VERY_WIDE, VERY_TALL];

type ShownImage = {
  key: string;
  url: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
  displayWidth: number;
  displayHeight: number;
  tint: number | undefined;
  visible: boolean;
};

type Room = {
  // what the player sees of the person: every shown picture after the four of the room, back to front
  readonly person: () => readonly ShownImage[];
  readonly resize: (size: WindowSize) => void;
};

type Screen = { readonly open: (character: Character) => Room };

type Answers = { readonly gender: Gender; readonly age: number; readonly belt?: Belt; readonly kimono?: Kimono };

function player({ gender, age, belt = 'white', kimono = 'blue' }: Answers): Character {
  return { gender, name: 'Nika', age, belt, floor: 1, kimono, pet: 'none' };
}

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function trainingScreen(window: WindowSize = LANDSCAPE_DESKTOP): Screen {
  const scene = new TrainingScene();

  return {
    open: (character) => {
      const urls = new Map<string, string>();
      const images: ShownImage[] = [];
      const resizeListeners: { readonly handler: (...args: unknown[]) => void; readonly context: unknown }[] = [];

      const addImage = (x: number, y: number, key: string): unknown => {
        const image: ShownImage = {
          key,
          url: urls.get(key) ?? '',
          x,
          y,
          originX: 0.5,
          originY: 0.5,
          displayWidth: 0,
          displayHeight: 0,
          tint: undefined,
          visible: true,
        };
        images.push(image);
        const self: object = withFallback({
          setOrigin: (originX = 0.5, originY = originX) => {
            Object.assign(image, { originX, originY });
            return self;
          },
          setPosition: (newX = 0, newY = newX) => {
            Object.assign(image, { x: newX, y: newY });
            return self;
          },
          setDisplaySize: (displayWidth: number, displayHeight: number) => {
            Object.assign(image, { displayWidth, displayHeight });
            return self;
          },
          setTint: (tint: number) => {
            image.tint = tint;
            return self;
          },
          setVisible: (visible: boolean) => {
            image.visible = visible;
            return self;
          },
        });
        return self;
      };

      const scale = withFallback({
        width: window.width,
        height: window.height,
        on: (event: string, handler: (...args: unknown[]) => void, context?: unknown) => {
          if (event === 'resize') {
            resizeListeners.push({ handler, context });
          }
        },
      });
      Object.assign(scene, {
        scale,
        events: withFallback({}),
        add: withFallback({ image: addImage }),
        // the first load of a key wins, as in Phaser
        load: withFallback({ svg: (key: string, url: string) => urls.set(key, urls.get(key) ?? url) }),
        registry: { get: (key: string) => (key === CHARACTER_KEY ? character : undefined), has: (key: string) => key === CHARACTER_KEY },
      });
      scene.preload();
      scene.create();

      return {
        person: () => images.slice(ROOM_PICTURES).filter(({ visible }) => visible),
        resize: ({ width, height }) => {
          Object.assign(scale, { width, height });
          for (const { handler, context } of resizeListeners) {
            handler.call(context, { width, height });
          }
        },
      };
    },
  };
}

function personOf(answers: Answers): readonly ShownImage[] {
  return trainingScreen().open(player(answers)).person();
}

function urlsOf(person: readonly ShownImage[]): string[] {
  return person.map(({ url }) => url);
}

function onlyClothesOf(answers: Answers): ShownImage {
  const label = JSON.stringify(answers);
  const person = personOf(answers);
  const clothes = person.filter(({ url }) => !OWN_LOOK_URLS.includes(url));
  const [only] = clothes;
  expect(clothes, `${label}: one picture of clothes`).toHaveLength(1);
  expect(person.map((image) => image === only).indexOf(true), `${label}: clothes over the body, under the hair`).toBe(1);
  if (only === undefined) {
    throw new Error(`${label}: no clothes`);
  }
  return only;
}

function svgText(url: string): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  expect(path, "the clothes are one of the game's own SVG pictures").toBeDefined();
  return path === undefined ? '' : (IMAGE_SVG_TEXTS[path] ?? '');
}

function colours(svg: string): string[] {
  return Array.from(svg.matchAll(/\b(?:fill|stroke|stop-color)\s*[=:]\s*["']?\s*([^"';\s>]+)/gi), (m) => (m[1] ?? '').toLowerCase()).filter(
    (colour) => colour !== 'none',
  );
}

function rgb(colour: string): readonly [number, number, number] {
  const digits = colour.replace('#', '');
  const full = digits.length === 3 ? Array.from(digits, (d) => `${d}${d}`).join('') : digits;
  return [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

function isWhiteOrLightGrey(colour: string): boolean {
  const parts = rgb(colour);
  return Math.max(...parts) - Math.min(...parts) <= 16 && Math.min(...parts) >= 150;
}

function isBlue(colour: string): boolean {
  const [r, g, b] = rgb(colour);
  return b > g && g >= r && b - r >= 50;
}

function boxOf(image: ShownImage): { left: number; top: number; width: number; height: number } {
  return {
    left: image.x - image.originX * image.displayWidth,
    top: image.y - image.originY * image.displayHeight,
    width: image.displayWidth,
    height: image.displayHeight,
  };
}

function expectStandsInPlace(person: readonly ShownImage[], window: WindowSize, label: string): void {
  const where = `${label} in ${window.width}x${window.height}`;
  const [body] = person;
  expect(body, `${where}: the person`).toBeDefined();
  if (body === undefined) {
    return;
  }
  const frame = boxOf(body);
  for (const image of person) {
    expect(boxOf(image), `${where}: every picture of the person in one place`).toEqual(frame);
  }

  const drawnWidth = DRAWN_WIDTH_SHARE * frame.width;
  const left = frame.left + (frame.width - drawnWidth) / 2;
  expect(frame.width, `${where}: size`).toBeGreaterThan(0);
  expect(left, `${where}: left edge inside the window`).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(left + drawnWidth, `${where}: right edge inside the window`).toBeLessThanOrEqual(window.width + TOLERANCE);
  expect(frame.top, `${where}: head inside the window`).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(frame.top + frame.height, `${where}: feet inside the window`).toBeLessThanOrEqual(window.height);
  expect(frame.top + SOLE_SHARE * frame.height, `${where}: feet on the floor, nearer than the furniture`).toBeGreaterThan(
    (window.height * FURNITURE_FLOOR_LINE) / ROOM_HEIGHT,
  );

  const bedRight = BED_RIGHT * Math.min(window.width / ROOM_WIDTH, window.height / ROOM_HEIGHT);
  const expectedLeft = bedRight + drawnWidth <= window.width ? bedRight : window.width - drawnWidth;
  expect(Math.abs(left - expectedLeft), `${where}: left edge ${left} against ${expectedLeft}`).toBeLessThanOrEqual(TOLERANCE);
}

describe('the player in the training room', () => {
  it('is there when the screen opens, in front of the furniture: a girl for a girl, a boy for a boy (AC1)', () => {
    for (const gender of GENDERS) {
      const [body] = personOf({ gender, age: CHILD_AGE });

      expect(body?.url, `first picture after the room of a ${gender}`).toBe(BODY_URL[gender]);
    }
  });

  it('is the new person when the player changes from a boy to a girl (AC1)', () => {
    const screen = trainingScreen();
    const boy = urlsOf(screen.open(player({ gender: 'boy', age: ADULT_AGE })).person());
    const girl = urlsOf(screen.open(player({ gender: 'girl', age: CHILD_AGE })).person());

    expect(boy, 'the boy first').toContain(BOY.url);
    expect(girl, 'the girl then').toContain(GIRL.url);
    expect(
      girl.filter((url) => [BOY.url, BOY_HAIR.url, BOY_BEARD.url].includes(url)),
      'nothing left of the boy',
    ).toEqual([]);
  });

  it('wears one picture of white and blue clothes only (AC2)', () => {
    for (const gender of GENDERS) {
      const svg = svgText(onlyClothesOf({ gender, age: ADULT_AGE }).url);
      const tones = colours(svg);

      expect(
        tones.filter((tone) => /^(#fff|#ffffff)$/.test(tone)),
        `white of a ${gender}`,
      ).not.toEqual([]);
      expect(tones.filter(isBlue), `blue of a ${gender}`).not.toEqual([]);
      expect(
        tones.filter((tone) => !isWhiteOrLightGrey(tone) && !isBlue(tone)),
        `other colours of a ${gender}`,
      ).toEqual([]);
      expect(svg, `frame of the body of a ${gender}`).toMatch(/<svg\b[^>]*\sviewBox="0 0 400 400"/i);
    }
  });

  it('wears the same clothes for every kimono and belt answer, never a kimono, a rash guard or a belt (AC2)', () => {
    for (const gender of GENDERS) {
      const usual = onlyClothesOf({ gender, age: ADULT_AGE, belt: 'none', kimono: 'none' });
      expect(TRAINING_CLOTHES_URLS, `clothes of a ${gender} without kimono and belt`).not.toContain(usual.url);

      for (const kimono of EVERY_KIMONO) {
        for (const belt of EVERY_BELT) {
          const clothes = onlyClothesOf({ gender, age: ADULT_AGE, belt, kimono });

          expect(clothes.url, `clothes of a ${gender}, kimono ${kimono}, belt ${belt}`).toBe(usual.url);
          expect(clothes.tint ?? WHITE_TINT, `no colour over the clothes, kimono ${kimono}`).toBe(WHITE_TINT);
        }
      }
    }
  });

  it('has the height of its age, from 60 % at 3 to the full height from 18 on (AC3)', () => {
    const scale = LANDSCAPE_DESKTOP.height / ROOM_HEIGHT;
    for (const [age, share] of [
      [3, 0.6],
      [10, 0.6 + (0.4 * 7) / 15],
      [17, 0.6 + (0.4 * 14) / 15],
      [18, 1],
      [30, 1],
      [40, 1],
      [50, 1],
    ] as const) {
      for (const gender of GENDERS) {
        const [body] = personOf({ gender, age });

        expect(body?.displayHeight, `height of a ${gender} of ${age}`).toBeCloseTo(FULL_SIZE * share * scale, 3);
        expect(body?.displayWidth, `width of a ${gender} of ${age}`).toBeCloseTo(FULL_SIZE * share * scale, 3);
      }
    }
  });

  it('has the hair, the braids and the beard of its age on both sides of 18 and up to 50 (AC3)', () => {
    const ownGirl = 0x7a4a26;
    const ownBoy = 0x3b2a1e;
    const grey = 0xb8b8b8;
    for (const { gender, age, hair, extra } of [
      { gender: 'girl', age: 3, hair: ownGirl, extra: GIRL_BRAIDS.url },
      { gender: 'girl', age: 17, hair: ownGirl, extra: GIRL_BRAIDS.url },
      { gender: 'girl', age: 18, hair: ownGirl, extra: undefined },
      { gender: 'girl', age: 30, hair: ownGirl, extra: undefined },
      { gender: 'girl', age: 40, hair: 0x99816f, extra: undefined },
      { gender: 'girl', age: 50, hair: grey, extra: undefined },
      { gender: 'boy', age: 3, hair: ownBoy, extra: undefined },
      { gender: 'boy', age: 17, hair: ownBoy, extra: undefined },
      { gender: 'boy', age: 18, hair: ownBoy, extra: BOY_BEARD.url },
      { gender: 'boy', age: 30, hair: ownBoy, extra: BOY_BEARD.url },
      { gender: 'boy', age: 40, hair: 0x7a716b, extra: BOY_BEARD.url },
      { gender: 'boy', age: 50, hair: grey, extra: BOY_BEARD.url },
    ] as const) {
      const label = `${gender} of ${age}`;
      const person = personOf({ gender, age });
      const look = person.filter(({ url }) => OWN_LOOK_URLS.includes(url));

      expect(urlsOf(look), `${label}: body, hair and what the age adds, back to front`).toEqual([
        BODY_URL[gender],
        HAIR_URL[gender],
        ...(extra === undefined ? [] : [extra]),
      ]);
      expect(look.find(({ url }) => url === HAIR_URL[gender])?.tint, `${label}: hair colour`).toBe(hair);
      if (extra === BOY_BEARD.url) {
        expect(look.find(({ url }) => url === extra)?.tint, `${label}: beard colour`).toBe(hair);
      }
    }
  });

  it('stands whole on the floor, right of the bed, when the window has free space there (AC4)', () => {
    expectStandsInPlace(personOf({ gender: 'boy', age: ADULT_AGE }), LANDSCAPE_DESKTOP, 'a man');
  });

  it('stands whole on the floor in every window shape, at 3 and at 50 (AC4)', () => {
    for (const window of EVERY_WINDOW) {
      for (const gender of GENDERS) {
        for (const age of [YOUNGEST_AGE, OLDEST_AGE]) {
          const room = trainingScreen(window).open(player({ gender, age }));

          expectStandsInPlace(room.person(), window, `a ${gender} of ${age}`);
        }
      }
    }
  });

  it('moves to its place after each of several resizes (AC4)', () => {
    const room = trainingScreen(LANDSCAPE_DESKTOP).open(player({ gender: 'girl', age: CHILD_AGE }));

    for (const window of [IPAD_PORTRAIT, VERY_WIDE, VERY_TALL, IPAD_LANDSCAPE]) {
      room.resize(window);

      expectStandsInPlace(room.person(), window, 'a girl after a resize');
    }
  });
});
