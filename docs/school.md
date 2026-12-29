# School No. 98

School No. 98 is a fictional BJJ teaching place in Avlabari. Its location and routine do not describe a real child's school.
The ordinary game shows its name and the arrival goal, 14:20, directly below the top clock.
Its dedicated HUD scene owns that label, independently of room drawings, floor numbers and metro signs.
The clock reserves a second top row for it. Place signs and notices stay below both rows.
The reminder stays static after arrival and after all five lessons; lesson feedback uses its separate display.
The same HUD runs in every ordinary room. Active practice and character settings hide it until ordinary play resumes.
Room shutdown stops its display; the next room relaunches the registered HUD. Rotation resizes its own label.
School status uses light surfaces and dark readable text, without an opaque dark overlay across the player.
Activity controls have separate touch targets at least 44 pixels high. Native shape dimensions match their visible borders.
Questions and feedback show the lesson number. Ordinary play shows the completed count and next classroom/start time.
Short landscape questions put the three answer cards on the right, leaving room for the actors on the left.
The intro remains the first screen. School adds no character field or saved attendance history.

## Route and appearance

- From Avlabari's platform, take the stairs to its first city street. The school stands in the middle.
- The existing corner still leads to the cathedral. Isani's shopping centre and 300 Aragveli's memorial remain unchanged.
- A character living at Avlabari sees the same school on its home street instead.
- A book and the digits 98 identify the flat vector facade. Street scenery has no new words.
- Come close to its door to see the hand. Tap the hand or door to enter. A distant tap shows Come closer.
- Both resident and visitor entrances require the school uniform. A kimono or home-clothed attempt shows the localized uniform requirement,
  starts no door transition and records no arrival. Internal education, café and exit keep their existing rules.
- The hall has a timetable and nearby doors to classroom A, classroom B and the kitchen/café.
  The timetable and the door labels keep 12 px or more ([layout.md](layout.md)). Each door label is as wide as the door spacing
  allows, 8 px from the next one. When the window edge pushes the last label aside, the others move with it.
- Classroom A has a book board and blue mat. Classroom B uses a yellow mat. Both have a BJJ teacher.
  The teacher is a whole grown-up in an orange kimono, drawn like the lesson coach, as tall as an adult player.
  It stands on the player's floor line at 580 room units, turned to the class; a tap on its body, also on its legs, is its target.
- Internal doors return to the hall. The hall's left exit returns to the original street.
- The kitchen/café exit shares the centered school world with its door, hand and pointer region.
  Pointer and Space use the same nearby school return-to-hall action, independently for each player.
  Close the serving tray or lesson and get up from the seat before leaving.
- Walk to a door or object to reveal its small translucent hand. Space uses the nearest available school or ordinary hand.
- Door and object captions stay anchored at the upper edge of their own doors or objects (at or above target midpoints) with matching native tap areas, clear of the character's standing area, nearby hands, top controls and competing targets across rotations.
- A distant tap explains Come closer. Actions recheck distance when used, including an old hand callback.
- Internal transitions take half a real second and ignore repeated taps. Arrival spawns beside the destination door, outside return-hand reach.
- The exit returns to the original street, including after character settings. The worn outfit and carried item remain with the character.

## Arrival and timetable

The arrival target and the lesson opening are 14:20 of the common game calendar, every day, including weekends.
Arrival means the school room opens after the ordinary door animation.
First entry at exactly 14:20, or earlier, is on time. One game millisecond later is late.
Later entries keep the first result. Lateness carries no punishment and does not remove any lesson.

The player can explore the school early. Starting before opening shows the localized notice naming 14:20.
No lunch item or eating action is required. Approach the teacher in the next lesson's classroom to start explicitly.
Wrong-room and later early-start refusals show a yellow school notification below the common HUD, naming the destination/time.
The school-specific notification lasts five active real seconds. Ordinary refusal notices retain their existing global plate.

The selected working rhythm uses 50 game minutes per slot: 40 teaching minutes and a suggested 10-minute break.
At three real seconds per game minute, this means 120 seconds of teaching and 30 seconds of break, not 50 real minutes.

| Lesson | Classroom | Opens | Suggested break |
|---|---|---|---|
| 1 | A | 14:20 | 15:00–15:10 |
| 2 | B | 15:10 | 15:50–16:00 |
| 3 | A | 16:00 | 16:40–16:50 |
| 4 | B | 16:50 | 17:30–17:40 |
| 5 | A | 17:40 | 18:20–18:30 |

Learning takes seconds. An early finish immediately restores walking, café use and exit; no panel forces the player to wait.
The timetable spans 750 normal-rate real seconds; lesson 5 opens 600 real seconds after lesson 1.
Released lessons remain available until natural midnight. A bell never interrupts a question or movement, skips work or awards attendance credit.
After 18:30 the timetable offers catch-up at the player's pace. Late arrival never removes any of the five sequential lessons.

