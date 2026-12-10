# Rooms

The training screen shows one room at a time: the player's room or the hall. "Готово" always opens the
player's room. Its walls, furniture and character are in [character.md](character.md), *Room*.

## Doors

- Every room has a door at the right end of the wall, behind the furniture and the character.
- While the hand shows on the door, a tap on the hand or anywhere on the door opens it. Half a second
  later the next room opens. More taps change nothing.
- The door of the player's room leads to the hall. The door of the hall leads back to the player's room
  until the kitchen exists.

## The hand

A round button with a hand and no text. It lies right on the thing that it uses, and shows only while
the character is in front of that thing. In front of two things, both hands show.

| Thing | Tap | Next tap |
|---|---|---|
| door | opens, and leads to the next room | – |
| bed | the character lies in it, with its head on the pillow and the blanket over it | the character stands where it stood before |
| bedside table | opens, and stays open until the player leaves the room | closes |
| sofa | the character sits on its left seat, beside the pet | the character stands where it stood before |
| pet | strokes it for about a second: the pet moves, and hearts rise | strokes it again |

While the character lies or sits, only the hand of that bed or sofa shows. Only that hand makes it get
up: the arrows and the door do nothing. The settings button works.

## Hall

- Walls and floor: blue wallpaper, stronger than the light blue of a boy's room, and the wooden floor of
  the player's room, over the whole window.
- Sofa: big and blue, in the middle of the window.
- Pet: the chosen cat, dog or rabbit sits on the sofa. With "no pet" the sofa is empty.
- Character: comes in at the left edge, with the look and the buttons of the player's room.
