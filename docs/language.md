# Language

Storage cues include localized Take, Return, Wear and Remove labels. Contextual inventory actions include Cook and Wash hands.
School-uniform clothing cues and refusals use these additional texts:

| Text | Georgian | Russian | Ukrainian | English |
|---|---|---|---|---|
| Uniform | სკოლის ფორმა | Школьная форма | Шкільна форма | School uniform |
| Outdoor clothing | გარეთ გასასვლელად კიმონო ან სკოლის ფორმა ჩაიცვი. ორივე საპირფარეშოს კარადაშია. | Для выхода надень кимоно или школьную форму. Они в шкафу в туалете. | Для виходу одягни кімоно або шкільну форму. Вони в шафі в туалеті. | Wear a kimono or school uniform to go outside. Both are in the toilet-room wardrobe. |
| School clothing | სკოლაში შესასვლელად სკოლის ფორმა ჩაიცვი. კიმონოთი შესვლა არ შეიძლება. | Для входа в школу надень школьную форму. В кимоно входить нельзя. | Для входу до школи одягни шкільну форму. У кімоно входити не можна. | Wear your school uniform to enter school. You cannot enter in a kimono. |

The managed unavailable-state message also exists in all four languages. Numeric slot labels use the same digits in every language.

The game speaks Georgian, Russian, Ukrainian or English.

## Rules

- The intro screen shows four language buttons in one row above the logo: ქართული, Русский, Українська, English. Each name is written in its own language.
- The chosen language has a black frame. On a first launch Georgian is chosen.
- A tap on a button chooses that language at once: the intro texts, the clock and the browser tab title change, and the choice is saved on this device.
- After a tap on the fighter, the language buttons do nothing until the next screen opens. The greeting speaks the language that was chosen at the tap.
- Every screen opens in the saved language. A saved value that is not one of the four languages gives Georgian.
- Ordinary labels, including the clock and school reminder, use a smaller font when too wide. The layout does not move.
- A notification keeps its font and takes more lines; its font gets smaller only when one word is too wide:
  [notices.md](notices.md), *Plate*.
- BJJ lesson command labels, instructions and movement-card names can wrap inside their reserved areas:
  [bjj-training.md](bjj-training.md), *Demonstration space*. Command labels can also shrink to fit their button width.
- Discovery captions use all four languages and can wrap beside their drawing. The other discovery details use no words.
  The [discovery catalogue](../web/src/scenes/discoveries.ts) lists the six captions and their translations.
- The name "GLADIUS", the "Ø" mark, the numbers and the version text are the same in every language.

## Texts

