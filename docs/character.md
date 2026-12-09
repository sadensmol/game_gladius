# Character

The player makes the character on the character setup screen. It opens after the intro screen
greets the player, and "Готово" opens the training screen.
The screen follows the owner's drawing: five rows, top to bottom.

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
