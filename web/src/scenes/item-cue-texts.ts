import type { Language } from '../language';

export const ITEM_CUE_TEXTS: Readonly<Record<Language, { readonly take: string; readonly giveBack: string; readonly wear: string; readonly remove: string; readonly kimono: string; readonly schoolUniform: string }>> = {
  ka: { take: 'აღება', giveBack: 'დაბრუნება', wear: 'ჩაცმა', remove: 'გახდა', kimono: 'კიმონო', schoolUniform: 'სკოლის ფორმა' },
  ru: { take: 'Взять', giveBack: 'Вернуть', wear: 'Надеть', remove: 'Снять', kimono: 'Кимоно', schoolUniform: 'Школьная форма' },
  uk: { take: 'Взяти', giveBack: 'Повернути', wear: 'Одягнути', remove: 'Зняти', kimono: 'Кімоно', schoolUniform: 'Шкільна форма' },
  en: { take: 'Take', giveBack: 'Return', wear: 'Wear', remove: 'Remove', kimono: 'Kimono', schoolUniform: 'School uniform' },
};

export const AUTHORITY_UNAVAILABLE: Readonly<Record<Language, string>> = {
  ka: 'თამაში ჯერ მზად არ არის. შენახული ნივთები არ შეცვლილა.',
  ru: 'Игра пока не готова. Сохранённые вещи не изменились.',
  uk: 'Гра ще не готова. Збережені речі не змінилися.',
  en: 'The game is not ready. Your saved belongings have not changed.',
};