| Text | Georgian | Russian | Ukrainian | English |
|---|---|---|---|---|
| Language name | ქართული | Русский | Українська | English |
| Intro subtitle | BJJ ვარჯიში და სწავლება | Тренировки и обучение BJJ | Тренування та навчання BJJ | BJJ training and teaching |
| Browser tab title | Gladius — BJJ ვარჯიში | Gladius — тренировки BJJ | Gladius — тренування BJJ | Gladius — BJJ training |
| Name question | რა გქვია? | Как зовут? | Як звати? | What is your name? |
| Age question | რამდენი წლის ხარ? | Сколько лет? | Скільки років? | How old are you? |
| Belt question | რომელი ქამარი? | Какой пояс? | Який пояс? | Which belt? |
| Floor question | რომელი სართული? | Какой этаж? | Який поверх? | Which floor? |
| Pet question | რომელი ცხოველი? | Какое животное? | Яка тварина? | Which pet? |
| Kimono question | რომელი კიმონო? | Какое кимоно? | Яке кімоно? | Which kimono? |
| Pet name question | რა ჰქვია შენს ცხოველს? | Как зовут питомца? | Як звати улюбленця? | What is your pet's name? |
| Home stop question | რომელ გაჩერებაზე ცხოვრობ? | На какой остановке живёшь? | На якій зупинці живеш? | Which stop do you live at? |
| Ready button | მზადაა | Готово | Готово | Done |
| Game settings | თამაშის პარამეტრები | Настройки игры | Налаштування гри | Game settings |
| Music | მუსიკა | Музыка | Музика | Music |
| Sound effects | ხმოვანი ეფექტები | Звуковые эффекты | Звукові ефекти | Sound effects |
| On | ჩართულია | Вкл. | Увімк. | On |
| Off | გამორთულია | Выкл. | Вимк. | Off |
| Back | უკან | Назад | Назад | Back |
| Clock: Monday | ორშაბათი | Понедельник | Понеділок | Monday |
| Clock: Tuesday | სამშაბათი | Вторник | Вівторок | Tuesday |
| Clock: Wednesday | ოთხშაბათი | Среда | Середа | Wednesday |
| Clock: Thursday | ხუთშაბათი | Четверг | Четвер | Thursday |
| Clock: Friday | პარასკევი | Пятница | П'ятниця | Friday |
| Clock: Saturday | შაბათი | Суббота | Субота | Saturday |
| Clock: Sunday | კვირა | Воскресенье | Неділя | Sunday |
| Clock: training | ვარჯიში | Тренировка | Тренування | Training |
| Metro: train | მატარებელი | Поезд | Поїзд | Train |
| Metro: station | ვარკეთილი | Варкетили | Варкетілі | Varketili |
| Metro: station | სამგორი | Самгори | Самгорі | Samgori |
| Metro: station | ისანი | Исани | Ісані | Isani |
| Metro: station | 300 არაგველი | 300 арагвинцев | 300 арагвінців | 300 Aragveli |
| Metro: station | ავლაბარი | Авлабари | Авлабарі | Avlabari |
| Metro: station | თავისუფლების მოედანი | Площадь Свободы | Площа Свободи | Liberty Square |
| Metro: station | რუსთაველი | Руставели | Руставелі | Rustaveli |
| Metro: station | მარჯანიშვილი | Марджанишвили | Марджанішвілі | Marjanishvili |
| Metro: station | სადგურის მოედანი | Вокзальная площадь | Вокзальна площа | Station Square |
| Metro: station | წერეთელი | Церетели | Церетелі | Tsereteli |
| Metro: station | ტექნიკური უნივერსიტეტი | Технический университет | Технічний університет | Technical University |
| McDonald's: burger | ბურგერი | Бургер | Бургер | Burger |
| McDonald's: French fries | კარტოფილი ფრი | Картошка фри | Картопля фрі | French fries |
| McDonald's: nuggets | ნაგეთსები | Наггетсы | Нагетси | Nuggets |
| McDonald's: cola | კოლა | Кола | Кола | Cola |
| McDonald's: ice cream | ნაყინი | Мороженое | Морозиво | Ice cream |
| McDonald's: apple pie | ვაშლის ღვეზელი | Яблочный пирожок | Яблучний пиріжок | Apple pie |
| McDonald's: order button | შეკვეთა | Заказать | Замовити | Order |
| McDonald's: wait | შეკვეთა მზადდება | Заказ готовится | Замовлення готується | Your order is cooking |
| McDonald's: meal | გემრიელად მიირთვით! | Приятного аппетита! | Смачного! | Enjoy your meal! |
| Trainer: hello | გამარჯობა! მოდი ვარჯიშზე! | Привет! Приходи на тренировку! | Привіт! Приходь на тренування! | Hi! Come to training! |
| Trainer: late, to a boy | დაიგვიანე! ასი აჯიმანია გააკეთე! | Ты опоздал! Отожмись сто раз! | Ти запізнився! Віджмися сто разів! | You are late! Do a hundred push-ups! |
| Trainer: late, to a girl | დაიგვიანე! ასი აჯიმანია გააკეთე! | Ты опоздала! Отожмись сто раз! | Ти запізнилася! Віджмися сто разів! | You are late! Do a hundred push-ups! |
| BJJ: practice | ვარჯიში | Тренироваться | Тренуватися | Practice |
| BJJ: replay | კიდევ მაჩვენე | Показать ещё раз | Показати ще раз | Watch again |
| BJJ: close | დახურვა | Закрыть | Закрити | Close |
| BJJ: frame | წინამხრებით დაცვა | Защита предплечьями | Захист передпліччями | Frame |
| BJJ: hip escape | თეძოს გაწევა | Уход бёдрами | Відхід стегнами | Hip escape |
| BJJ: technical stand-up | ტექნიკურად წამოდგომა | Технический подъём | Технічний підйом | Technical stand-up |
| BJJ: bridge | ხიდი | Мост | Міст | Bridge |
| BJJ: hip switch | თეძოს შემობრუნება | Смена положения бёдер | Зміна положення стегон | Hip switch |
| Trainer: watch | უყურე სამ მოძრაობას. | Смотри три движения. | Дивись три рухи. | Watch three moves. |
| Trainer: your turn | შენი ჯერია! გაიმეორე მოძრაობები თანმიმდევრობით. | Твоя очередь! Повтори движения по порядку. | Твоя черга! Повтори рухи за порядком. | Your turn! Repeat the moves in order. |
| Trainer: retry | სცადე თავიდან, პირველი მოძრაობიდან. | Попробуй снова с первого движения. | Спробуй знову з першого руху. | Try again from the first move. |
| Trainer: success | ყოჩაღ! სამივე სწორად გაიმეორე! | Молодец! Все три движения правильно! | Молодець! Усі три рухи правильно! | Well done! All three moves are correct! |
| Trainer: start | ვიწყებთ ვარჯიშს! | Начинаем тренировку! | Починаємо тренування! | Let's start the training! |
| Notification: close practice | ჯერ დახურე მოძრაობების ვარჯიში. | Сначала закрой упражнение. | Спочатку закрий вправу. | Close practice first. |
| Notification: finish the warm-up | ჯერ გახურება დაასრულე! | Сначала закончи разминку! | Спочатку закінчи розминку! | Finish the warm-up first! |
| Notification: put on the kimono | ჯერ კიმონო ჩაიცვი! ის საპირფარეშოს კარადაშია. | Сначала надень кимоно! Оно в шкафу в туалете. | Спочатку одягни кімоно! Воно в шафі в туалеті. | Put on the kimono first! It is in the wardrobe in the toilet room. |
| Notification: no training today | დღეს ვარჯიში არ არის. მოდი სამშაბათს ან ხუთშაბათს 10:00-ზე ან შაბათს 17:00-ზე. | Сегодня нет тренировки. Приходи во вторник или в четверг в 10:00 или в субботу в 17:00. | Сьогодні немає тренування. Приходь у вівторок або четвер о 10:00 чи в суботу о 17:00. | No training today. Come on Tuesday or Thursday at 10:00 or on Saturday at 17:00. |
| Notification: do the push-ups | ჯერ ასი აჯიმანია გააკეთე! | Сначала отожмись сто раз! | Спочатку віджмися сто разів! | Do the hundred push-ups first! |
| Notification: the train is moving | კარი დაკეტილია: მატარებელი ჯერ კიდევ მოძრაობს. | Двери закрыты: поезд ещё едет. | Двері зачинені: поїзд ще їде. | The doors are closed: the train is still moving. |
| Notification: come closer | მიდი უფრო ახლოს. | Подойди поближе. | Підійди ближче. | Come closer. |
| Notification: get up | ჯერ ადექი! დააჭირე ხელს. | Сначала встань! Нажми на руку. | Спочатку встань! Натисни на руку. | Get up first! Tap the hand. |
| Notification: choose a dish | ჯერ კერძი აირჩიე. | Сначала выбери еду. | Спочатку вибери їжу. | Choose a dish first. |
| Notification: missing gender | აირჩიე: გოგო თუ ბიჭი. | Выбери: девочка или мальчик. | Вибери: дівчинка чи хлопчик. | Choose a girl or a boy. |
| Notification: missing name | დაწერე შენი სახელი. | Напиши, как тебя зовут. | Напиши, як тебе звати. | Type your name. |
| Notification: missing pet | აირჩიე ცხოველი ან Ø. | Выбери животное или Ø. | Вибери тварину або Ø. | Choose a pet or Ø. |
| Notification: missing name of the pet | დაწერე შენი ცხოველის სახელი. | Напиши, как зовут питомца. | Напиши, як звати улюбленця. | Type your pet's name. |
| Notification: no kimono | კიმონო არჩეული არ არის. კარადაში თეთრი იქნება. | Кимоно не выбрано. В шкафу будет белое. | Кімоно не вибрано. У шафі буде біле. | No kimono is chosen. A white one will be in the wardrobe. |
| Notification: all game rooms are full | ყველა სათამაშო ოთახი დაკავებულია. თამაში მალე ისევ სცდის. | Все игровые комнаты заняты. Игра скоро попробует снова. | Усі ігрові кімнати зайняті. Гра скоро спробує знову. | All game rooms are full. The game tries again soon. |