## Five playable BJJ lessons

Each lesson first asks one illustrated BJJ question with three answers:

| Lesson | Idea | Correct choice |
|---|---|---|
| 1 | Keep safe space with the forearms | Frame |
| 2 | Slide trapped hips away on the mat | Hip escape |
| 3 | Lift the hips from planted feet | Bridge |
| 4 | Change sides while seated with bent legs | Hip switch |
| 5 | Rise using a posted hand and opposite foot | Technical stand-up |

Each answer explains that particular movement. Wrong feedback offers Try again; correct feedback waits for an explicit Continue.
Then the teacher demonstrates three solo movements. The player repeats them using the existing five movement choices.

| Lesson | First | Second | Third |
|---|---|---|---|
| 1 | Frame | Hip escape | Technical stand-up |
| 2 | Bridge | Hip escape | Technical stand-up |
| 3 | Frame | Bridge | Hip switch |
| 4 | Hip switch | Frame | Hip escape |
| 5 | Bridge | Hip switch | Technical stand-up |

The movements, pictures and speech follow [bjj-training.md](bjj-training.md). There are no strikes or partner submissions.
Each demonstration slot takes 1.8 real seconds. Each player movement takes 1.5 real seconds, adjusted for character abilities.
Answers and retries have no slot time limit. Wrong movements reset the three-movement attempt, not the understood question or completed lessons.
Only the final correct movement's completion after the correct question credits a lesson. Rapid taps cannot queue answers or credit it twice.
Watch again replays an unfinished drill. After success, the teacher guides the player to the next scheduled classroom.
Review lets the player repeat a completed lesson in its classroom without credit or early access to the next lesson.
Review uses a separate header row, below the inventory on narrow portrait screens. It stays clear of Eat and the teacher's action.
After the fifth success, the school announces completion and offers no sixth lesson.

## Close, settings and daily progress

- Close restores walking and the exit. It does not credit an unfinished attempt.
- Leaving discards the unfinished attempt. Returning keeps completed lessons and first arrival for that day.
- Both settings screens pause an active lesson, its speech and its input. Done or Back resumes the same attempt.
  Character settings apply the changed appearance without resetting the lesson or its original exit street.
- Rotation preserves answers and demonstration position. A zero-sized window suspends practice animations.
- Natural midnight clears the daily programme and cancels stale answer callbacks. An inside character starts a new arrival record.
- The new day's lessons wait for 14:20 again. A fresh launch starts with no school credits.

## Kitchen/café

The nearby counter opens two existing food choices: apple and milk. A successful selection serves one source-less portion through the ordinary inventory transaction.
It closes the choice tray once; full or busy refusal leaves belongings unchanged. No purchase system, new item kind or home-fridge source is involved.
The serving tray keeps Close below its choices, clear of top refusal notifications. Movement controls return as soon as the tray closes.
The selected food uses the ordinary Eat action and 1.5-active-second consumption. Questions, drills and the serving tray hide food actions.
An unfinished food use refuses a teacher start. No meal is required for arrival, a lesson or school completion.
An unfinished household use pauses during a lesson instead of blocking the teacher start. The inventory transaction still refuses snack pickup until that use finishes.

The chair hand seats the character, with carried food on its lap. Get up restores its prior standing position.
Seated arrows, jump and doors explain Get up. Sitting never accelerates the clock or invokes train seating.
The sink runs the existing water/foam drawing for two active seconds. Repeated taps do not stack the effect.
Both settings screens pause local washing, food use, question input and movement; the common online calendar continues.

## Common time and corrections

School reads the existing game-wide clock at `GAME_CLOCK_KEY`. It never creates another calendar or ticks the clock itself.
When available, `worldTime()` supplies one snapshot with `totalMs`, `elapsedMs` and `mode`.
Current solo-clock versions use `totalMs()` and Monday 8:00 as the elapsed origin.
One game minute remains 1000 game-time units, not 60000 real milliseconds.

Calendar time controls arrival and opening. Correction-free elapsed duration distinguishes natural midnight from source correction.
A join, reconnect or other source correction preserves first arrival, earned credits and current answers, even across midnight.
A correction before 14:20 suspends the current activity without erasing it. It resumes when the common clock reaches opening.
Shared time continues during either settings screen; that does not advance the paused character's answer animation.
Playing, waiting, replaying, closing and changing settings never change another player's clock or pace.

## Public place and privacy

The stable place descriptor is `id: school98`, `type: school`, `access: public`.
Both entrance routes use that public peer identity without identifying a private apartment.
School peers share appearance and movement only; lesson answers, completion counts and text stay local.
Names appear only in the separate online roster. Active school lessons block high fives.
Apartments stay private; home streets and station-qualified common house areas now allow public meetings.
School still works without a presence connection.

All labels, feedback and notices use the four game languages. Existing localized BJJ speech is optional.
Missing audio never blocks a lesson. School stops only its own lesson speech, not background audio.
