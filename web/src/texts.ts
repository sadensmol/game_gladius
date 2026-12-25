import type * as Phaser from 'phaser';
import { COMBAT_TEXTS } from './combat-texts';

import type { BjjMove } from './bjj-training';
import type { Gender } from './character';
import type { Weekday } from './game-clock';
import type { Language } from './language';
import type { Dish } from './mcdonalds-order';
import type { Station } from './metro';
import type { Notice } from './notices';
import type { SchoolArea } from './school-day';
import { SCHOOL_LOOP_TEXTS } from './school-texts';
import type { ItemPart } from './scenes/storage';
import type { ShopSku } from './scenes/shop';

export type ShopTexts = {
  readonly name: string;
  readonly title: string;
  readonly take: string;
  readonly buy: string;
  readonly return: string;
  readonly close: string;
  readonly unavailable: string;
  readonly items: Readonly<Record<ShopSku, string>>;
};

export type InventoryTexts = {
  readonly title: string;
  readonly empty: string;
  readonly eat: string;
  readonly cook: string;
  readonly washHands: string;
  readonly dry: string;
  readonly brush: string;
  readonly drink: string;
  readonly refill: string;
  readonly remainingSips: string;
  readonly freeHandsHint: string;
  readonly items: Readonly<Record<ItemPart, string>>;
};

export type HydrationTexts = {
  readonly progress: string;
  readonly reminder: string;
  readonly recovering: string;
  readonly minutes: string;
};

export type McDonaldsTexts = {
  readonly dishes: Readonly<Record<Dish, string>>;
  readonly order: string;
  readonly cooking: string;
  readonly enjoy: string;
  readonly takeaway: string;
};

export type BjjTexts = {
  readonly practice: string;
  readonly replay: string;
  readonly close: string;
  readonly moves: Readonly<Record<BjjMove, string>>;
  readonly watch: string;
  readonly turn: string;
  readonly retry: string;
  readonly success: string;
};

export type SchoolActivityTexts = {
  readonly title: string;
  readonly question: string;
  readonly answers: readonly [string, string, string];
  readonly feedback: readonly [string, string, string];
};

type SchoolLoopTexts = {
  readonly activities: readonly [SchoolActivityTexts, SchoolActivityTexts, SchoolActivityTexts, SchoolActivityTexts, SchoolActivityTexts];
  readonly areas: Readonly<Record<SchoolArea, string>>;
  readonly timetable: string;
  readonly break: string;
  readonly nextAt: string;
  readonly catchUp: string;
  readonly teacher: string;
  readonly continue: string;
  readonly tryAgain: string;
  readonly review: string;
  readonly takeSnack: string;
  readonly sit: string;
  readonly getUp: string;
  readonly washHands: string;
  readonly wrongClassroom: string;
};

export type SchoolTexts = SchoolLoopTexts & {
  readonly name: string;
  readonly arriveBy: string;
  readonly onTime: string;
  readonly late: string;
  readonly lessons: string;
  readonly lesson: string;
  readonly next: string;
  readonly complete: string;
  readonly wait: string;
};

export type Texts = {
  readonly online: {
    readonly title: string;
    readonly previous: string;
    readonly next: string;
    readonly refresh: string;
    readonly close: string;
    readonly loading: string;
    readonly unavailable: string;
    readonly empty: string;
    readonly player: string;
  };
  readonly gameSettings: string;
  readonly music: string;
  readonly soundEffects: string;
  readonly on: string;
  readonly off: string;
  readonly back: string;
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
  readonly homeStopQuestion: string;
  readonly ready: string;
  readonly weekdays: Readonly<Record<Weekday, string>>;
  readonly training: string;
  readonly train: string;
  readonly stations: Readonly<Record<Station, string>>;
  readonly mcdonalds: McDonaldsTexts;
  readonly bjj: BjjTexts;
  readonly school: SchoolTexts;
  readonly shop: ShopTexts;
  readonly trainerHello: string;
  // to a girl and to a boy
  readonly trainerLate: Readonly<Record<Gender, string>>;
  readonly trainerStart: string;
  readonly notices: Readonly<Record<Notice, string>>;
  readonly inventory: InventoryTexts;
  readonly phone: { readonly title: string; readonly use: string; readonly next: string };
  readonly hydration: HydrationTexts;
};