## Online player list texts

| Text | Georgian | Russian | Ukrainian | English |
|---|---|---|---|---|
| Title/button | ონლაინ მოთამაშეები | Игроки онлайн | Гравці онлайн | Online players |
| Previous | წინა | Назад | Назад | Previous |
| Next | შემდეგი | Далее | Далі | Next |
| Refresh | განახლება | Обновить | Оновити | Refresh |
| Close | დახურვა | Закрыть | Закрити | Close |
| Loading | იტვირთება… | Загрузка… | Завантаження… | Loading… |
| Unavailable | კავშირი მიუწვდომელია | Нет соединения | Немає з’єднання | Connection unavailable |
| Empty | მოთამაშეები არ არიან | Игроков нет | Гравців немає | No players |
| Unnamed fallback prefix | მოთამაშე | Игрок | Гравець | Player |

The fallback adds the connection ID. Character names stay as entered, with controls replaced by spaces for safe single-line display.

## Inventory

Inventory texts use the same four-language rule. Existing restaurant dish names also name takeaway items.

| Text | Georgian | Russian | Ukrainian | English |
|---|---|---|---|---|
| Inventory | ინვენტარი | Инвентарь | Інвентар | Inventory |
| Empty | ცარიელი | Пусто | Порожньо | Empty |
| Eat | ჭამა | Есть | Їсти | Eat |
| Take away | თან წაღება | Взять с собой | Взяти з собою | Take away |
| Plate | თეფში | Тарелка | Тарілка | Plate |
| Mug | ჭიქა | Кружка | Кухоль | Mug |
| Raw pasta | უმი მაკარონი | Сырые макароны | Сирі макарони | Raw pasta |
| Apple | ვაშლი | Яблоко | Яблуко | Apple |
| Milk | რძე | Молоко | Молоко | Milk |
| Cookies | ორცხობილა | Печенье | Печиво | Cookies |
| Jam | მურაბა | Варенье | Варення | Jam |
| Pie | ღვეზელი | Пирог | Пиріг | Pie |
| Cake | ნამცხვარი | Торт | Торт | Cake |
| Cooked pasta | მოხარშული მაკარონი | Варёные макароны | Варені макарони | Cooked pasta |
| Soap | საპონი | Мыло | Мило | Soap |
| Shampoo | შამპუნი | Шампунь | Шампунь | Shampoo |
| Towel | პირსახოცი | Полотенце | Рушник | Towel |
| Phone / viewer title | ტელეფონი | Телефон | Телефон | Phone |
| Use phone | ტელეფონის გამოყენება | Открыть телефон | Відкрити телефон | Use phone |
| Phone: Next | შემდეგი | Далее | Далі | Next |
| Close phone first | ჯერ ტელეფონი დახურე. | Сначала закрой телефон. | Спочатку закрий телефон. | Close the phone first. |
| Toothbrush | კბილის ჯაგრისი | Зубная щётка | Зубна щітка | Toothbrush |
| Dry | გამშრალება | Вытереться | Витертися | Dry |
| Brush teeth | კბილების გახეხვა | Почистить зубы | Почистити зуби | Brush teeth |
| Full inventory | ინვენტარი სავსეა. ჯერ ნივთი თავის ადგილზე დააბრუნე. | Инвентарь полон. Сначала верни вещь на её место. | Інвентар повний. Спочатку поверни річ на її місце. | Inventory is full. Return an item to its original place first. |
| Busy item | ჯერ დაასრულე ნივთის გამოყენება. | Сначала закончи использовать вещь. | Спочатку закінчи використовувати річ. | Finish using the current item first. |
| Free hands hint | ხელების გასათავისუფლებლად კიდევ დააჭირე არჩეულ ნივთს. | Нажми на выбранную вещь ещё раз, чтобы освободить руки. | Натисни на вибрану річ ще раз, щоб звільнити руки. | Tap the selected item again to free your hands. |

