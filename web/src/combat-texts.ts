import type { Language } from './language';
import type { CombatMove, CombatPosition, CombatResult } from './meet/gameplay';

export type CombatTexts = Readonly<{
  attack: string; defense: string; hold: string; incoming: string; ready: string;
  busy: string; kimono: string; target: string; unavailable: string;
  moves: Readonly<Record<CombatMove, string>>;
  results: Readonly<Record<CombatResult, string>>;
  // the notices of an empty attack list and of a defense with no incoming attack in a position
  noAttack: string; waitAttack: string;
  // the captions of a chain: a position reached, a reversal to the top, a submission won and lost, an attack blocked on the ground
  positions: Readonly<Record<CombatPosition, string>>;
  reversal: string; submissionWon: string; submissionLost: string; blocked: string;
}>;

export const COMBAT_TEXTS: Readonly<Record<Language, CombatTexts>> = {
  en: {
    attack: 'Attack', defense: 'Defense', hold: 'Hold to choose · tap to use', incoming: 'Incoming attack — defend!',
    ready: 'Ready', busy: 'Finish the current activity first.', kimono: 'Wear your kimono before BJJ combat.',
    target: 'Come closer to an available player.', unavailable: 'Connection unavailable. Combat has stopped.',
    moves: { 'double-leg': 'Double-leg takedown', 'single-leg': 'Single-leg takedown', 'body-lock': 'Body-lock takedown',
      sprawl: 'Sprawl', frame: 'Frame', 'hip-escape': 'Hip escape', 'closed-guard': 'Closed guard', 'knee-cut': 'Knee-cut pass', mount: 'Mount', toreando: 'Toreando pass', armbar: 'Armbar',
      triangle: 'Triangle choke', 'scissor-sweep': 'Scissor sweep', americana: 'Americana', kimura: 'Kimura', 'collar-choke': 'Cross-collar choke',
      'technical-stand-up': 'Technical stand-up', 'knee-shield': 'Knee shield', posture: 'Posture up', base: 'Post and base', 'elbow-tuck': 'Elbow tuck',
      bridge: 'Bridge (upa)' },
    results: { won: 'Successful takedown', lost: 'Partner takes control', defended: 'Attack stopped', escaped: 'Safe separation',
      draw: 'Balanced exchange', cancelled: 'Exchange cancelled', practice: 'Solo practice' },
    noAttack: 'No attack from here. Defend against your partner.', waitAttack: "Wait for your partner's attack to defend.",
    positions: { down: 'Partner is down', guard: 'Guard', 'side-control': 'Side control', mount: 'Mount' },
    reversal: 'Reversal — you are on top', submissionWon: 'Submission — your partner taps', submissionLost: 'You tap — submission', blocked: 'Attack blocked',
  },
  ru: {
    attack: 'Нападение', defense: 'Защита', hold: 'Удерживай: выбор · нажми: приём', incoming: 'Атака соперника — защищайся!',
    ready: 'Готово', busy: 'Сначала закончи текущее действие.', kimono: 'Для борьбы BJJ надень кимоно.',
    target: 'Подойди к свободному игроку.', unavailable: 'Нет соединения. Борьба остановлена.',
    moves: { 'double-leg': 'Проход в две ноги', 'single-leg': 'Проход в одну ногу', 'body-lock': 'Перевод захватом корпуса',
      sprawl: 'Спроул', frame: 'Защита предплечьями', 'hip-escape': 'Уход бёдрами', 'closed-guard': 'Закрытый гард', 'knee-cut': 'Проход коленом', mount: 'Маунт', toreando: 'Проход тореадор', armbar: 'Рычаг локтя',
      triangle: 'Треугольник', 'scissor-sweep': 'Свип ножницы', americana: 'Американа', kimura: 'Кимура', 'collar-choke': 'Удушение крест-накрест',
      'technical-stand-up': 'Техничный подъём', 'knee-shield': 'Щит коленом', posture: 'Выпрямиться', base: 'Упор и баланс', 'elbow-tuck': 'Прижать локти',
      bridge: 'Мост (упа)' },
    results: { won: 'Успешный перевод', lost: 'Партнёр получил контроль', defended: 'Атака остановлена', escaped: 'Безопасный выход',
      draw: 'Равный обмен', cancelled: 'Борьба отменена', practice: 'Самостоятельная практика' },
    noAttack: 'Отсюда нет атаки. Защищайся от партнёра.', waitAttack: 'Дождись атаки партнёра, чтобы защититься.',
    positions: { down: 'Соперник внизу', guard: 'Гард', 'side-control': 'Боковой контроль', mount: 'Маунт' },
    reversal: 'Переворот — ты сверху', submissionWon: 'Сабмишн — партнёр сдаётся', submissionLost: 'Ты сдаёшься — сабмишн', blocked: 'Атака заблокирована',
  },
  uk: {
    attack: 'Напад', defense: 'Захист', hold: 'Утримуй: вибір · натисни: прийом', incoming: 'Атака суперника — захищайся!',
    ready: 'Готово', busy: 'Спочатку заверши поточну дію.', kimono: 'Для боротьби BJJ одягни кімоно.',
    target: 'Підійди до вільного гравця.', unavailable: 'Немає з’єднання. Боротьбу зупинено.',
    moves: { 'double-leg': 'Прохід у дві ноги', 'single-leg': 'Прохід в одну ногу', 'body-lock': 'Переведення захватом тулуба',
      sprawl: 'Спроул', frame: 'Захист передпліччями', 'hip-escape': 'Відхід стегнами', 'closed-guard': 'Закритий гард', 'knee-cut': 'Прохід коліном', mount: 'Маунт', toreando: 'Прохід тореадор', armbar: 'Важіль ліктя',
      triangle: 'Трикутник', 'scissor-sweep': 'Свіп ножиці', americana: 'Американа', kimura: 'Кімура', 'collar-choke': 'Удушення навхрест',
      'technical-stand-up': 'Технічний підйом', 'knee-shield': 'Щит коліном', posture: 'Випрямитися', base: 'Упор і баланс', 'elbow-tuck': 'Притиснути лікті',
      bridge: 'Міст (упа)' },
    results: { won: 'Успішне переведення', lost: 'Партнер отримав контроль', defended: 'Атаку зупинено', escaped: 'Безпечний вихід',
      draw: 'Рівний обмін', cancelled: 'Боротьбу скасовано', practice: 'Самостійна практика' },
    noAttack: 'Звідси немає атаки. Захищайся від партнера.', waitAttack: 'Зачекай на атаку партнера, щоб захиститися.',
    positions: { down: 'Суперник унизу', guard: 'Гард', 'side-control': 'Боковий контроль', mount: 'Маунт' },
    reversal: 'Переворот — ти зверху', submissionWon: 'Сабмішн — партнер здається', submissionLost: 'Ти здаєшся — сабмішн', blocked: 'Атаку заблоковано',
  },
  ka: {
    attack: 'შეტევა', defense: 'დაცვა', hold: 'გეჭიროს: არჩევა · შეეხე: ილეთი', incoming: 'მეტოქე გიტევს — დაიცავი თავი!',
    ready: 'მზადაა', busy: 'ჯერ მიმდინარე მოქმედება დაასრულე.', kimono: 'BJJ ჭიდაობისთვის კიმონო ჩაიცვი.',
    target: 'თავისუფალ მოთამაშეს მიუახლოვდი.', unavailable: 'კავშირი მიუწვდომელია. ჭიდაობა შეჩერდა.',
    moves: { 'double-leg': 'ორ ფეხში შესვლა', 'single-leg': 'ერთ ფეხში შესვლა', 'body-lock': 'კორპუსის ჩავლებით გადაყვანა',
      sprawl: 'სპროლი', frame: 'წინამხრებით დაცვა', 'hip-escape': 'თეძოს გაწევა', 'closed-guard': 'დახურული გარდი', 'knee-cut': 'მუხლით გავლა', mount: 'მაუნთი', toreando: 'ტორეადორის გავლა', armbar: 'იდაყვის ბერკეტი',
      triangle: 'სამკუთხედი', 'scissor-sweep': 'მაკრატლის სვიპი', americana: 'ამერიკანა', kimura: 'კიმურა', 'collar-choke': 'ჯვარედინი დახრჩობა საყელოთი',
      'technical-stand-up': 'ტექნიკური წამოდგომა', 'knee-shield': 'მუხლის ფარი', posture: 'გასწორება', base: 'საყრდენი და ბალანსი', 'elbow-tuck': 'იდაყვების მიკვრა',
      bridge: 'ხიდი (უპა)' },
    results: { won: 'წარმატებული გადაყვანა', lost: 'პარტნიორმა კონტროლი მოიპოვა', defended: 'შეტევა შეჩერდა', escaped: 'უსაფრთხო დაშორება',
      draw: 'თანაბარი გაცვლა', cancelled: 'ჭიდაობა გაუქმდა', practice: 'სოლო ვარჯიში' },
    noAttack: 'აქედან შეტევა არ არის. პარტნიორისგან თავი დაიცავი.', waitAttack: 'დაელოდე პარტნიორის შეტევას, რომ თავი დაიცვა.',
    positions: { down: 'მეტოქე დაბლაა', guard: 'გარდი', 'side-control': 'გვერდითი კონტროლი', mount: 'მაუნთი' },
    reversal: 'გადაბრუნება — შენ ზემოთ ხარ', submissionWon: 'მტკივნეული — პარტნიორი ნებდება', submissionLost: 'ნებდები — მტკივნეული', blocked: 'შეტევა დაბლოკილია',
  },
};
