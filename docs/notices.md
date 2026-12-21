# Notifications

When something is wrong or not allowed, a notification explains it, on every screen and in the game language.

## Plate

- It is a yellow plate with black words, under the clock, school reminder and sign of a station, beside the settings button. A
  long text stands on several lines, and only a word that is wider than the plate makes the font smaller. It takes no tap:
  a tap goes to the screen under it.
- It stays for five real seconds. A newer one replaces it, and the same one again starts the five seconds anew.
- It goes away at once when the screen or the room changes.
  This includes sleeping gameplay to open either settings screen and returning to the retained room.

## When one shows

Each one answers a tap that the game refuses. The words are in [language.md](language.md), *Notification*.

| Tap | Notification |
|---|---|
| combat during another activity or recovery | finish the current activity first |
| combat without an actually worn kimono | wear a kimono before BJJ combat |
| combat with a stale, distant or unavailable target | come closer to an available player |
| combat while managed authority is unavailable | connection unavailable; combat has stopped |
| take an item or takeaway into four occupied inventory slots | inventory is full; return an item to its original place |
| take, select, return or cook while an inventory portion is in use | finish using the current item |
| a world action or inventory selection while the phone viewer is open | close the phone first |
| Drink from an empty water bottle | refill at the kitchen sink |
| the door out of the flat, in home clothes | wear a kimono or school uniform |
| either school entrance, without uniform | wear school uniform; kimono is not allowed |
| the club entrance or training, without kimono | put on the kimono |
| the club door, on a day without training | no training today |
| the door out of the club, during the push-ups | do the push-ups |
| an arrow or the jump button, from the first push-up to the last | do the push-ups |
| the club exit, an arrow or the jump button, during the automatic warm-up | finish the warm-up |
| the club exit during active BJJ practice | close practice first |
| an arrow, the jump button or a door, while the character lies or sits | get up |
| a closed door of a train | the train is moving |
| any other door, from afar | come closer |
| the order button of the McDonald's, without a dish | choose a dish |
| Buy or Return in the shop catalogue, without a selected item | choose an item first |
| a shop action or doorway when server shop authority is unavailable | shop actions need server support; inventory has not changed |
| settings or a room action behind the shop catalogue | close the shop catalogue first |
| Return with the shop water card selected | shop water cannot be returned (refused by both catalogue and server) |
| the school teacher before 14:20 | lessons start at 14:20; wait |
| teacher start during unfinished inventory use | finish using the current item |
| "Готово" on the character setup screen, with a missing answer | the first one missing: gender, name, pet or name of the pet. The next answer hides it |
| "no kimono" on the character setup screen | no kimono is chosen. It stays an answer |

## A new notification

Combat uses these same notices and the four-language combat catalogue: [combat.md](combat.md).

An unmet twelve-minute club hydration deadline also shows a notification automatically.
It explains the illness and three-game-minute rest. The persistent water status retains the recovery countdown: [hydration.md](hydration.md).

Wrong-classroom and later early-start school actions use a yellow school-owned status plate below the reserved clock strip.
It names the localized destination and exact timetable time, and lasts five active real seconds. It never changes the global Notice contract.

1. Add its name to `Notice` in `web/src/notices.ts`.
2. Add its words to `notices` in `web/src/texts.ts`, in all four languages, and to [language.md](language.md). Without
   them the game does not build.
3. Call `showNotice` where the game refuses something.