The phone viewer reuses the BJJ Close label and all five movement names above.
Its picture browsing does not start a school or club lesson: [phone.md](phone.md).

## Shopping centre

The Isani shopping centre catalogue reuses the four-language inventory names for Apple and Milk alongside its own heading and Take action.

| Text | Georgian | Russian | Ukrainian | English |
|---|---|---|---|---|
| Title | ისანი | Исани | Ісані | Isani |
| Take | აღება | Взять | Взяти | Take |

## Water and hydration texts

Water uses text-only status and notifications in the chosen language; it adds no coach recording.

| Text | Georgian | Russian | Ukrainian | English |
|---|---|---|---|---|
| Water bottle | წყლის ბოთლი | Бутылка воды | Пляшка води | Water bottle |
| Drink | დალევა | Пить | Пити | Drink |
| Refill | შევსება | Наполнить | Наповнити | Refill |
| Sips left | დარჩენილი ყლუპები | Осталось глотков | Залишилося ковтків | Sips left |
| Progress | წყალი | Вода | Вода | Water |
| Reminder | დალიე სამი ყლუპი ყოველ თორმეტ სავარჯიშო წუთში. | Пей три глотка каждые двенадцать минут тренировки. | Пий три ковтки кожні дванадцять хвилин тренування. | Drink three sips every twelve training minutes. |
| Recovering | ცუდად ხარ. დაისვენე | Тебе плохо. Отдохни | Тобі зле. Відпочинь | You feel unwell. Rest |
| Minutes | წთ | мин | хв | min |
| Empty refusal | ბოთლი ცარიელია. შეავსე სამზარეულოს ნიჟარასთან. | Бутылка пуста. Наполни её у кухонной раковины. | Пляшка порожня. Наповни її біля кухонної раковини. | The bottle is empty. Refill it at the kitchen sink. |
| Illness | წყალი არ დალიე და ცუდად ხარ. ვარჯიშის სამ წუთს გამოტოვებ. | Без воды тебе стало плохо. Пропусти три минуты тренировки и отдохни. | Без води тобі стало зле. Пропусти три хвилини тренування та відпочинь. | You feel unwell without water. Rest and miss three training minutes. |

