import { GameClock, GAME_CLOCK_KEY } from '../game-clock';
import { ClockScene } from './clock';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showNotice, hideNotice, type Notice } from '../notices';
import { CHARACTER_SETUP_SCENE_KEY, TRAINING_SCENE_KEY } from './scene-keys';
import { clockAt, clearLog, shownNotices, noticeNow } from '../test-support/native-hud';
import { type End, FakeGame, TOLERANCE } from '../test-support/fake-game';
import { type Language, LANGUAGES, saveLanguage } from '../language';
import { metroSignPlace } from './metro-rooms';
import { buttonLayout, type ButtonName, handPlace } from './training';
import { TEXTS } from '../texts';
import { menuLayout } from './mcdonalds-menu';
import { type Box } from './room-geometry';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) {} },
}));


type WindowSize = { readonly width: number; readonly height: number };
type Edges = { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };

type Handler = (...args: unknown[]) => unknown;
type Padding = { readonly x?: number; readonly y?: number };
type TextStyle = {
  readonly fontSize?: string | number;
  readonly padding?: Padding;
  readonly wordWrap?: { readonly width?: number };
};

// a rendered line is taller than its font size, and the usual glyph of a sans-serif font is narrower
const LINE_HEIGHT = 1.2;
const GLYPH_WIDTH = 0.6;
const FRAME_MS = 100;

// any method these tests do not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// as in Phaser: the words wrap at the width without the padding, and a word that is wider stays whole
class FakeText {
  x: number;
  y: number;
  text: string;
  fontSize: number;
  originX = 0;
  originY = 0;
  visible = true;
  alpha = 1;
  interactive = false;
  private padding: { x: number; y: number };
  private wrapWidth: number;

  constructor(x: number, y: number, text: string | readonly string[], style: TextStyle = {}) {
    this.x = x;
    this.y = y;
    this.text = [text].flat().join('\n');
    this.fontSize = Number.parseFloat(String(style.fontSize ?? 16));
    this.padding = { x: style.padding?.x ?? 0, y: style.padding?.y ?? 0 };
    this.wrapWidth = style.wordWrap?.width ?? 0;
  }

  private lines(): readonly string[] {
    const glyph = GLYPH_WIDTH * this.fontSize;
    return this.text.split('\n').flatMap((paragraph) => {
      const lines: string[] = [];
      for (const word of paragraph.split(' ')) {
        const last = lines.at(-1);
        const joined = last === undefined ? word : `${last} ${word}`;
        if (last !== undefined && (this.wrapWidth <= 0 || joined.length * glyph <= this.wrapWidth)) {
          lines[lines.length - 1] = joined;
        } else {
          lines.push(word);
        }
      }
      return lines;
    });
  }

  get width(): number {
    return Math.max(...this.lines().map((line) => line.length)) * GLYPH_WIDTH * this.fontSize + 2 * this.padding.x;
  }

  get height(): number {
    return this.lines().length * LINE_HEIGHT * this.fontSize + 2 * this.padding.y;
  }

  // a phrase can stand on several lines
  get words(): string {
    return this.text.replace(/\s+/g, ' ').trim();
  }

  get edges(): Edges {
    const left = this.x - this.originX * this.width;
    const top = this.y - this.originY * this.height;
    return { left, right: left + this.width, top, bottom: top + this.height };
  }

  handle(): object {
    const set = (changes: object): object => Object.assign(this, changes) && self;
    const shown = (): FakeText => this;
    const self: object = withFallback({
      get text(): string {
        return shown().text;
      },
      get width(): number {
        return shown().width;
      },
      get height(): number {
        return shown().height;
      },
      get visible(): boolean {
        return shown().visible;
      },
      setText: (text: string | readonly string[]) => set({ text: [text].flat().join('\n') }),
      setPosition: (x = 0, y = x) => set({ x, y }),
      setX: (x = 0) => set({ x }),
      setY: (y = 0) => set({ y }),
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setFontSize: (size: string | number) => set({ fontSize: Number.parseFloat(String(size)) }),
      setPadding: (padding: Padding | number, y?: number) =>
        set({ padding: typeof padding === 'number' ? { x: padding, y: y ?? padding } : { x: padding.x ?? 0, y: padding.y ?? 0 } }),
      setWordWrapWidth: (wrapWidth: number | null) => set({ wrapWidth: wrapWidth ?? 0 }),
      setVisible: (visible: boolean) => set({ visible }),
      setAlpha: (alpha = 1) => set({ alpha }),
      setInteractive: () => set({ interactive: true }),
      disableInteractive: () => set({ interactive: false }),
      destroy: () => set({ visible: false, interactive: false }),
    });
    return self;
  }
}

