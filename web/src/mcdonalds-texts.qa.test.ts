import { describe, expect, it } from 'vitest';

import { TEXTS } from './texts';

const WORDS = {
  ka: {
    dishes: {
      burger: 'ბურგერი',
      fries: 'კარტოფილი ფრი',
      nuggets: 'ნაგეთსები',
      cola: 'კოლა',
      iceCream: 'ნაყინი',
      applePie: 'ვაშლის ღვეზელი',
    },
    order: 'შეკვეთა',
    cooking: 'შეკვეთა მზადდება',
    enjoy: 'გემრიელად მიირთვით!',
  },
  ru: {
    dishes: {
      burger: 'Бургер',
      fries: 'Картошка фри',
      nuggets: 'Наггетсы',
      cola: 'Кола',
      iceCream: 'Мороженое',
      applePie: 'Яблочный пирожок',
    },
    order: 'Заказать',
    cooking: 'Заказ готовится',
    enjoy: 'Приятного аппетита!',
  },
  uk: {
    dishes: {
      burger: 'Бургер',
      fries: 'Картопля фрі',
      nuggets: 'Нагетси',
      cola: 'Кола',
      iceCream: 'Морозиво',
      applePie: 'Яблучний пиріжок',
    },
    order: 'Замовити',
    cooking: 'Замовлення готується',
    enjoy: 'Смачного!',
  },
  en: {
    dishes: {
      burger: 'Burger',
      fries: 'French fries',
      nuggets: 'Nuggets',
      cola: 'Cola',
      iceCream: 'Ice cream',
      applePie: 'Apple pie',
    },
    order: 'Order',
    cooking: 'Your order is cooking',
    enjoy: 'Enjoy your meal!',
  },
};

describe("the words of McDonald's", () => {
  for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
    it(`are all there in "${language}" (TECH-132 AC8)`, () => {
      expect(TEXTS[language].mcdonalds).toEqual(WORDS[language]);
    });
  }
});
