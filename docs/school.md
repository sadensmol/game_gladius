# School No. 98

School No. 98 is a fictional BJJ teaching place in Avlabari. Its location and routine do not describe a real child's school.
The ordinary game shows its name and the arrival goal, 14:20, directly below the top clock.
Its dedicated HUD scene owns that label, independently of room drawings, floor numbers and metro signs.
The clock reserves a second top row for it. Place signs and notices stay below both rows.
The reminder stays static after arrival and after all five lessons; lesson feedback uses its separate display.
The same HUD runs in every ordinary room. Active practice and character settings hide it until ordinary play resumes.
Room shutdown stops its display; the next room relaunches the registered HUD. Rotation resizes its own label.
Practice and Next lesson stay clear of this top reminder, with separate touch targets at least 44 pixels high.
During a lesson, its number and completed-lesson count appear in the practice header instead of covering the picture-and-name choices.
Between lessons, the school's arrival and completed-lesson summary stays above its action button.
The intro remains the first screen. School adds no character field or saved attendance history.

## Route and appearance

- From Avlabari's platform, take the stairs to its first city street. The school stands in the middle.
- The existing corner still leads to the cathedral. Isani's shopping centre and 300 Aragveli's memorial remain unchanged.
- A character living at Avlabari sees the same school on its home street instead.
- A book and the digits 98 identify the flat vector facade. Street scenery has no new words.
- Come close to its door to see the hand. Tap the hand or door to enter. A distant tap shows Come closer.
- The interior has a light wall, a book panel, mats and a door on the left.
- The exit returns to the original street, including after character settings. The kimono and carried item remain with the character.

## Arrival and timetable

The arrival target and the lesson opening are 14:20 of the common game calendar, every day, including weekends.
Arrival means the school room opens after the ordinary door animation.
First entry at exactly 14:20, or earlier, is on time. One game millisecond later is late.
Later entries keep the first result. Lateness carries no punishment and does not remove any lesson.

The player can explore the school early. Practice before opening shows a localized notice naming 14:20.
No lunch item or eating action is required. Lessons have no fixed finish times or mandatory breaks.
The player starts each lesson explicitly. Next lesson starts the next demonstration after a success.

## Five playable BJJ lessons

Each lesson demonstrates three solo movements. The player repeats them using the existing five movement choices.

| Lesson | First | Second | Third |
|---|---|---|---|
| 1 | Frame | Hip escape | Technical stand-up |
| 2 | Bridge | Hip escape | Technical stand-up |
| 3 | Frame | Bridge | Hip switch |
| 4 | Hip switch | Frame | Hip escape |
| 5 | Bridge | Hip switch | Technical stand-up |

The movements, pictures and speech follow [bjj-training.md](bjj-training.md). There are no strikes or partner submissions.
Each demonstration slot takes 1.8 real seconds. Each player movement takes 1.5 real seconds, adjusted for character abilities.
Answers and retries have no time limit. Wrong answers reset the current three-answer attempt, not completed lessons.
Only the final correct movement's completion credits a lesson. Rapid taps cannot queue answers or credit it twice.
Replay restarts only an unfinished lesson. A completed lesson offers Next lesson, not Replay or Practice.
After the fifth success, the school announces completion and offers no sixth lesson.

## Close, settings and daily progress

- Close restores walking and the exit. It does not credit an unfinished attempt.
- Leaving discards the unfinished attempt. Returning keeps completed lessons and first arrival for that day.
- Both settings screens pause an active lesson, its speech and its input. Done or Back resumes the same attempt.
  Character settings apply the changed appearance without resetting the lesson or its original exit street.
- Rotation preserves answers and demonstration position. A zero-sized window suspends practice animations.
- Natural midnight clears the daily programme and cancels stale answer callbacks. An inside character starts a new arrival record.
- The new day's lessons wait for 14:20 again. A fresh launch starts with no school credits.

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
