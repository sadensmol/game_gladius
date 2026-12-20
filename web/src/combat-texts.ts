import type { Language } from './language';
import type { CombatMove, CombatResult } from './meet/gameplay';

type CombatTexts = Readonly<{
  attack: string; defense: string; hold: string; incoming: string; ready: string;
  busy: string; kimono: string; target: string; unavailable: string;
  moves: Readonly<Record<CombatMove, string>>;
  results: Readonly<Record<CombatResult, string>>;
}>;

export const COMBAT_TEXTS: Readonly<Record<Language, CombatTexts>> = {
  en: {
    attack: 'Attack', defense: 'Defense', hold: 'Hold to choose · tap to use', incoming: 'Incoming attack — defend!',
    ready: 'Ready', busy: 'Finish the current activity first.', kimono: 'Wear your kimono before BJJ combat.',
    target: 'Come closer to an available player.', unavailable: 'Connection unavailable. Combat has stopped.',
    moves: { 'double-leg': 'Double-leg takedown', 'single-leg': 'Single-leg takedown', 'body-lock': 'Body-lock takedown',
      sprawl: 'Sprawl', frame: 'Frame', 'hip-escape': 'Hip escape' },
    results: { won: 'Successful takedown', lost: 'Partner takes control', defended: 'Attack stopped', escaped: 'Safe separation',
      draw: 'Balanced exchange', cancelled: 'Exchange cancelled', practice: 'Solo practice' },
  },
  ru: {
    attack: 'Нападение', defense: 'Защита', hold: 'Удерживай: выбор · нажми: приём', incoming: 'Атака соперника — защищайся!',
    ready: 'Готово', busy: 'Сначала закончи текущее действие.', kimono: 'Для борьбы BJJ надень кимоно.',
    target: 'Подойди к свободному игроку.', unavailable: 'Нет соединения. Борьба остановлена.',
    moves: { 'double-leg': 'Проход в две ноги', 'single-leg': 'Проход в одну ногу', 'body-lock': 'Перевод захватом корпуса',
      sprawl: 'Спроул', frame: 'Защита предплечьями', 'hip-escape': 'Уход бёдрами' },
    results: { won: 'Успешный перевод', lost: 'Партнёр получил контроль', defended: 'Атака остановлена', escaped: 'Безопасный выход',
      draw: 'Равный обмен', cancelled: 'Борьба отменена', practice: 'Самостоятельная практика' },
  },
  uk: {
    attack: 'Напад', defense: 'Захист', hold: 'Утримуй: вибір · натисни: прийом', incoming: 'Атака суперника — захищайся!',
    ready: 'Готово', busy: 'Спочатку заверши поточну дію.', kimono: 'Для боротьби BJJ одягни кімоно.',
    target: 'Підійди до вільного гравця.', unavailable: 'Немає з’єднання. Боротьбу зупинено.',
    moves: { 'double-leg': 'Прохід у дві ноги', 'single-leg': 'Прохід в одну ногу', 'body-lock': 'Переведення захватом тулуба',
      sprawl: 'Спроул', frame: 'Захист передпліччями', 'hip-escape': 'Відхід стегнами' },
    results: { won: 'Успішне переведення', lost: 'Партнер отримав контроль', defended: 'Атаку зупинено', escaped: 'Безпечний вихід',
      draw: 'Рівний обмін', cancelled: 'Боротьбу скасовано', practice: 'Самостійна практика' },
  },
  ka: {
    attack: 'შეტევა', defense: 'დაცვა', hold: 'გეჭიროს: არჩევა · შეეხე: ილეთი', incoming: 'მეტოქე გიტევს — დაიცავი თავი!',
    ready: 'მზადაა', busy: 'ჯერ მიმდინარე მოქმედება დაასრულე.', kimono: 'BJJ ჭიდაობისთვის კიმონო ჩაიცვი.',
    target: 'თავისუფალ მოთამაშეს მიუახლოვდი.', unavailable: 'კავშირი მიუწვდომელია. ჭიდაობა შეჩერდა.',
    moves: { 'double-leg': 'ორ ფეხში შესვლა', 'single-leg': 'ერთ ფეხში შესვლა', 'body-lock': 'კორპუსის ჩავლებით გადაყვანა',
      sprawl: 'სპროლი', frame: 'წინამხრებით დაცვა', 'hip-escape': 'თეძოს გაწევა' },
    results: { won: 'წარმატებული გადაყვანა', lost: 'პარტნიორმა კონტროლი მოიპოვა', defended: 'შეტევა შეჩერდა', escaped: 'უსაფრთხო დაშორება',
      draw: 'თანაბარი გაცვლა', cancelled: 'ჭიდაობა გაუქმდა', practice: 'სოლო ვარჯიში' },
  },
};