// the layer over the screens of the game, while the intro screen is open
class FakeClockScene {
  private readonly scene = new ClockScene();
  private readonly texts: FakeText[] = [];
  private readonly resizeHandlers: Handler[] = [];
  private readonly scale: { width: number; height: number };
  private nowMs = 0;

  constructor(size: WindowSize) {
    const registry = new Map<string, unknown>();
    this.scale = withFallback({
      ...size,
      on: (event: string, handler: Handler) => event === 'resize' && this.resizeHandlers.push(handler),
    });
    Object.assign(this.scene, {
      scale: this.scale,
      registry: { get: (key: string) => registry.get(key), set: (key: string, value: unknown) => registry.set(key, value) },
      events: withFallback({}),
      scene: withFallback({ isActive: () => false }),
      add: withFallback({
        text: (x: number, y: number, text: string | readonly string[], style?: TextStyle) => {
          const shown = new FakeText(x, y, text, style);
          this.texts.push(shown);
          return shown.handle();
        },
      }),
    });
    this.scene.create();
  }

  private shown(): readonly FakeText[] {
    return this.texts.filter(({ visible, alpha, words }) => visible && alpha > 0 && words !== '');
  }

  // the clock is the first text of its layer
  clock(): FakeText | undefined {
    return this.shown().find((text) => text === this.texts[0]);
  }

  plates(): readonly FakeText[] {
    return this.shown().filter((text) => text !== this.texts[0]);
  }

  plateWords(): readonly string[] {
    return this.plates().map(({ words }) => words);
  }

  run(ms: number): void {
    for (let passed = 0; passed < ms; passed += FRAME_MS) {
      this.nowMs += FRAME_MS;
      this.scene.update(this.nowMs, FRAME_MS);
    }
  }

  resize({ width, height }: WindowSize): void {
    Object.assign(this.scale, { width, height });
    for (const handler of this.resizeHandlers) {
      handler({ width, height });
    }
  }
}

describe('every-screen', () => {
const FRAME_MS = 100;
const WORDS = 'Come closer.';

function clockOver(screen: string): FakeClockScene {
  const layer = new FakeClockScene({ width: 1180, height: 820 });
  Object.assign(Reflect.get(layer, 'scene'), { scene: { isActive: (key: string) => key === screen } });
  return layer;
}

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => 'en', setItem: () => undefined });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the notification over each screen', () => {
  it.each(['title', CHARACTER_SETUP_SCENE_KEY, TRAINING_SCENE_KEY])('stays for five real seconds over the screen "%s" (TECH-134 AC1)', (screen) => {
    const layer = clockOver(screen);
    showNotice('comeCloser');
    layer.run(FRAME_MS);
    expect(layer.plateWords(), 'at first').toEqual([WORDS]);

    layer.run(4_700);
    expect(layer.plateWords(), 'just before the end').toEqual([WORDS]);

    layer.run(400);
    expect(layer.plateWords(), 'after five seconds').toEqual([]);
  });
});
});

describe('far-doors', () => {
// longer than a door takes to open, also after a knock
const DOOR_TIME_MS = 3_000;

function tapFarDoor(game: FakeGame, end: End): void {
  if (game.room === 'club') game.holdButton('left', 200);
  else game.retreat(end);
  expect(game.isHandShown(end), 'the hand on the far door').toBe(false);
  const { left, top, width, height } = game.doorAt(end);
  expect(left + width / 2, 'the far door target remains on screen').toBeGreaterThan(0);
  expect(left + width / 2, 'the far door target remains on screen').toBeLessThan(game.window.width);
  game.tap({ x: left + width / 2, y: top + 0.95 * height });
  game.run(DOOR_TIME_MS);
}

beforeEach(clearLog);

describe('a tap from afar on a door that the character cannot enter', () => {
  it('names the kimono in the kitchen (TECH-134 AC4)', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall' });
    tapFarDoor(game, 'right');
    expect(shownNotices()).toEqual(['outdoorClothes']);
    expect(game.opened, 'rooms opened').toEqual([]);
  });

  it('says on the street of the club that there is no training (TECH-134 AC5)', () => {
    const game = new FakeGame({ room: 'clubStreet', from: 'universityStreet', kimonoOn: true }, { clock: clockAt('wednesday', 9) });
    tapFarDoor(game, 'left');
    expect(shownNotices()).toEqual(['noTraining']);
    expect(game.opened, 'rooms opened').toEqual([]);
  });

  it('names the push-ups in the club (TECH-134 AC6)', () => {
    const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true, late: true }, { clock: clockAt('tuesday', 11) });
    tapFarDoor(game, 'right');
    expect(shownNotices()).toEqual(['doPushUps']);
    expect(game.opened, 'rooms opened').toEqual([]);
  });
});
});

