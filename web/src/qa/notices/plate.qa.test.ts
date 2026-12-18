import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Language, LANGUAGES, saveLanguage } from '../../language';
import { hideNotice, type Notice, showNotice } from '../../notices';
import { metroSignPlace } from '../../scenes/metro-rooms';
import { buttonLayout } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { FakeClockScene, type WindowSize } from './fake-clock-scene';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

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
  },
  ru: {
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
  },
  uk: {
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
  },
  en: {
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
