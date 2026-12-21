# BJJ training

Gladius is exclusively Brazilian jiu-jitsu. Every request uses the BJJ context, including the street and gym.
Use BJJ techniques and combat rules only. Never add strikes.

School No. 98 reuses this practice with five selected movement sequences: [school.md](school.md).
Each school drill follows a correct short BJJ question and an explicit Continue; school does not change the club's default practice flow.
Its calendar gate and five-lesson progress do not change the club's default sequence, greeting, warm-up or late push-ups.
Each school success credits only its own lesson after the final movement finishes.

## The lesson

The separate attack/defense slots do not answer lessons or grant lesson credit: [combat.md](combat.md).
Active lessons and combat cannot overlap.
Club participation requires the worn kimono, not merely a selected kimono color or belt.
The clothing gate applies before entry preparation and rechecks explicit training actions.
School-uniform educational lessons remain the separate school curriculum, without club training or fighting eligibility.

Practice becomes available after the full club warm-up and the trainer's final start phrase finish.
A late player completes all hundred push-ups before the greeting starts that same warm-up.
The player starts the lesson explicitly with Practice; arrival does not start it automatically.

The orange-kimono coach demonstrates these three solo movements in order:

1. Frame: bend the arms and protect space with the forearms, without punching.
2. Hip escape: lie on the back or side, plant a foot and move the hips away.
3. Technical stand-up: post a hand and the opposite foot, withdraw the free leg and stand.

Each demonstration has a movement and a short rest, for 1.8 seconds in total.
Only after all three demonstrations do the five picture-and-name choices appear at the bottom.
Their order stays fixed: Frame, Hip escape, Technical stand-up, Bridge, Hip switch.
A bridge raises the hips from planted feet while lying on the back.
A hip switch turns the hips and changes the position of the bent legs while seated.
These are grappling movements, not kicks, strikes or partner submissions.

Each choice has its own original, wordless vector picture of the movement, a mat and a localized name.
The pictures distinguish protective forearms, a hip escape, a posted stand-up, a raised bridge and a seated hip switch.
The coach uses preparation, action and recovery poses with changing limbs, not only a rotated body.
The renderer anchors the full limb outline to the mat while the body turns.

## Demonstration space

After the back rolls, the same four classmates walk into two staggered rows beside the lesson player's reserved area.
Their age and gender control their walking gait. Practice and replay keep these people instead of adding another group.
On Practice, the group moves into its demonstration places beside the player, away from the coach's moving limbs.
The lesson shows separate blue and yellow mat areas for the coach and the students.

The five picture-and-name cards stay together at the bottom, in the same order.
Narrow screens use two rows only when enough height remains for the header and actors.
Short landscape screens use one compact row, leaving the actors visible and Replay and Close separate from the cards.
Lesson buttons have separate touch targets of at least 44 by 44 browser pixels.
Replay and Close stay below the clock, between reserved areas for the two corner settings controls.
Their visible buttons and touch targets stay separate, including in school lessons and after rotation.
Long command labels wrap inside their buttons. Instructions stay above the actors.

## Larger gym

The gym has a finite floor three times the usual room width: 2,400 reference units.
The entrance and exit stay at its right wall. The training area stays beside that entrance.
Outside an active activity, the existing left and right buttons walk through the gym and the view follows.
The character stops at the real walls. Walking back reaches the same door, with its hand on that door.
The door still refuses exit during push-ups, warm-up and an active lesson.

The view frames the warm-up group during preparation and the coach and students during practice.
The clock, settings, movement controls and lesson tray do not scroll with the floor.
Desktop arrows use that same walking and following view. Space selects the nearest visible projected hand,
including a reachable online peer, without bypassing the activity's refusal rules.
Practice stays clear of the ordinary school-goal HUD at the top of the window.
Close and success restore ordinary drawing and following at the character's retained world position.
Rotation changes the view, not the character's distance from the gym door.
A zero-sized window suspends movement and activity time until the window becomes visible again.