describe('plate', () => {
const LANGUAGE_KEY = 'gladius.language';
const FRAME_MS = 100;
const TOLERANCE = 0.5;
const SIGN_LINE_HEIGHT = 1.25;
const SIGN_PADDING = 4;
const MIN_FONT_SIZE = 12;
// the plate begins in this share of the window
const TOP_SHARE = 0.25;

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const WINDOWS: readonly WindowSize[] = [
  { width: 1920, height: 1080 },
  IPAD_LANDSCAPE,
  { width: 820, height: 1180 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 320, height: 568 },
  { width: 3840, height: 480 },
  { width: 320, height: 2160 },
];

// the words that the owner reads in the plan
const WORDS: Readonly<Record<Language, Readonly<Record<Exclude<Notice, 'waterEmpty' | 'dehydrated'>, string>>>> = {
  ka: {
    combatBusy: 'ჯერ მიმდინარე მოქმედება დაასრულე.',
    combatKimono: 'BJJ ჭიდაობისთვის კიმონო ჩაიცვი.',
    combatTarget: 'თავისუფალ მოთამაშეს მიუახლოვდი.',
    combatUnavailable: 'კავშირი მიუწვდომელია. ჭიდაობა შეჩერდა.',
    combatNoAttack: 'აქედან შეტევა არ არის. პარტნიორისგან თავი დაიცავი.',
    combatWaitAttack: 'დაელოდე პარტნიორის შეტევას, რომ თავი დაიცვა.',
    chooseShopItem: 'ჯერ ნივთი აირჩიე.',
    shopUnavailable: 'მაღაზიის მოქმედებები სერვერის განახლებას ელოდება. ინვენტარი არ შეცვლილა.',
    shopCloseFirst: 'ჯერ მაღაზიის კატალოგი დახურე.',
    waterReturnRefused: 'მაღაზიაში ნაყიდი წყლის დაბრუნება შეუძლებელია.',
    closePhone: 'ჯერ ტელეფონი დახურე.',
    inventoryFull: 'ინვენტარი სავსეა. ჯერ ნივთი თავის ადგილზე დააბრუნე.',
    inventoryBusy: 'ჯერ დაასრულე ნივთის გამოყენება.',
    schoolWait: 'გაკვეთილები იწყება 14:20-ზე. ჯერ მოიცადე.',
    closePractice: 'ჯერ დახურე მოძრაობების ვარჯიში.',
    finishWarmUp: 'ჯერ გახურება დაასრულე!',
    putOnKimono: 'ჯერ კიმონო ჩაიცვი! ის საპირფარეშოს კარადაშია.',
    outdoorClothes: 'გარეთ გასასვლელად კიმონო ან სკოლის ფორმა ჩაიცვი. ორივე საპირფარეშოს კარადაშია.',
    schoolUniform: 'სკოლაში შესასვლელად სკოლის ფორმა ჩაიცვი. კიმონოთი შესვლა არ შეიძლება.',
    noTraining: 'დღეს ვარჯიში არ არის. მოდი სამშაბათს ან ხუთშაბათს 10:00-ზე ან შაბათს 17:00-ზე.',
    doPushUps: 'ჯერ ასი აჯიმანია გააკეთე!',
    trainMoving: 'კარი დაკეტილია: მატარებელი ჯერ კიდევ მოძრაობს.',
    comeCloser: 'მიდი უფრო ახლოს.',
    getUp: 'ჯერ ადექი! დააჭირე ხელს.',
    chooseDish: 'ჯერ კერძი აირჩიე.',
    missingGender: 'აირჩიე: გოგო თუ ბიჭი.',
    missingName: 'დაწერე შენი სახელი.',
    missingPet: 'აირჩიე ცხოველი ან Ø.',
    missingPetName: 'დაწერე შენი ცხოველის სახელი.',
    noKimono: 'კიმონო არჩეული არ არის. კარადაში თეთრი იქნება.',
    gameFull: 'ყველა სათამაშო ოთახი დაკავებულია. თამაში მალე ისევ სცდის.',
  },
  ru: {
    combatBusy: 'Сначала закончи текущее действие.',
    combatKimono: 'Для борьбы BJJ надень кимоно.',
    combatTarget: 'Подойди к свободному игроку.',
    combatUnavailable: 'Нет соединения. Борьба остановлена.',
    combatNoAttack: 'Отсюда нет атаки. Защищайся от партнёра.',
    combatWaitAttack: 'Дождись атаки партнёра, чтобы защититься.',
    chooseShopItem: 'Сначала выбери предмет.',
    shopUnavailable: 'Магазин ждёт поддержки действий на сервере. Инвентарь не изменился.',
    shopCloseFirst: 'Сначала закрой каталог магазина.',
    waterReturnRefused: 'Купленную в магазине воду нельзя вернуть.',
    closePhone: 'Сначала закрой телефон.',
    inventoryFull: 'Инвентарь полон. Сначала верни вещь на её место.',
    inventoryBusy: 'Сначала закончи использовать вещь.',
    schoolWait: 'Уроки начинаются в 14:20. Подожди немного.',
    closePractice: 'Сначала закрой упражнение.',
    finishWarmUp: 'Сначала закончи разминку!',
    putOnKimono: 'Сначала надень кимоно! Оно в шкафу в туалете.',
    outdoorClothes: 'Для выхода надень кимоно или школьную форму. Они в шкафу в туалете.',
    schoolUniform: 'Для входа в школу надень школьную форму. В кимоно входить нельзя.',
    noTraining: 'Сегодня нет тренировки. Приходи во вторник или в четверг в 10:00 или в субботу в 17:00.',
    doPushUps: 'Сначала отожмись сто раз!',
    trainMoving: 'Двери закрыты: поезд ещё едет.',
    comeCloser: 'Подойди поближе.',
    getUp: 'Сначала встань! Нажми на руку.',
    chooseDish: 'Сначала выбери еду.',
    missingGender: 'Выбери: девочка или мальчик.',
    missingName: 'Напиши, как тебя зовут.',
    missingPet: 'Выбери животное или Ø.',
    missingPetName: 'Напиши, как зовут питомца.',
    noKimono: 'Кимоно не выбрано. В шкафу будет белое.',
    gameFull: 'Все игровые комнаты заняты. Игра скоро попробует снова.',
  },
  uk: {
    combatBusy: 'Спочатку заверши поточну дію.',
    combatKimono: 'Для боротьби BJJ одягни кімоно.',
    combatTarget: 'Підійди до вільного гравця.',
    combatUnavailable: 'Немає з’єднання. Боротьбу зупинено.',
    combatNoAttack: 'Звідси немає атаки. Захищайся від партнера.',
    combatWaitAttack: 'Зачекай на атаку партнера, щоб захиститися.',
    chooseShopItem: 'Спочатку вибери предмет.',
    shopUnavailable: 'Магазин чекає підтримки дій на сервері. Інвентар не змінився.',
    shopCloseFirst: 'Спочатку закрий каталог магазину.',
    waterReturnRefused: 'Куплену в магазині воду не можна повернути.',
    closePhone: 'Спочатку закрий телефон.',
    inventoryFull: 'Інвентар повний. Спочатку поверни річ на її місце.',
    inventoryBusy: 'Спочатку закінчи використовувати річ.',
    schoolWait: 'Уроки починаються о 14:20. Зачекай трохи.',
    closePractice: 'Спочатку закрий вправу.',
    finishWarmUp: 'Спочатку закінчи розминку!',
    putOnKimono: 'Спочатку одягни кімоно! Воно в шафі в туалеті.',
    outdoorClothes: 'Для виходу одягни кімоно або шкільну форму. Вони в шафі в туалеті.',
    schoolUniform: 'Для входу до школи одягни шкільну форму. У кімоно входити не можна.',
    noTraining: 'Сьогодні немає тренування. Приходь у вівторок або четвер о 10:00 чи в суботу о 17:00.',
    doPushUps: 'Спочатку віджмися сто разів!',
    trainMoving: 'Двері зачинені: поїзд ще їде.',
    comeCloser: 'Підійди ближче.',
    getUp: 'Спочатку встань! Натисни на руку.',
    chooseDish: 'Спочатку вибери їжу.',
    missingGender: 'Вибери: дівчинка чи хлопчик.',
    missingName: 'Напиши, як тебе звати.',
    missingPet: 'Вибери тварину або Ø.',
    missingPetName: 'Напиши, як звати улюбленця.',
    noKimono: 'Кімоно не вибрано. У шафі буде біле.',
    gameFull: 'Усі ігрові кімнати зайняті. Гра скоро спробує знову.',
  },
  en: {
    combatBusy: 'Finish the current activity first.',
    combatKimono: 'Wear your kimono before BJJ combat.',
    combatTarget: 'Come closer to an available player.',
    combatUnavailable: 'Connection unavailable. Combat has stopped.',
    combatNoAttack: 'No attack from here. Defend against your partner.',
    combatWaitAttack: "Wait for your partner's attack to defend.",
    chooseShopItem: 'Choose an item first.',
    shopUnavailable: 'Shop actions need server support. Your inventory has not changed.',
    shopCloseFirst: 'Close the shop catalogue first.',
    waterReturnRefused: 'Shop water cannot be returned.',
    closePhone: 'Close the phone first.',
    inventoryFull: 'Inventory is full. Return an item to its original place first.',
    inventoryBusy: 'Finish using the current item first.',
    schoolWait: 'Lessons start at 14:20. Please wait.',
    closePractice: 'Close practice first.',
    finishWarmUp: 'Finish the warm-up first!',
    putOnKimono: 'Put on the kimono first! It is in the wardrobe in the toilet room.',
    outdoorClothes: 'Wear a kimono or school uniform to go outside. Both are in the toilet-room wardrobe.',
    schoolUniform: 'Wear your school uniform to enter school. You cannot enter in a kimono.',
    noTraining: 'No training today. Come on Tuesday or Thursday at 10:00 or on Saturday at 17:00.',
    doPushUps: 'Do the hundred push-ups first!',
    trainMoving: 'The doors are closed: the train is still moving.',
    comeCloser: 'Come closer.',
    getUp: 'Get up first! Tap the hand.',
    chooseDish: 'Choose a dish first.',
    missingGender: 'Choose a girl or a boy.',
    missingName: 'Type your name.',
    missingPet: 'Choose a pet or Ø.',
    missingPetName: "Type your pet's name.",
    noKimono: 'No kimono is chosen. A white one will be in the wardrobe.',
    gameFull: 'All game rooms are full. The game tries again soon.',
  },
};

const NOTICES = Object.keys(WORDS.en) as readonly (keyof typeof WORDS.en)[];

function device(language: Language): void {
  const items = new Map([[LANGUAGE_KEY, String(language)]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
  });
}

// whole, at the top, under the clock and the sign of a station, beside the settings button
function expectAtTheTop(scene: FakeClockScene, { width, height }: WindowSize, label: string): void {
  const at = `${label} in ${width}x${height}`;
  expect(scene.plates(), `${at}: plates`).toHaveLength(1);
  for (const plate of scene.plates()) {
    const { left, right, top, bottom } = plate.edges;
    const { settings } = buttonLayout(width, height);
    const sign = metroSignPlace(width, height);
    expect(top, `${at}: under the clock`).toBeGreaterThanOrEqual(scene.clock()?.edges.bottom ?? Number.POSITIVE_INFINITY);
    expect(top, `${at}: under the sign`).toBeGreaterThanOrEqual(sign.y + SIGN_LINE_HEIGHT * sign.fontSize + 2 * SIGN_PADDING - TOLERANCE);
    expect(top, `${at}: at the top`).toBeLessThanOrEqual(TOP_SHARE * height);
    expect(bottom, `${at}: bottom edge in the window`).toBeLessThanOrEqual(height);
    expect(left, `${at}: beside the settings button`).toBeGreaterThanOrEqual(settings.x + settings.radius);
    expect(right, `${at}: right edge in the window`).toBeLessThanOrEqual(width);
    expect(Math.abs((left + right) / 2 - width / 2), `${at}: from the middle`).toBeLessThanOrEqual(TOLERANCE);
    expect(plate.fontSize, `${at}: font size`).toBeGreaterThanOrEqual(MIN_FONT_SIZE);
    expect(plate.interactive, `${at}: takes a tap`).toBe(false);
  }
}

beforeEach(() => {
  device('en');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the notification', () => {
  it('stays for five real seconds (TECH-134 AC1)', () => {
    const scene = new FakeClockScene(IPAD_LANDSCAPE);
    showNotice('comeCloser');
    scene.run(FRAME_MS);
    expect(scene.plateWords(), 'at first').toEqual([WORDS.en.comeCloser]);

    scene.run(4_700);
    expect(scene.plateWords(), 'just before the end').toEqual([WORDS.en.comeCloser]);

    scene.run(400);
    expect(scene.plateWords(), 'after five seconds').toEqual([]);
  });

  it('gives way to a newer one, and the same one again starts anew (TECH-134 AC1)', () => {
    for (const second of ['getUp', 'comeCloser'] as const) {
      const scene = new FakeClockScene(IPAD_LANDSCAPE);
      showNotice('comeCloser');
      scene.run(3_000);
      showNotice(second);
      scene.run(3_000);
      expect(scene.plateWords(), `${second}: three seconds after the second one`).toEqual([WORDS.en[second]]);

      scene.run(2_200);
      expect(scene.plateWords(), `${second}: five seconds after the second one`).toEqual([]);
    }
  });

  it('is whole at the top of every window, and lets a tap through (TECH-134 AC2)', () => {
    for (const language of LANGUAGES) {
      device(language);
      const scene = new FakeClockScene(IPAD_LANDSCAPE);
      for (const notice of NOTICES) {
        showNotice(notice);
        for (const size of WINDOWS) {
          scene.resize(size);
          expectAtTheTop(scene, size, `${language} ${notice}`);
        }
      }
    }
  });

  it('opens whole at the top of a window that never changed (TECH-134 AC2)', () => {
    for (const size of WINDOWS) {
      const scene = new FakeClockScene(size);
      showNotice('noTraining');
      scene.run(FRAME_MS);
      expectAtTheTop(scene, size, 'noTraining');
    }
  });

  it('is gone as soon as a screen hides it (TECH-134 AC3)', () => {
    const scene = new FakeClockScene(IPAD_LANDSCAPE);
    showNotice('comeCloser');
    scene.run(FRAME_MS);
    expect(scene.plateWords(), 'before').toEqual([WORDS.en.comeCloser]);

    hideNotice();
    scene.run(FRAME_MS);
    expect(scene.plateWords(), 'after').toEqual([]);
  });

  it('has its words in all four languages (TECH-134 AC12)', () => {
    for (const language of LANGUAGES) {
      const notices = TEXTS[language].notices;
      expect(Object.fromEntries(Object.entries(notices).filter(([key]) => key in WORDS[language])), language).toEqual(WORDS[language]);
      expect(Object.keys(notices).filter((key) => !(key in WORDS[language]) && key !== 'waterEmpty' && key !== 'dehydrated'), language).toEqual([]);
      for (const key of ['waterEmpty', 'dehydrated']) {
        if (key in notices) expect(Reflect.get(notices, key), `${language} ${key}`).toEqual(expect.stringMatching(/\S/u));
      }
    }
  });

  it('speaks the chosen language, also one chosen after the start (TECH-134 AC12)', () => {
    const scene = new FakeClockScene(IPAD_LANDSCAPE);
    for (const language of LANGUAGES) {
      saveLanguage(language);
      for (const notice of NOTICES) {
        showNotice(notice);
        scene.run(FRAME_MS);
        expect(scene.plateWords(), `${language} ${notice}`).toEqual([WORDS[language][notice]]);
      }
    }
  });
});
});

