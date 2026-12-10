import type * as Phaser from 'phaser';

import type { Weekday } from './game-clock';
import type { Language } from './language';

export type Texts = {
  readonly languageName: string;
  readonly subtitle: string;
  readonly pageTitle: string;
  readonly nameQuestion: string;
  readonly ageQuestion: string;
  readonly beltQuestion: string;
  readonly floorQuestion: string;
  readonly petQuestion: string;
  readonly kimonoQuestion: string;
  readonly petNameQuestion: string;
  readonly ready: string;
  readonly weekdays: Readonly<Record<Weekday, string>>;
  readonly training: string;
};

export const TEXTS: Readonly<Record<Language, Texts>> = {
  ka: {
    languageName: 'ქართული',
    subtitle: 'BJJ ვარჯიში და სწავლება',
    pageTitle: 'Gladius — BJJ ვარჯიში',
    nameQuestion: 'რა გქვია?',
    ageQuestion: 'რამდენი წლის ხარ?',
    beltQuestion: 'რომელი ქამარი?',
    floorQuestion: 'რომელი სართული?',
    petQuestion: 'რომელი ცხოველი?',
    kimonoQuestion: 'რომელი კიმონო?',
    petNameQuestion: 'რა ჰქვია შენს ცხოველს?',
    ready: 'მზადაა',
    weekdays: {
      monday: 'ორშაბათი',
      tuesday: 'სამშაბათი',
      wednesday: 'ოთხშაბათი',
      thursday: 'ხუთშაბათი',
      friday: 'პარასკევი',
      saturday: 'შაბათი',
      sunday: 'კვირა',
    },
    training: 'ვარჯიში',
  },
  ru: {
    languageName: 'Русский',
    subtitle: 'Тренировки и обучение BJJ',
    pageTitle: 'Gladius — тренировки BJJ',
    nameQuestion: 'Как зовут?',
    ageQuestion: 'Сколько лет?',
    beltQuestion: 'Какой пояс?',
    floorQuestion: 'Какой этаж?',
    petQuestion: 'Какое животное?',
    kimonoQuestion: 'Какое кимоно?',
    petNameQuestion: 'Как зовут питомца?',
    ready: 'Готово',
    weekdays: {
      monday: 'Понедельник',
      tuesday: 'Вторник',
      wednesday: 'Среда',
      thursday: 'Четверг',
      friday: 'Пятница',
      saturday: 'Суббота',
      sunday: 'Воскресенье',
    },
    training: 'Тренировка',
  },
  uk: {
    languageName: 'Українська',
    subtitle: 'Тренування та навчання BJJ',
    pageTitle: 'Gladius — тренування BJJ',
    nameQuestion: 'Як звати?',
    ageQuestion: 'Скільки років?',
    beltQuestion: 'Який пояс?',
    floorQuestion: 'Який поверх?',
    petQuestion: 'Яка тварина?',
    kimonoQuestion: 'Яке кімоно?',
    petNameQuestion: 'Як звати улюбленця?',
    ready: 'Готово',
    weekdays: {
      monday: 'Понеділок',
      tuesday: 'Вівторок',
      wednesday: 'Середа',
      thursday: 'Четвер',
      friday: "П'ятниця",
      saturday: 'Субота',
      sunday: 'Неділя',
    },
    training: 'Тренування',
  },
  en: {
    languageName: 'English',
    subtitle: 'BJJ training and teaching',
    pageTitle: 'Gladius — BJJ training',
    nameQuestion: 'What is your name?',
    ageQuestion: 'How old are you?',
    beltQuestion: 'Which belt?',
    floorQuestion: 'Which floor?',
    petQuestion: 'Which pet?',
    kimonoQuestion: 'Which kimono?',
    petNameQuestion: "What is your pet's name?",
    ready: 'Done',
    weekdays: {
      monday: 'Monday',
      tuesday: 'Tuesday',
      wednesday: 'Wednesday',
      thursday: 'Thursday',
      friday: 'Friday',
      saturday: 'Saturday',
      sunday: 'Sunday',
    },
    training: 'Training',
  },
};

export function showPageLanguage(language: Language): void {
  document.documentElement.lang = language;
  document.title = TEXTS[language].pageTitle;
}

// a translation can be longer than the place its screen gives it, so the font shrinks until the text fits
export function fitTextWidth(text: Phaser.GameObjects.Text, fontSize: number, maxWidth: number): void {
  text.setFontSize(`${fontSize}px`);
  if (text.width > maxWidth) {
    text.setFontSize(`${(fontSize * maxWidth) / text.width}px`);
  }
}