## School texts

The goal, arrival result, lesson counter and completion use the chosen language. Movement names and speech reuse the BJJ texts.

| Text | Georgian | Russian | Ukrainian | English |
|---|---|---|---|---|
| School name | სკოლა №98 | Школа №98 | Школа №98 | School No. 98 |
| Arrival goal | მიდი 14:20-მდე | Приходи к 14:20 | Приходь до 14:20 | Arrive by 14:20 |
| On time | დროულად მოხვედი | Вовремя | Вчасно | On time |
| Late | დაიგვიანე | С опозданием | Із запізненням | Late arrival |
| Lessons | გაკვეთილები | Уроки | Уроки | Lessons |
| Lesson | გაკვეთილი | Урок | Урок | Lesson |
| Next | შემდეგი გაკვეთილი | Следующий урок | Наступний урок | Next lesson |
| Complete | ხუთივე გაკვეთილი დასრულებულია | Все пять уроков завершены | Усі п’ять уроків завершено | All five lessons complete |
| Wait notice | გაკვეთილები იწყება 14:20-ზე. ჯერ მოიცადე. | Уроки начинаются в 14:20. Подожди немного. | Уроки починаються о 14:20. Зачекай трохи. | Lessons start at 14:20. Please wait. |

The Wait notice appears on the global notification plate, below the clock. Missing audio leaves school fully playable.

## Shop catalogue

Shop names and buttons follow the same four-language rule. Water is a catalogue picture until canonical acquisition integrates.