describe('rooms', () => {
type HandName = Parameters<typeof handPlace>[0];

const FRAME_MS = 20;
// longer than a door takes to open, also after a knock
const DOOR_TIME_MS = 3_000;
const STEP_MS = 100;
const MAX_STEPS = 400;
// longer than the ride of the first train
const RIDE_MS = 90_000;
const MOVES: readonly ButtonName[] = ['left', 'right', 'up'];

function handOf(game: FakeGame, part: HandName): { readonly x: number; readonly y: number } {
  return game.handAt(part);
}

function isHandShown(game: FakeGame, part: HandName): boolean {
  const { x, y } = handOf(game, part);
  return game.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
}

// until the hand of the thing shows
function walkToHand(game: FakeGame, end: End, part: HandName): void {
  for (let step = 0; step < MAX_STEPS && !isHandShown(game, part); step += 1) {
    game.holdButton(end, STEP_MS);
  }
  expect(isHandShown(game, part), `the hand on ${part}`).toBe(true);
}

// below the hand
function tapDoorPicture(game: FakeGame, end: End): void {
  const { left, top, width, height } = game.doorAt(end);
  game.tap({ x: left + width / 2, y: top + 0.95 * height });
}

function expectOnly(notice: Notice, label: string): void {
  expect([...new Set(shownNotices())], label).toEqual([notice]);
}

function expectRefused(game: FakeGame, notice: Notice, taps: Readonly<Record<string, () => void>>): void {
  for (const [label, tap] of Object.entries(taps)) {
    clearLog();
    tap();
    game.run(DOOR_TIME_MS, STEP_MS);
    expectOnly(notice, label);
    expect(game.opened, `${label}: rooms opened`).toEqual([]);
  }
}

function pressMove(game: FakeGame, name: ButtonName): void {
  game.holdButton(name, 2 * FRAME_MS);
}

// a fake rectangle keeps no size, so the test finds it by its middle
function tapMenu(game: FakeGame, { x, y, width, height }: Box): void {
  const target = game
    .shown()
    .filter(({ kind, interactive }) => kind === 'rectangle' && interactive)
    .filter((shown) => Math.hypot(shown.x - x - width / 2, shown.y - y - height / 2) <= TOLERANCE)
    .at(-1);
  expect(target, 'a box of the menu').toBeDefined();
  for (const { handler } of target?.listeners.filter(({ event }) => event === 'pointerdown') ?? []) {
    handler();
  }
}

function kitchen(kimonoOn: boolean): FakeGame {
  const game = new FakeGame({ room: 'kitchen', from: 'hall', kimonoOn });
  game.walk('right');
  return game;
}

function clubStreet(...when: Parameters<typeof clockAt>): FakeGame {
  const game = new FakeGame({ room: 'clubStreet', from: 'universityStreet', kimonoOn: true }, { clock: clockAt(...when) });
  game.approach('left');
  return game;
}

function lateInClub(): FakeGame {
  return new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true, late: true }, { clock: clockAt('tuesday', 11) });
}