export const TEXTS: Readonly<Record<Language, Texts>> = {
  ka: {
    phone: { title: 'ტელეფონი', use: 'ტელეფონის გამოყენება', next: 'შემდეგი' },
    shop: { name: 'მაღაზია', title: 'ისანი', take: 'აღება', buy: 'ყიდვა', return: 'დაბრუნება', close: 'დახურვა', unavailable: 'ყიდვა და დაბრუნება ჯერ მიუწვდომელია.', items: { waterBottle: 'წყალი', apple: 'ვაშლი', cookies: 'ორცხობილა', soap: 'საპონი' } },
    online: { title: 'ონლაინ მოთამაშეები', previous: 'წინა', next: 'შემდეგი', refresh: 'განახლება', close: 'დახურვა', loading: 'იტვირთება…', unavailable: 'კავშირი მიუწვდომელია', empty: 'მოთამაშეები არ არიან', player: 'მოთამაშე' },
    inventory: { title: 'ინვენტარი', empty: 'ცარიელი', eat: 'ჭამა', cook: 'მომზადება', washHands: 'ხელების დაბანა', dry: 'გამშრალება', brush: 'კბილების გახეხვა', drink: 'დალევა', refill: 'შევსება', remainingSips: 'დარჩენილი ყლუპები', freeHandsHint: 'ხელების გასათავისუფლებლად კიდევ დააჭირე არჩეულ ნივთს.', items: { plate: 'თეფში', mug: 'ჭიქა', pasta: 'უმი მაკარონი', apple: 'ვაშლი', milk: 'რძე', cookies: 'ორცხობილა', jam: 'მურაბა', pie: 'ღვეზელი', cake: 'ნამცხვარი', cookedPasta: 'მოხარშული მაკარონი', soap: 'საპონი', shampoo: 'შამპუნი', towel: 'პირსახოცი', toothbrush: 'კბილის ჯაგრისი', waterBottle: 'წყლის ბოთლი', phone: 'ტელეფონი' } },
    hydration: { progress: 'წყალი', reminder: 'დალიე სამი ყლუპი ყოველ თორმეტ სავარჯიშო წუთში.', recovering: 'ცუდად ხარ. დაისვენე', minutes: 'წთ' },
    gameSettings: 'თამაშის პარამეტრები',
    music: 'მუსიკა',
    soundEffects: 'ხმოვანი ეფექტები',
    on: 'ჩართულია',
    off: 'გამორთულია',
    back: 'უკან',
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
    homeStopQuestion: 'რომელ გაჩერებაზე ცხოვრობ?',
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
    train: 'მატარებელი',
    stations: {
      varketili: 'ვარკეთილი',
      samgori: 'სამგორი',
      isani: 'ისანი',
      aragveli300: '300 არაგველი',
      avlabari: 'ავლაბარი',
      libertySquare: 'თავისუფლების მოედანი',
      rustaveli: 'რუსთაველი',
      marjanishvili: 'მარჯანიშვილი',
      stationSquare: 'სადგურის მოედანი',
      tsereteli: 'წერეთელი',
      technicalUniversity: 'ტექნიკური უნივერსიტეტი',
    },
    mcdonalds: {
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
      takeaway: 'თან წაღება',
    },
    bjj: {
      practice: 'ვარჯიში', replay: 'კიდევ მაჩვენე', close: 'დახურვა',
      moves: { frame: 'წინამხრებით დაცვა', 'hip-escape': 'თეძოს გაწევა', 'technical-stand-up': 'ტექნიკურად წამოდგომა', bridge: 'ხიდი', 'hip-switch': 'თეძოს შემობრუნება' },
      watch: 'უყურე სამ მოძრაობას.', turn: 'შენი ჯერია! გაიმეორე მოძრაობები თანმიმდევრობით.',
      retry: 'სცადე თავიდან, პირველი მოძრაობიდან.', success: 'ყოჩაღ! სამივე სწორად გაიმეორე!',
    },
    trainerHello: 'გამარჯობა! მოდი ვარჯიშზე!',
    school: { ...SCHOOL_LOOP_TEXTS.ka, name: 'სკოლა №98', arriveBy: 'მიდი 14:20-მდე', onTime: 'დროულად მოხვედი', late: 'დაიგვიანე', lessons: 'გაკვეთილები', lesson: 'გაკვეთილი', next: 'შემდეგი გაკვეთილი', complete: 'ხუთივე გაკვეთილი დასრულებულია', wait: 'გაკვეთილები იწყება 14:20-ზე. ჯერ მოიცადე.' },
    trainerLate: { girl: 'დაიგვიანე! ასი აჯიმანია გააკეთე!', boy: 'დაიგვიანე! ასი აჯიმანია გააკეთე!' },
    trainerStart: 'ვიწყებთ ვარჯიშს!',
    notices: {
      chooseShopItem: 'ჯერ ნივთი აირჩიე.',
      shopUnavailable: 'მაღაზიის მოქმედებები სერვერის განახლებას ელოდება. ინვენტარი არ შეცვლილა.',
      shopCloseFirst: 'ჯერ მაღაზიის კატალოგი დახურე.',
      waterReturnRefused: 'მაღაზიაში ნაყიდი წყლის დაბრუნება შეუძლებელია.',
      waterEmpty: 'ბოთლი ცარიელია. შეავსე სამზარეულოს ნიჟარასთან.',
      dehydrated: 'წყალი არ დალიე და ცუდად ხარ. ვარჯიშის სამ წუთს გამოტოვებ.',
      inventoryFull: 'ინვენტარი სავსეა. ჯერ ნივთი თავის ადგილზე დააბრუნე.',
      inventoryBusy: 'ჯერ დაასრულე ნივთის გამოყენება.',
      combatBusy: COMBAT_TEXTS.ka.busy, combatKimono: COMBAT_TEXTS.ka.kimono,
      combatTarget: COMBAT_TEXTS.ka.target, combatUnavailable: COMBAT_TEXTS.ka.unavailable,
      combatNoAttack: COMBAT_TEXTS.ka.noAttack, combatWaitAttack: COMBAT_TEXTS.ka.waitAttack,
      closePractice: 'ჯერ დახურე მოძრაობების ვარჯიში.',
      closePhone: 'ჯერ ტელეფონი დახურე.',
      schoolWait: 'გაკვეთილები იწყება 14:20-ზე. ჯერ მოიცადე.',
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
  },
  ru: {
    phone: { title: 'Телефон', use: 'Открыть телефон', next: 'Далее' },
    shop: { name: 'Магазин', title: 'Исани', take: 'Взять', buy: 'Купить', return: 'Вернуть', close: 'Закрыть', unavailable: 'Покупки и возвраты пока недоступны.', items: { waterBottle: 'Вода', apple: 'Яблоко', cookies: 'Печенье', soap: 'Мыло' } },
    online: { title: 'Игроки онлайн', previous: 'Назад', next: 'Далее', refresh: 'Обновить', close: 'Закрыть', loading: 'Загрузка…', unavailable: 'Нет соединения', empty: 'Игроков нет', player: 'Игрок' },
    inventory: { title: 'Инвентарь', empty: 'Пусто', eat: 'Есть', cook: 'Готовить', washHands: 'Вымыть руки', dry: 'Вытереться', brush: 'Почистить зубы', drink: 'Пить', refill: 'Наполнить', remainingSips: 'Осталось глотков', freeHandsHint: 'Нажми на выбранную вещь ещё раз, чтобы освободить руки.', items: { plate: 'Тарелка', mug: 'Кружка', pasta: 'Сырые макароны', apple: 'Яблоко', milk: 'Молоко', cookies: 'Печенье', jam: 'Варенье', pie: 'Пирог', cake: 'Торт', cookedPasta: 'Варёные макароны', soap: 'Мыло', shampoo: 'Шампунь', towel: 'Полотенце', toothbrush: 'Зубная щётка', waterBottle: 'Бутылка воды', phone: 'Телефон' } },
    hydration: { progress: 'Вода', reminder: 'Пей три глотка каждые двенадцать минут тренировки.', recovering: 'Тебе плохо. Отдохни', minutes: 'мин' },
    gameSettings: 'Настройки игры',
    music: 'Музыка',
    soundEffects: 'Звуковые эффекты',
    on: 'Вкл.',
    off: 'Выкл.',
    back: 'Назад',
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
    homeStopQuestion: 'На какой остановке живёшь?',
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
    train: 'Поезд',
    stations: {
      varketili: 'Варкетили',
      samgori: 'Самгори',
      isani: 'Исани',
      aragveli300: '300 арагвинцев',
      avlabari: 'Авлабари',
      libertySquare: 'Площадь Свободы',
      rustaveli: 'Руставели',
      marjanishvili: 'Марджанишвили',
      stationSquare: 'Вокзальная площадь',
      tsereteli: 'Церетели',
      technicalUniversity: 'Технический университет',
    },
    mcdonalds: {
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
      takeaway: 'Взять с собой',
    },
    bjj: {
      practice: 'Тренироваться', replay: 'Показать ещё раз', close: 'Закрыть',
      moves: { frame: 'Защита предплечьями', 'hip-escape': 'Уход бёдрами', 'technical-stand-up': 'Технический подъём', bridge: 'Мост', 'hip-switch': 'Смена положения бёдер' },
      watch: 'Смотри три движения.', turn: 'Твоя очередь! Повтори движения по порядку.',
      retry: 'Попробуй снова с первого движения.', success: 'Молодец! Все три движения правильно!',
    },
    trainerHello: 'Привет! Приходи на тренировку!',
    school: { ...SCHOOL_LOOP_TEXTS.ru, name: 'Школа №98', arriveBy: 'Приходи к 14:20', onTime: 'Вовремя', late: 'С опозданием', lessons: 'Уроки', lesson: 'Урок', next: 'Следующий урок', complete: 'Все пять уроков завершены', wait: 'Уроки начинаются в 14:20. Подожди немного.' },
    trainerLate: { girl: 'Ты опоздала! Отожмись сто раз!', boy: 'Ты опоздал! Отожмись сто раз!' },
    trainerStart: 'Начинаем тренировку!',
    notices: {
      chooseShopItem: 'Сначала выбери предмет.',
      shopUnavailable: 'Магазин ждёт поддержки действий на сервере. Инвентарь не изменился.',
      shopCloseFirst: 'Сначала закрой каталог магазина.',
      waterReturnRefused: 'Купленную в магазине воду нельзя вернуть.',
      waterEmpty: 'Бутылка пуста. Наполни её у кухонной раковины.',
      dehydrated: 'Без воды тебе стало плохо. Пропусти три минуты тренировки и отдохни.',
      inventoryFull: 'Инвентарь полон. Сначала верни вещь на её место.',
      inventoryBusy: 'Сначала закончи использовать вещь.',
      combatBusy: COMBAT_TEXTS.ru.busy, combatKimono: COMBAT_TEXTS.ru.kimono,
      combatTarget: COMBAT_TEXTS.ru.target, combatUnavailable: COMBAT_TEXTS.ru.unavailable,
      combatNoAttack: COMBAT_TEXTS.ru.noAttack, combatWaitAttack: COMBAT_TEXTS.ru.waitAttack,
      closePractice: 'Сначала закрой упражнение.',
      closePhone: 'Сначала закрой телефон.',
      schoolWait: 'Уроки начинаются в 14:20. Подожди немного.',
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
  },
  uk: {
    phone: { title: 'Телефон', use: 'Відкрити телефон', next: 'Далі' },
    shop: { name: 'Магазин', title: 'Ісані', take: 'Взяти', buy: 'Купити', return: 'Повернути', close: 'Закрити', unavailable: 'Покупки та повернення поки недоступні.', items: { waterBottle: 'Вода', apple: 'Яблуко', cookies: 'Печиво', soap: 'Мило' } },
    online: { title: 'Гравці онлайн', previous: 'Назад', next: 'Далі', refresh: 'Оновити', close: 'Закрити', loading: 'Завантаження…', unavailable: 'Немає з’єднання', empty: 'Гравців немає', player: 'Гравець' },
    inventory: { title: 'Інвентар', empty: 'Порожньо', eat: 'Їсти', cook: 'Готувати', washHands: 'Вимити руки', dry: 'Витертися', brush: 'Почистити зуби', drink: 'Пити', refill: 'Наповнити', remainingSips: 'Залишилося ковтків', freeHandsHint: 'Натисни на вибрану річ ще раз, щоб звільнити руки.', items: { plate: 'Тарілка', mug: 'Кухоль', pasta: 'Сирі макарони', apple: 'Яблуко', milk: 'Молоко', cookies: 'Печиво', jam: 'Варення', pie: 'Пиріг', cake: 'Торт', cookedPasta: 'Варені макарони', soap: 'Мило', shampoo: 'Шампунь', towel: 'Рушник', toothbrush: 'Зубна щітка', waterBottle: 'Пляшка води', phone: 'Телефон' } },
    hydration: { progress: 'Вода', reminder: 'Пий три ковтки кожні дванадцять хвилин тренування.', recovering: 'Тобі зле. Відпочинь', minutes: 'хв' },
    gameSettings: 'Налаштування гри',
    music: 'Музика',
    soundEffects: 'Звукові ефекти',
    on: 'Увімк.',
    off: 'Вимк.',
    back: 'Назад',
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
    homeStopQuestion: 'На якій зупинці живеш?',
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
    train: 'Поїзд',
    stations: {
      varketili: 'Варкетілі',
      samgori: 'Самгорі',
      isani: 'Ісані',
      aragveli300: '300 арагвінців',
      avlabari: 'Авлабарі',
      libertySquare: 'Площа Свободи',
      rustaveli: 'Руставелі',
      marjanishvili: 'Марджанішвілі',
      stationSquare: 'Вокзальна площа',
      tsereteli: 'Церетелі',
      technicalUniversity: 'Технічний університет',
    },
    mcdonalds: {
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
      takeaway: 'Взяти з собою',
    },
    bjj: {
      practice: 'Тренуватися', replay: 'Показати ще раз', close: 'Закрити',
      moves: { frame: 'Захист передпліччями', 'hip-escape': 'Відхід стегнами', 'technical-stand-up': 'Технічний підйом', bridge: 'Міст', 'hip-switch': 'Зміна положення стегон' },
      watch: 'Дивись три рухи.', turn: 'Твоя черга! Повтори рухи за порядком.',
      retry: 'Спробуй знову з першого руху.', success: 'Молодець! Усі три рухи правильно!',
    },
    trainerHello: 'Привіт! Приходь на тренування!',
    school: { ...SCHOOL_LOOP_TEXTS.uk, name: 'Школа №98', arriveBy: 'Приходь до 14:20', onTime: 'Вчасно', late: 'Із запізненням', lessons: 'Уроки', lesson: 'Урок', next: 'Наступний урок', complete: 'Усі п’ять уроків завершено', wait: 'Уроки починаються о 14:20. Зачекай трохи.' },
    trainerLate: { girl: 'Ти запізнилася! Віджмися сто разів!', boy: 'Ти запізнився! Віджмися сто разів!' },
    trainerStart: 'Починаємо тренування!',
    notices: {
      chooseShopItem: 'Спочатку вибери предмет.',
      shopUnavailable: 'Магазин чекає підтримки дій на сервері. Інвентар не змінився.',
      shopCloseFirst: 'Спочатку закрий каталог магазину.',
      waterReturnRefused: 'Куплену в магазині воду не можна повернути.',
      waterEmpty: 'Пляшка порожня. Наповни її біля кухонної раковини.',
      dehydrated: 'Без води тобі стало зле. Пропусти три хвилини тренування та відпочинь.',
      inventoryFull: 'Інвентар повний. Спочатку поверни річ на її місце.',
      inventoryBusy: 'Спочатку закінчи використовувати річ.',
      combatBusy: COMBAT_TEXTS.uk.busy, combatKimono: COMBAT_TEXTS.uk.kimono,
      combatTarget: COMBAT_TEXTS.uk.target, combatUnavailable: COMBAT_TEXTS.uk.unavailable,
      combatNoAttack: COMBAT_TEXTS.uk.noAttack, combatWaitAttack: COMBAT_TEXTS.uk.waitAttack,
      closePractice: 'Спочатку закрий вправу.',
      closePhone: 'Спочатку закрий телефон.',
      schoolWait: 'Уроки починаються о 14:20. Зачекай трохи.',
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
  },
  en: {
    phone: { title: 'Phone', use: 'Use phone', next: 'Next' },
    shop: { name: 'Shop', title: 'Isani', take: 'Take', buy: 'Buy', return: 'Return', close: 'Close', unavailable: 'Purchases and returns are not available yet.', items: { waterBottle: 'Water', apple: 'Apple', cookies: 'Cookies', soap: 'Soap' } },
    online: { title: 'Online players', previous: 'Previous', next: 'Next', refresh: 'Refresh', close: 'Close', loading: 'Loading…', unavailable: 'Connection unavailable', empty: 'No players', player: 'Player' },
    inventory: { title: 'Inventory', empty: 'Empty', eat: 'Eat', cook: 'Cook', washHands: 'Wash hands', dry: 'Dry', brush: 'Brush teeth', drink: 'Drink', refill: 'Refill', remainingSips: 'Sips left', freeHandsHint: 'Tap the selected item again to free your hands.', items: { plate: 'Plate', mug: 'Mug', pasta: 'Raw pasta', apple: 'Apple', milk: 'Milk', cookies: 'Cookies', jam: 'Jam', pie: 'Pie', cake: 'Cake', cookedPasta: 'Cooked pasta', soap: 'Soap', shampoo: 'Shampoo', towel: 'Towel', toothbrush: 'Toothbrush', waterBottle: 'Water bottle', phone: 'Phone' } },
    hydration: { progress: 'Water', reminder: 'Drink three sips every twelve training minutes.', recovering: 'You feel unwell. Rest', minutes: 'min' },
    gameSettings: 'Game settings',
    music: 'Music',
    soundEffects: 'Sound effects',
    on: 'On',
    off: 'Off',
    back: 'Back',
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
    homeStopQuestion: 'Which stop do you live at?',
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
    train: 'Train',
    stations: {
      varketili: 'Varketili',
      samgori: 'Samgori',
      isani: 'Isani',
      aragveli300: '300 Aragveli',
      avlabari: 'Avlabari',
      libertySquare: 'Liberty Square',
      rustaveli: 'Rustaveli',
      marjanishvili: 'Marjanishvili',
      stationSquare: 'Station Square',
      tsereteli: 'Tsereteli',
      technicalUniversity: 'Technical University',
    },
    mcdonalds: {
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
      takeaway: 'Take away',
    },
    bjj: {
      practice: 'Practice', replay: 'Watch again', close: 'Close',
      moves: { frame: 'Frame', 'hip-escape': 'Hip escape', 'technical-stand-up': 'Technical stand-up', bridge: 'Bridge', 'hip-switch': 'Hip switch' },
      watch: 'Watch three moves.', turn: 'Your turn! Repeat the moves in order.',
      retry: 'Try again from the first move.', success: 'Well done! All three moves are correct!',
    },
    trainerHello: 'Hi! Come to training!',
    school: { ...SCHOOL_LOOP_TEXTS.en, name: 'School No. 98', arriveBy: 'Arrive by 14:20', onTime: 'On time', late: 'Late arrival', lessons: 'Lessons', lesson: 'Lesson', next: 'Next lesson', complete: 'All five lessons complete', wait: 'Lessons start at 14:20. Please wait.' },
    trainerLate: { girl: 'You are late! Do a hundred push-ups!', boy: 'You are late! Do a hundred push-ups!' },
    trainerStart: "Let's start the training!",
    notices: {
      chooseShopItem: 'Choose an item first.',
      shopUnavailable: 'Shop actions need server support. Your inventory has not changed.',
      shopCloseFirst: 'Close the shop catalogue first.',
      waterReturnRefused: 'Shop water cannot be returned.',
      waterEmpty: 'The bottle is empty. Refill it at the kitchen sink.',
      dehydrated: 'You feel unwell without water. Rest and miss three training minutes.',
      inventoryFull: 'Inventory is full. Return an item to its original place first.',
      inventoryBusy: 'Finish using the current item first.',
      combatBusy: COMBAT_TEXTS.en.busy, combatKimono: COMBAT_TEXTS.en.kimono,
      combatTarget: COMBAT_TEXTS.en.target, combatUnavailable: COMBAT_TEXTS.en.unavailable,
      combatNoAttack: COMBAT_TEXTS.en.noAttack, combatWaitAttack: COMBAT_TEXTS.en.waitAttack,
      closePractice: 'Close practice first.',
      closePhone: 'Close the phone first.',
      schoolWait: 'Lessons start at 14:20. Please wait.',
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
