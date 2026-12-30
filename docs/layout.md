# Layout per orientation

Every screen has a layout for a portrait window and one for a landscape window.
Its elements move to other places in each orientation. One layout that only gets smaller is not enough.

## Orientation

- A window is landscape when the part below the clock strip is wider than it is tall. Otherwise it is portrait.
  A square window and a wide desktop window are landscape.
- A resize or a turn of the device moves the elements at once. Nothing is made again: typed names, chosen answers,
  the open list and the selected items stay.

## Layout rules

A screen or an overlay passes in a window when:

- every text is at least 12 px high, in each of the four languages;
- every control is inside the window and below the clock strip;
- no two controls overlap;
- every button of an overlay, settings or a lesson has a touch target of at least 44 × 44 px (a drawn button can be
  smaller and stands in the middle of its touch target).
- a Close button of a menu or catalogue board that is too small to touch stands beside the board's top-right
  corner at the touch size, so it covers no card and stays below the clock strip.
- the trainer's speech bubble, its border included, stays below the clock strip: in a short window its words get
  smaller, never under 12 px, and what still does not fit moves the bubble down.

The reference windows are 390×844 (phone upright), 844×390 (phone sideways), 750×331 (an iPhone sideways in an in-app
browser), 820×1180 and 1180×820 (iPad).

## Screens

| Screen | Portrait | Landscape |
|---|---|---|
| Intro | one column: language buttons, logo, title, subtitle, fighter; the version under it in a narrow window | the logo on the left; the language buttons, title, subtitle and fighter on the right; the version in the bottom-right corner |
| Character setup | the column of the owner's drawing: pictures in row 1, then name and age, belt and floor, stop, pet and kimono, pet name and Done | the girl and the boy on the left; name, age, belt and stop in the middle; floor, pet, pet name, kimono and Done on the right |
| Home stop list | one column of 11 stops | three columns of stops, top to bottom and then to the right |
| Online players | the rows, then Previous, Next and Refresh in a row, then Close | the rows on the left over the full height; the four buttons stacked on the right |
| McDonald's menu | two columns of dishes on a board as wide as the window allows | three columns of wide dish cards at the scale of the room, so each name keeps 12 px or more |
| Shopping catalogue | the board as wide as the window allows | the board at the scale of the room |
| Phone | the picture over the caption, Next and Close | the picture on the left; the caption, Next and Close on the right |

Rooms, their HUD and the combat buttons follow [rooms.md](rooms.md) and [combat.md](combat.md).
The BJJ lesson and the school follow [bjj-training.md](bjj-training.md) and [school.md](school.md).
The room HUD keeps its buttons in both orientations, and the inventory button of TECH-262 has its own spot there.
