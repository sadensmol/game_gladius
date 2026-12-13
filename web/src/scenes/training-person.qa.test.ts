import { describe, expect, it, vi } from 'vitest';

import {
  AGE_CHEEKS,
  AGE_HEADBAND,
  AGE_LAUGH_LINES,
  AGE_SMILE,
  BED,
  BED_BOY,
  BED_GIRL,
  BEDSIDE_TABLE,
  BELT_GREY_WHITE,
  BELT_WHITE,
  BOY,
  BOY_BEARD,
  BOY_GI,
  BOY_HAIR,
  BOY_NO_GI,
  BOY_STUBBLE,
  DOOR,
  EMBLEM,
  GIRL,
  GIRL_BRAIDS,
  GIRL_BUN,
  GIRL_GI,
  GIRL_HAIR,
  GIRL_NO_GI,
  GIRL_PONYTAIL,
  KIMONO,
  WORN_BELT_GREY_WHITE,
  ROOM_FLOOR,
  ROOM_WALLPAPER,
  ROOM_WALLPAPER_BLUE,
  TOILET_DOOR,
  WORN_BELT_WHITE,
} from '../assets';
import type { Belt, Character, Gender, Kimono } from '../character';
import { nativeHud } from '../qa/school98/native-hud';
import { TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
const WALL_SHARE = 420 / 600;
const ROOM_KEYS: ReadonlySet<string> = new Set(
  [ROOM_WALLPAPER, ROOM_WALLPAPER_BLUE, ROOM_FLOOR, BEDSIDE_TABLE, BED, BED_BOY, BED_GIRL, EMBLEM, DOOR, TOILET_DOOR].map(({ key }) => key),
);
const FURNITURE_FLOOR_LINE = 550;
const BED_RIGHT = 735;
const FULL_SIZE = 460;
// in the 400x400 frame of a person the drawing is 240 wide, and the soles of the feet are at y 387
const DRAWN_WIDTH_SHARE = 240 / 400;
const SOLE_SHARE = 387 / 400;
const TOLERANCE = 0.5;

const YOUNGEST_AGE = 3;
const CHILD_AGE = 10;
const LAST_SMILE_AGE = 12;
const TEENAGER_AGE = 13;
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
const OWN_LOOK_URLS = [
  GIRL,
  BOY,
  GIRL_HAIR,
  BOY_HAIR,
  GIRL_BRAIDS,
  GIRL_PONYTAIL,
  GIRL_BUN,
  BOY_STUBBLE,
  BOY_BEARD,
  AGE_CHEEKS,
  AGE_SMILE,
  AGE_HEADBAND,
  AGE_LAUGH_LINES,
].map(({ url }) => url);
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
  // every shown picture, back to front
  readonly shown: () => readonly ShownImage[];
  // what the player sees of the person: every shown picture but those of the room, back to front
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
      Object.assign(scene, { scene: nativeHud(scene).plugin });
      scene.preload();
      scene.create();

      return {
        shown: () => images.filter(({ visible }) => visible),
        person: () => images.filter(({ key, visible }) => visible && !ROOM_KEYS.has(key)),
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

function urlsInRoom(room: Room): string[] {
  return urlsOf(room.shown());
}

function expectEmblemOnWall(room: Room, window: WindowSize): void {
  const where = `emblem in ${window.width}x${window.height}`;
  const emblem = room.shown().find(({ url }) => url === EMBLEM.url);
  expect(emblem, `${where}: shown`).toBeDefined();
  if (emblem === undefined) {
    return;
  }
  const { left, top, width, height } = boxOf(emblem);

  expect(width, `${where}: size`).toBeGreaterThan(0);
  expect(Math.abs(width - height), `${where}: round`).toBeLessThanOrEqual(TOLERANCE);
  expect(Math.abs(left + width / 2 - window.width / 2), `${where}: in the middle from left to right`).toBeLessThanOrEqual(TOLERANCE);
  expect(left, `${where}: whole at the sides`).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(top, `${where}: whole at the top`).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(top + height, `${where}: above the floor`).toBeLessThanOrEqual(WALL_SHARE * window.height + TOLERANCE);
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
    const halfGreyGirl = 0x99816f;
    const halfGreyBoy = 0x7a716b;
    const grey = 0xb8b8b8;
    const plain = (picture: { readonly url: string }) => ({ url: picture.url, tint: WHITE_TINT });
    const tinted = (picture: { readonly url: string }, tint: number) => ({ url: picture.url, tint });
    for (const { gender, age, hair, extras } of [
      { gender: 'girl', age: 3, hair: ownGirl, extras: [plain(AGE_CHEEKS), plain(AGE_SMILE), plain(GIRL_BRAIDS)] },
      { gender: 'girl', age: 10, hair: ownGirl, extras: [plain(AGE_SMILE), plain(GIRL_BRAIDS)] },
      { gender: 'girl', age: 17, hair: ownGirl, extras: [plain(AGE_HEADBAND), plain(GIRL_BRAIDS)] },
      { gender: 'girl', age: 18, hair: ownGirl, extras: [tinted(GIRL_PONYTAIL, ownGirl)] },
      { gender: 'girl', age: 30, hair: ownGirl, extras: [tinted(GIRL_BUN, ownGirl)] },
      { gender: 'girl', age: 40, hair: ownGirl, extras: [tinted(GIRL_BUN, ownGirl)] },
      { gender: 'girl', age: 45, hair: halfGreyGirl, extras: [plain(AGE_LAUGH_LINES), tinted(GIRL_BUN, halfGreyGirl)] },
      { gender: 'girl', age: 50, hair: grey, extras: [plain(AGE_LAUGH_LINES), tinted(GIRL_BUN, grey)] },
      { gender: 'boy', age: 3, hair: ownBoy, extras: [plain(AGE_CHEEKS), plain(AGE_SMILE)] },
      { gender: 'boy', age: 10, hair: ownBoy, extras: [plain(AGE_SMILE)] },
      { gender: 'boy', age: 17, hair: ownBoy, extras: [plain(AGE_HEADBAND)] },
      { gender: 'boy', age: 18, hair: ownBoy, extras: [tinted(BOY_STUBBLE, ownBoy)] },
      { gender: 'boy', age: 30, hair: ownBoy, extras: [tinted(BOY_BEARD, ownBoy)] },
      { gender: 'boy', age: 40, hair: ownBoy, extras: [tinted(BOY_BEARD, ownBoy)] },
      { gender: 'boy', age: 45, hair: halfGreyBoy, extras: [plain(AGE_LAUGH_LINES), tinted(BOY_BEARD, ownBoy)] },
      { gender: 'boy', age: 50, hair: grey, extras: [plain(AGE_LAUGH_LINES), tinted(BOY_BEARD, halfGreyBoy)] },
    ] as const) {
      const look = personOf({ gender, age }).filter(({ url }) => OWN_LOOK_URLS.includes(url));

      expect(
        look.map(({ url, tint }) => ({ url, tint: tint ?? WHITE_TINT })),
        `${gender} of ${age}: body, hair and what the age adds, back to front, in their colours`,
      ).toEqual([{ url: BODY_URL[gender], tint: WHITE_TINT }, { url: HAIR_URL[gender], tint: hair }, ...extras]);
    }
  });

  it('wears the smile of a child up to 12, and not from 13 (AC4)', () => {
    for (const gender of GENDERS) {
      expect(urlsOf(personOf({ gender, age: LAST_SMILE_AGE })), `a ${gender} of 12`).toContain(AGE_SMILE.url);
      expect(urlsOf(personOf({ gender, age: TEENAGER_AGE })), `a ${gender} of 13`).not.toContain(AGE_SMILE.url);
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

  it('has one emblem in the room, behind the player, for a boy and a girl of every age (TECH-114 AC1)', () => {
    for (const gender of GENDERS) {
      for (const age of [YOUNGEST_AGE, CHILD_AGE, ADULT_AGE, OLDEST_AGE]) {
        const urls = urlsInRoom(trainingScreen().open(player({ gender, age })));

        expect(
          urls.filter((url) => url === EMBLEM.url),
          `emblems for a ${gender} of ${age}`,
        ).toHaveLength(1);
        expect(urls.indexOf(EMBLEM.url), `emblem behind a ${gender} of ${age}`).toBeLessThan(urls.indexOf(BODY_URL[gender]));
      }
    }
  });

  it('has the emblem round and whole in the middle of the wall, behind the player, also after a turn of the iPad (TECH-114 AC2)', () => {
    const room = trainingScreen(IPAD_LANDSCAPE).open(player({ gender: 'girl', age: ADULT_AGE }));
    expectEmblemOnWall(room, IPAD_LANDSCAPE);

    for (const window of [IPAD_PORTRAIT, IPAD_LANDSCAPE]) {
      room.resize(window);

      expectEmblemOnWall(room, window);
    }
    const urls = urlsInRoom(room);
    expect(urls.indexOf(EMBLEM.url), 'emblem behind the player').toBeLessThan(urls.indexOf(GIRL.url));
  });
});
