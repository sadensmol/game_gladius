# McDonald's

The McDonald's on the second street to the club, and the room behind its doors. The room has the character, the
buttons, the hand and the carried thing of [rooms.md](rooms.md). The street is in [metro.md](metro.md).

## Doors

- The doors are in the middle of the house. The hand shows on them when the character comes to them; a tap on the hand
  or on the house opens them and leads inside.
- In the room the left door leads back to the street. The character comes out left of the doors of the house.

## Room

- Walls and floor: cream stripes with yellow arches over red panels, and light tiles, over the whole window.
- Furniture: a red counter with a worker in the middle of the window, and a table with a tray at the right end. The
  table and its food are in front of the character.
- The top has the wall behind the clock and school reminder, with the settings button clear and the sign below their strip.

## Order

| Step | What happens |
|---|---|
| choose | The hand on the counter opens the menu: six dishes, each with a picture and a name. A tap on a dish chooses it, with a black frame; a second tap takes it back. Several dishes are possible, each once. |
| order | The order button works only with a chosen dish; without one it shows a notification ([notices.md](notices.md)). The close button orders nothing and forgets the choice. While the menu is open, nothing behind it takes a tap. |
| wait | The food takes ten real seconds, at any speed of the game clock. The sign counts them down, and the character walks. |
| eat | The chosen dishes lie on the tray. Each tap on the hand at the table eats one: it goes to the mouth of the standing character, gets smaller and is gone after 1.5 seconds. |

- The dishes are a burger, French fries, nuggets, a cola, an ice cream and an apple pie.
- The hand on the counter shows only without an order, so the next order starts after the last dish is eaten.
- The food costs nothing. Leaving the room keeps the uncollected portions and preparation progress during the current game.
- Near a served table, Take away transfers its next portion to a free inventory slot. Full refusal leaves it on the tray.
- The player can eat takeaway in other places through the shared selected-food action: [inventory.md](inventory.md).
- Both settings screens pause restaurant preparation and eating in the retained scene without clearing their progress.
- These use local active real time, not the shared world's calendar or correction counter.
- Combined settings/inventory continuity remains a required QA check.
- Every word of the menu and the sign is in [language.md](language.md).
- The menu fits below the reserved clock and school reminder strip, including after rotation.