function menuAtCounter(): FakeGame {
  const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', kimonoOn: true });
  walkToHand(game, 'right', 'counter');
  game.tap(handOf(game, 'counter'));
  return game;
}

beforeEach(clearLog);

describe('the notification of a room', () => {
  it('goes away with the room (TECH-134 AC3)', () => {
    const game = kitchen(true);
    game.tapHand('right');
    showNotice('comeCloser');
    expect(noticeNow(), 'while the door opens').toBe('comeCloser');

    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened').toEqual(['corridor']);
    expect(noticeNow(), 'in the next room').toBeUndefined();
  });

  it('goes away when the settings button opens the character screen (TECH-134 AC3)', () => {
    const game = kitchen(true);
    showNotice('comeCloser');
    expect(noticeNow(), 'in the room').toBe('comeCloser');

    game.tap(buttonLayout(game.window.width, game.window.height).settings);
    // the fake game opens no other screen, so the test ends this one
    const leaving: readonly (() => void)[] = Reflect.get(game, 'shutdownListeners');
    for (const handler of leaving) {
      handler();
    }
    expect(noticeNow(), 'on the character screen').toBeUndefined();
  });

  it('names the kimono at the closed door out of the flat (TECH-134 AC4)', () => {
    const game = kitchen(false);
    expectRefused(game, 'outdoorClothes', { 'the hand': () => game.tapHand('right') });
  });

  it('names the kimono after a tap on the door itself (TECH-134 AC4)', () => {
    const game = kitchen(false);
    expectRefused(game, 'outdoorClothes', { 'the door': () => tapDoorPicture(game, 'right') });
  });

  it('says at the club that there is no training (TECH-134 AC5)', () => {
    const game = clubStreet('wednesday', 9);
    expectRefused(game, 'noTraining', { 'the hand': () => game.tapHand('left'), 'the door': () => tapDoorPicture(game, 'left') });
    expect(game.sounds, 'knocks').toEqual([]);
  });

  it('says it from the first minute after a training day (TECH-134 AC5)', () => {
    const game = clubStreet('friday', 0);
    expectRefused(game, 'noTraining', { 'the hand': () => game.tapHand('left') });
  });

  it('names the push-ups at the door out of the club (TECH-134 AC6)', () => {
    const game = lateInClub();
    game.walk('right');
    expectRefused(game, 'doPushUps', { 'the hand': () => game.tapHand('right'), 'the door': () => tapDoorPicture(game, 'right') });
  });

  it('names the push-ups at the arrows and the jump button only from the first push-up on (TECH-134 AC6)', () => {
    const game = lateInClub();
    for (const name of MOVES) {
      pressMove(game, name);
    }
    expect(shownNotices(), 'before the first push-up').toEqual([]);

    game.run(DOOR_TIME_MS);
    game.tapPushUp();
    game.run(FRAME_MS);
    for (const name of MOVES) {
      clearLog();
      pressMove(game, name);
      expectOnly('doPushUps', name);
    }
  });

  it('tells a lying character to get up (TECH-134 AC7)', () => {
    const game = new FakeGame({ room: 'bedroom' });
    walkToHand(game, 'left', 'bed');
    game.tap(handOf(game, 'bed'));
    for (const name of MOVES) {
      clearLog();
      pressMove(game, name);
      expectOnly('getUp', name);
    }
    expectRefused(game, 'getUp', { 'the door': () => tapDoorPicture(game, 'right') });
  });

  it('tells a sitting character to get up, and not after it got up (TECH-134 AC7)', () => {
    const game = new FakeGame({ room: 'hall', from: 'bedroom' });
    walkToHand(game, 'right', 'sofa');
    game.tap(handOf(game, 'sofa'));
    expectRefused(game, 'getUp', { 'the right door': () => tapDoorPicture(game, 'right'), 'the jump button': () => pressMove(game, 'up') });

    game.tap(handOf(game, 'sofa'));
    clearLog();
    pressMove(game, 'up');
    expect(shownNotices(), 'after it got up').toEqual([]);
  });

  it('calls the character closer to a door (TECH-134 AC8)', () => {
    const game = new FakeGame({ room: 'hall', from: 'bedroom' });
    expectRefused(game, 'comeCloser', { 'the far door': () => tapDoorPicture(game, 'right') });
  });

  it('says that the train still moves, until its doors open (TECH-134 AC8)', () => {
    const clock = clockAt('tuesday', 9);
    const game = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true }, { clock });
    const tapDoors = (): void => game.tap(handOf(game, 'trainDoor'));
    expectRefused(game, 'trainMoving', { 'the closed doors': tapDoors });

    clearLog();
    clock.run(RIDE_MS);
    game.run(FRAME_MS);
    tapDoors();
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'after the ride').toEqual(['stationSquare']);
    expect(shownNotices(), 'after the ride').toEqual([]);
  });

  it('asks for a dish at an order without one (TECH-134 AC9)', () => {
    const game = menuAtCounter();
    const { order } = menuLayout(game.window.width, game.window.height);
    tapMenu(game, order);
    expectOnly('chooseDish', 'an empty order');
  });

  it('asks for a dish again after the only one is put back, and not for a full order (TECH-134 AC9, AC13)', () => {
    const game = menuAtCounter();
    const { order, dishes } = menuLayout(game.window.width, game.window.height);
    tapMenu(game, dishes.cola);
    tapMenu(game, dishes.cola);
    tapMenu(game, order);
    expectOnly('chooseDish', 'the dish put back');

    clearLog();
    tapMenu(game, dishes.cola);
    tapMenu(game, order);
    game.run(FRAME_MS);
    expect(shownNotices(), 'an order with a dish').toEqual([]);
    expect(
      game.texts().some((words) => words.endsWith('· 10')),
      'the dish is being cooked',
    ).toBe(true);
  });

  it('shows for nothing that is allowed, only for the refused door (TECH-134 AC13)', () => {
    const free = kitchen(true);
    for (const name of MOVES) {
      pressMove(free, name);
    }
    free.walk('right');
    free.tapHand('right');
    free.run(STEP_MS);
    free.tapHand('right');
    free.run(DOOR_TIME_MS);
    expect(free.opened, 'rooms opened in the kimono').toEqual(['corridor']);

    const barred = kitchen(false);
    barred.tap(buttonLayout(barred.window.width, barred.window.height).up);
    expect(shownNotices(), 'before the refused tap').toEqual([]);
    barred.tapHand('right');
    expectOnly('outdoorClothes', 'the refused tap');
  });
});
});