| Text | Georgian | Russian | Ukrainian | English |
|---|---|---|---|---|
| Shop | მაღაზია | Магазин | Магазин | Shop |
| Water | წყალი | Вода | Вода | Water |
| Buy | ყიდვა | Купить | Купити | Buy |
| Return | დაბრუნება | Вернуть | Повернути | Return |
| Close | დახურვა | Закрыть | Закрити | Close |
| Status | ყიდვა და დაბრუნება ჯერ მიუწვდომელია. | Покупки и возвраты пока недоступны. | Покупки та повернення поки недоступні. | Purchases and returns are not available yet. |
| Choose item notice | ჯერ ნივთი აირჩიე. | Сначала выбери предмет. | Спочатку вибери предмет. | Choose an item first. |
| Unavailable notice | მაღაზიის მოქმედებები სერვერის განახლებას ელოდება. ინვენტარი არ შეცვლილა. | Магазин ждёт поддержки действий на сервере. Инвентарь не изменился. | Магазин чекає підтримки дій на сервері. Інвентар не змінився. | Shop actions need server support. Your inventory has not changed. |
| Close catalogue notice | ჯერ მაღაზიის კატალოგი დახურე. | Сначала закрой каталог магазина. | Спочатку закрий каталог магазину. | Close the shop catalogue first. |
| Water return notice | მაღაზიაში ნაყიდი წყლის დაბრუნება შეუძლებელია. | Купленную в магазине воду нельзя вернуть. | Куплену в магазині воду не можна повернути. | Shop water cannot be returned. |

The apple, cookies and soap captions reuse the inventory wording.

## School rooms and activities

The complete four-language question, answer and choice-specific explanation catalogue lives in
[`web/src/school-texts.ts`](../web/src/school-texts.ts). Its five entries follow the order in [school.md](school.md).
Answer labels exactly reuse each language's BJJ movement names. Every explanation describes the selected movement, not a generic success/failure message.

| Text | Georgian | Russian | Ukrainian | English |
|---|---|---|---|---|
| Hall | ჰოლი | Холл | Хол | Hall |
| Classroom A | საკლასო ოთახი ა | Класс А | Клас А | Classroom A |
| Classroom B | საკლასო ოთახი ბ | Класс Б | Клас Б | Classroom B |
| Café | სამზარეულო / კაფე | Кухня / кафе | Кухня / кафе | Kitchen / café |
| Timetable | განრიგი | Расписание | Розклад | Timetable |
| Break | შესვენება | Перемена | Перерва | Break |
| Continue | გაგრძელება | Продолжить | Продовжити | Continue |
| Retry | ხელახლა ცდა | Попробовать снова | Спробувати знову | Try again |
| Review | გამეორება | Повторить | Повторити | Review |
| Snack | აიღე წასახემსებელი | Взять перекус | Взяти перекус | Take a snack |
| Sit | დაჯდომა | Сесть | Сісти | Sit |
| Get up | ადგომა | Встать | Встати | Get up |
| Wash | ხელების დაბანა | Вымыть руки | Вимити руки | Wash hands |

The same catalogue supplies the teacher, next-time, catch-up and wrong-classroom labels in all four languages.
School explanations remain on screen until Continue or Try again. Text never depends on speech playback or a timed reading deadline.

## Trainer's greeting

Combat slot names, six move names, gesture hints, incoming cues, results and refusal texts live in
[`web/src/combat-texts.ts`](../web/src/combat-texts.ts), with complete Georgian, Russian, Ukrainian and English entries.
The combat notices use that same catalogue: [combat.md](combat.md).

A tap on the fighter plays a recording of the greeting in the chosen language.

| Language | Phrase | Voice |
|---|---|---|
| Georgian | კეთილი იყოს თქვენი მობრძანება გლადიუსში! მე თქვენი მწვრთნელი ვარ. | piper `ka_GE-natia-medium` (a woman's voice; the only Georgian piper voice) |
| Russian | Добро пожаловать в Гладиус! Я ваш тренер. | piper `ru_RU-denis-medium` |
| Ukrainian | Ласкаво просимо до Гладіуса! Я ваш тренер. | piper `uk_UA-oleksa-high` |
| English | Welcome to Gladius! I am your trainer. | piper `en_US-joe-medium` |

In the club the trainer speaks *Trainer: hello*, *Trainer: late* and *Trainer: start* with the same voices.
The BJJ lesson uses the same voices for Watch, Your turn, Retry and Success, with local mono PCM recordings.
Lesson movement names are captions, not additional speech. Missing recordings leave the captions and controls usable.