World position and view offset are separate. Multiplayer uses the same full gym coordinates
for the local player, remote people and interaction reach, then projects them into each device's view.
View changes alone must never change the normalized position sent to another player.
Lesson staging changes only the local demonstration view, not the player's shared world center.
Gathering, demonstration and remote animation use elapsed active-play time, independently of each player's game clock.

## Repetition

One tap selects one movement. The character performs it before another answer can count.
The player's age and gender affect its movement speed. Appearance and kimono follow the chosen character.
During practice, the character also wears its chosen belt, unless the player chose no belt.

The correct order is Frame, Hip escape, Technical stand-up.
The lesson shows progress through three answers. Success follows the third completed correct movement, not its initial tap.
A wrong movement finishes, gives retry feedback and resets the answer to Frame.
Taps during a demonstration or an unfinished movement do not queue answers.
There is no score or saved lesson record. Club hydration can interrupt participation: [hydration.md](hydration.md).

## Water and missed training

The club requires three sips per twelve eligible game minutes of active practice.
Drink remains separate from Watch again, Close and the movement choices, even with inventory slots hidden.
The header shows water contents, sip credit and remaining time; an unmet ten-minute count shows a reminder.
Missing the deadline makes the character sit out for three game minutes with paused lesson poses, answers and owned speech.
Rest keeps the unfinished lesson and cannot grant success. Close, replay, settings and room visits do not reset hydration.
Both settings screens and zero-sized views exclude their paused duration without changing shared time.
School lessons keep their separate timetable and do not acquire mandatory hydration breaks.

## Replay, settings and exit

Watch again stops only the current lesson speech and repeats the same demonstration from zero.
Close resets the lesson and restores the ordinary club controls and coach pose.
Success also restores the ordinary controls. Practice can then start another fresh lesson.
During an active lesson, Close remains available and the movement arrows stay hidden.
An exit tap shows the global notification asking the player to close practice first: [notices.md](notices.md).

Both settings buttons pause the same club and lesson instead of replacing them: [settings.md](settings.md).
Done returns to that lesson with its elapsed time and answers intact, using the changed character.
Back from game settings also continues the same lesson. Settings never provide a shortcut home.
The lesson pauses its owned speech during settings and resumes it on return, unless the player turned sound effects off.
Gathering and demonstration poses also pause. Hidden-room resizes change projection only, never elapsed movement or answers.
The clock remains visible. Solo time stops while the training scene sleeps; shared server time continues.
The character keeps public presence, marked busy, while settings pause its actions; membership and clock updates continue.
Resizes still update layout, but cannot publish draft edits or permit interactions while settings are open.
Only explicit wake refreshes validated appearance and resumes controls. The lesson keeps its progress throughout.
Leaving the club disposes the lesson; another entry follows the ordinary preparation and starts with no lesson answers.

## Language, audio and screen

All labels, instructions and feedback use Georgian, Russian, Ukrainian or English: [language.md](language.md).
The coach has local recordings for Watch, Your turn, Try again and Success, with the existing voices.
Missing audio never blocks a lesson or hides its text. Replay and cleanup stop only lesson-owned sound instances.
The lesson reuses the shared audio wake hook. It never stops or resets the sound manager or background audio.

Rotation changes placement, not lesson state. A zero-sized window suspends advancement until a visible size returns.
The top clock strip stays clear. The five choices use picture-and-name touch buttons, not text inputs.

## Shared club preparation and settings

The practice readiness condition follows the integrated group warm-up and its final trainer phrase.
Classmates remain present and gather beside the player. Practice and Watch again never restart arrival or warm-up.
School lessons keep their own sequence, completion and calendar gates. Their current lesson number appears in the practice header.
The separate ordinary school-goal HUD hides during active practice and character settings, while the clock remains above both scenes.
The lesson uses the explicit character setup return mode and shared audio controller.
Initial setup explicitly uses ordinary mode; in-game settings explicitly retain the running scene.
Trainer and lesson speech follow the independent sound-effects switch. Replay and exit dispose only their owned voices.
Settings keep music continuous, pause current speech and stop location ambience; returning resumes enabled speech and ambience.
