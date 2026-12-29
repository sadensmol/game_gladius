# Character

The player makes the character on the character setup screen. It opens after the intro screen
greets the player, and "Готово" opens the training screen. The button in the top-left corner of the
training screen opens it again during the game.
It stands on the dojo backdrop of the settings screens: [settings.md](settings.md), *Backdrop*.
The screen follows the owner's drawing: five rows, top to bottom.
The screen speaks the chosen language. The labels below are the Russian texts; all four languages are in
[language.md](language.md).

| Row | Field | Label | Options |
|---|---|---|---|
| 1 | gender | (pictures) | girl, boy |
| 2 | name | "Как зовут?" | typed by hand, 1–20 characters after trimming spaces |
| 2 | age | "Сколько лет?" | whole years from 3 to 50 |
| 3 | belt | "Какой пояс?" | white, grey-white, no belt |
| 3 | floor | "Какой этаж?" | 1 to 5, drawn as a stack with 1 at the bottom |
| 3 | home stop | "На какой остановке живёшь?" | the 11 stations of the metro: *Home stop* |
| 4 | pet | "Какое животное?" | cat, dog, rabbit, no pet |
| 4 | kimono | "Какое кимоно?" | white, blue, light blue, black, grey, yellow, orange, red, green, pink, no kimono |
| 5 | pet name | "Как зовут питомца?" | typed by hand, 1–20 characters after trimming; only with a pet |

Rules:

- Every row needs an answer. Belt, kimono, floor, age and home stop start with a default: a white belt, a
  black kimono, floor 1, age 8 and Varketili. Gender, name and pet start empty. "No belt", "no pet" and "no kimono" are answers, drawn as a box with "Ø".
- The pet name field shows only while a pet is selected. Choosing "no pet" hides it and clears it.
- "Готово" works only when every row is answered. Before that a tap on it shows a hint that names the first missing
  answer, and a tap on "no kimono" shows one too: [notices.md](notices.md). "Готово" keeps the character in the game's memory for later screens.
- Every answer is saved on this device as soon as it is given. When the screen opens again, also after a reload, it shows the saved answers. A saved answer always wins over a default. A saved answer that does not fit these rules is dropped: its row gets its default, or stays empty when it has none.
- The on-screen keyboard opens only for the two name fields. A tap on anything else closes it, and the typed text stays.

## Home stop

- A button under the belts shows the stop where the player lives. A tap on it opens a list of the 11 stops over the whole
  card: first the line from Varketili, then the rest of the second line. The stop of the button has the thick frame.
  Upright the list is one column; sideways it fills three columns, top to bottom and then to the right. A turn of the
  window while the list is open lays it out again: [layout.md](layout.md).
- A tap on a stop chooses it and closes the list. A tap beside the stops only closes it. While the list is open, the name
  fields do not show.
- Until the player chooses one, and after an unknown saved one, the stop is Varketili. The way from the house to it:
  [metro.md](metro.md), *Home stop*.

## Picture

The pictures of the girl and the boy in row 1 both wear the selected kimono and belt and show the
age, also before one is chosen, from the first moment the screen opens. The frame shows who is
chosen. A selected gender, floor or pet shows as the framed picture of its row.

- Kimono: the person wears a kimono of the selected color. "No kimono" shows a dark rash guard
  and shorts.
- Belt: the white or the grey-white belt is worn on the waist, also over the rash guard.
  "No belt" shows no belt.
- Age groups: the person shows other details in each of six age groups.

  | Age | Both | Boy / man | Girl / woman |
  |---|---|---|---|
  | 3–5 | rosy cheeks, a smile with all teeth | – | braids |
  | 6–12 | a smile with all teeth | – | braids |
  | 13–17 | a red headband | – | braids |
  | 18–29 | – | stubble | a ponytail |
  | 30–44 | – | a beard | a bun |
  | 45–50 | laugh lines | a beard | a bun |

- Change of age: both people change together. They grow or shrink smoothly and never leave the
  ground.
- Grey hair: the hair keeps its own color up to age 40, turns grey step by step after it, and is
  fully grey at 50. The beard keeps its own color up to 45 and is half grey at 50.
- Height: a 3-year-old is 60 % of the full height. The person grows evenly to the full
  height at 18 and stays at it. The feet stay on the same line. The rule holds wherever a character with an age
  is drawn: the setup screen, rooms, streets, lifts, trains, the club, school and peers. The school teacher is an
  adult and has the full height.

