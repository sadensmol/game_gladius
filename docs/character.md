# Character

The player makes the character on the character setup screen. It opens after the intro screen
greets the player, and "Готово" opens the training screen.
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
| 4 | pet | "Какое животное?" | cat, dog, rabbit, no pet |
| 4 | kimono | "Какое кимоно?" | white, blue, light blue, black, grey, yellow, orange, red, green, pink, no kimono |
| 5 | pet name | "Как зовут питомца?" | typed by hand, 1–20 characters after trimming; only with a pet |

Rules:

- Every row needs an answer. Nothing is preselected. "No belt", "no pet" and "no kimono" are answers, drawn as a box with "Ø".
- The pet name field shows only while a pet is selected. Choosing "no pet" hides it and clears it.
- "Готово" works only when every row is answered. It keeps the character in the game's memory for later screens.
- Every answer is saved on this device as soon as it is given. When the screen opens again, also after a reload, it shows the saved answers. A saved answer that does not fit these rules is dropped, and its row stays empty.

## Picture

The picture of the chosen person in row 1 follows the answers. The other person keeps the
plain picture: a white kimono, no belt, full height, own hair, and braids for the girl.

- Kimono: the person wears a kimono of the chosen color. "No kimono" shows a dark rash guard
  and shorts. With no kimono answer the kimono is white.
- Belt: the white or the grey-white belt is worn on the waist, also over the rash guard.
  "No belt" and no belt answer show no belt.
- Grown-up from age 18: the girl has no braids, the boy has a beard. Below 18 the girl wears
  braids and the boy has no beard.
- Grey hair: hair and beard keep their own color up to age 30, turn grey step by step after
  it, and are fully grey at 50.
- Height: a 3-year-old is 60 % of the full height. The person grows evenly to the full
  height at 18 and stays at it. The feet stay on the same line. With no age answer the
  person is full height.

## Room

The room of the training screen follows the gender and the age.

- Walls: light blue for a boy, pink for a girl, at any age.
- Bed: below 18 a boy's bed (blue bedding with stars) or a girl's bed (lilac bedding with
  hearts). From age 18 an adult's bed with two pillows, the same for a man and a woman.
- Character: starts on the floor in front of the furniture, right of the bed. Without free space
  there it starts in front of the foot of the bed.
- Clothes: a white T-shirt and blue trousers for a boy and a girl, at any age and with any kimono
  and belt answer. No kimono and no belt shows.
- Height, hair color, beard and braids follow the age, as in *Picture*.
- Buttons: left and right in the bottom-left corner, up in the bottom-right corner, with arrows
  and no text.
- Left and right: the character walks while the button is held and never leaves the window.
- Up: one press is one jump, also during a walk.
