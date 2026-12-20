# Clock

The day of the week and the time show at the top of every screen, in the middle. One clock lies over
all screens, so a new screen or room shows it without work. A screen that fits its content to the
window keeps the top strip free; a room keeps its wallpaper there.
The strip reserves a second row for the ordinary school arrival reminder, directly below the clock.
This reservation stays the same when practice or settings hide the school reminder.
The reminders fit their text width between the two corner settings controls. Place signs and notices sit below the strip.

## Time

- A solo launch starts on Monday at 8:00, when the character wakes up. Joining an existing shared game adopts its server calendar.
- In the rooms one minute of the game takes three real seconds. On the intro screen and the character setup
  screen and both settings screens solo time stands still. Shared time continues during settings and paused lessons.
- Alone, a train seat makes time run four times as fast: [metro.md](metro.md), *Seats*. It never accelerates shared time.
- A new train passenger waits for the player's first ten real scene seconds before sitting. This opportunity follows
  real movement time, not game-clock pace, and resizing never restarts it.
- The time has 24 hours, without a zero before the hour: "8:05", "17:00".

## Trainings

School No. 98 reads this same clock for its 14:20 arrival target and lesson opening: [school.md](school.md).
School never ticks, jumps, pauses or changes its pace. Its common-time reader also accepts authoritative online snapshots.
Calendar corrections preserve earned lessons; natural midnight starts a fresh school programme.
School releases five lessons every 50 game minutes from 14:20. Each slot has 40 teaching minutes and a suggested 10-minute break.
Finishing early restores free play. Released work stays available until midnight; no school action changes calendar speed or jumps to the next slot.

| Day | Time |
|---|---|
| Tuesday | 10:00 |
| Thursday | 10:00 |
| Saturday | 17:00 |

On these days the clock also names the BJJ training: "Tuesday, 8:05 · Training 10:00".
This single reminder stays for the whole training day, including after the start, and follows the common game date.
The start closes the door of the club: [metro.md](metro.md), *The club*.

## Bed

- Alone, when the character lies down in the bed without the kimono, it sleeps until 8:00 of the next day, also when
  it lies down after midnight. The clock is seen running fast: a whole day takes four seconds.
- Alone, in the kimono from the wardrobe it rests only one hour, each time it lies down. The clock is seen running
  fast: the hour takes one second.
- After 8:00, or after the hour, the time runs as usual again. The character stays in the bed until the next tap on the hand.
- Alone, when the character gets up before the night ends, it is 8:00 of the next day at once.
  In the kimono the whole hour passes at once when the character gets up.
- Opening either settings screen does not finish sleep or a nap. Returning resumes its target and speed while still solo.

With two or more joined games, the server advances one game minute per three real seconds for everybody.
Sleep, kimono rest and waking change only the character's activity; they never jump or accelerate that calendar.
Private apartments hide presence without leaving the shared clock. Settings retain public presence while pausing the owner's actions.

## Clock-source transitions

The first running game keeps its solo behavior and reports its calendar to the server.
A first solo reply preserves local advancement only when it echoes the calendar sent in Join.
A different first reply adopts the authoritative calendar through normal correction accounting, without adding elapsed duration.
The second running game promotes the incumbent's latest acknowledged calendar to shared server time.
Newcomers cannot replace an active shared calendar with their own solo day.
When one game remains, it continues solo from the final shared instant.
Disconnect clears peers and continues offline from the last displayed instant; reconnect adopts the current server calendar.
A silent shared session interpolates for at most three real seconds before disconnecting and retrying.

A source change can move a player's displayed calendar in either direction.
Cooking waits and in-flight rides retain remaining duration through signed calendar rebasing; lesson answers and push-up progress do not reset.
Promotion cancels an unfinished accelerated night without completing it. It never finishes later after demotion; a new bed interaction starts new solo sleep.
The calendar and correction-free world-duration API share one GameClock: [world-time.md](world-time.md).