## Room

The room of the training screen follows the gender and the age.

- Walls: light blue for a boy, pink for a girl, at any age.
- Bed: below 18 a boy's bed (blue bedding with stars) or a girl's bed (lilac bedding with
  hearts). From age 18 an adult's bed with two pillows, the same for a man and a woman.
- Emblem: the Gladius emblem hangs on the wall above the bed, in the middle between the left and
  right edges of the window, for every player. The character stands in front of it. No door and
  no clock covers it: in a narrow window it is smaller, or hangs above the toilet door.
- Character: after "Готово" it starts on the floor in front of the furniture, right of the bed. Without
  free space there it starts in front of the foot of the bed. On the way back from another room it comes
  out beside the door: [rooms.md](rooms.md), *Doors*.
- Clothes: a white T-shirt and blue trousers for a boy and a girl, at any age and with any kimono
  and belt answer. It wears no kimono and no belt.
  It can put on the kimono from the wardrobe with the selected white or grey-white belt, or wear the separate school uniform without a belt.
  The explicit "no belt" choice stays beltless: [rooms.md](rooms.md), *Wardrobe*.
- Height, the details of the age group and the grey hair and beard follow the age, as in *Picture*.
- Buttons: left and right in the bottom-left corner, up in the bottom-right corner, with arrows
  and no text. Attack sits right above up and defense right above the food or push-up slot, as round
  buttons of the same design with the picture of the selected move: [combat.md](combat.md), *Controls*.
- Character settings: the button in the top-left corner, with a person and a gear and no text. A tap
  opens the setup screen with the saved answers. Done updates the character and continues the same paused room and activity.
  The worn kimono uses the updated selected belt; "no belt" removes it without resetting progress.
  The separate gear in the top-right opens game settings: [settings.md](settings.md).
  This also retains the demonstration, answers and unfinished movements of [BJJ practice](bjj-training.md).
- Left and right: the character walks while the button is held and stays within the room's walls. It turns
  to the side it walks to, and its arms and legs swing. When it stops, it faces the player; in a kimono it
  keeps the side it last walked to, in side view with its arms down (a new character faces right). Rules: [combat.md](combat.md).
  Most rooms fit the window. In the wider gym, the view follows the character without moving the buttons:
  [bjj-training.md](bjj-training.md), *Larger gym*.
- Up: one press is one jump, also during a walk. The arms go up and the legs bend.
- Keys on a desktop: the left and right arrows walk while they are held, holding either Ctrl key with left or right (or with an on-screen direction hold) runs, the up arrow jumps, and space does what a tap on the hand does: [rooms.md](rooms.md), *The hand*. Releasing Ctrl restores walking; releasing the direction stops. Ctrl alone, Ctrl+Up and Ctrl+Space do nothing. A key does only what its button can do at that moment, so no key works behind an open restaurant menu or shop catalogue. The push-up button has no key.
- Running on touch devices: a single held direction walks. A completed first tap of at most 300 ms followed within 300 ms of release by a second held press on the same direction runs until release, pointer cancel or pointer out. Long first holds, expired gaps, opposite-direction taps, duplicate down events and overlapping multi-touch do not qualify.
- A key typed into a text field (`INPUT`, `TEXTAREA` or `contenteditable`) or pressed with Alt or Cmd moves nothing. Running and walking clear on focus loss, pointer cancel, blocked activities and both settings screens without leaving a stuck run on return.
- Running speed: running moves the local character at 7 times its age- and gender-specific walking speed with a matching faster stepping cadence, without changing jump height, jump duration, baseline walking speed, NPCs, automatic warm-up or the game clock.

## Movement

The age and the gender set the speed and the jump of a character, everywhere it moves. Now it
moves in every room of the training screen. A new screen uses the same rules. After a change
in the character settings the character moves by its new age and gender.

- Age: a 3-year-old has half the speed and half the jump of a grown-up. Both grow evenly up to 18 and
  stay up to 40. Then they fall evenly to a quarter at 50: the oldest characters barely walk.
- Gender: at the same age, a girl or a woman is 15 % faster than a boy or a man. A boy or a man jumps
  higher: a girl or a woman reaches 80 % of his jump.
- Steps: the youngest and the oldest characters take the smallest steps. The gender does not change
  the step.
- The pet and the trainer on the intro screen have no age or gender answer, so these rules do not change them.
