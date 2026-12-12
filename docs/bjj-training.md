# BJJ training

Gladius is exclusively Brazilian jiu-jitsu. Every request uses the BJJ context, including the street and gym.
Use BJJ techniques and combat rules only. Never add strikes.

School No. 98 reuses this practice with five selected movement sequences: [school.md](school.md).
Its calendar gate and five-lesson progress do not change the club's default sequence, greeting, warm-up or late push-ups.
Each school success credits only its own lesson after the final movement finishes.

## The lesson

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

## Repetition

One tap selects one movement. The character performs it before another answer can count.
The player's age and gender affect its movement speed. Appearance and kimono follow the chosen character.
During practice, the character also wears its chosen belt, unless the player chose no belt.

The correct order is Frame, Hip escape, Technical stand-up.
The lesson shows progress through three answers. Success follows the third completed correct movement, not its initial tap.
A wrong movement finishes, gives retry feedback and resets the answer to Frame.
Taps during a demonstration or an unfinished movement do not queue answers.
There is no score, penalty or saved lesson record.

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
The clock remains visible. Solo time stops while the training scene sleeps; shared server time continues.
The character hides public presence before settings open but keeps game membership and clock updates.
Resizes still update layout, but cannot publish presence or permit interactions while settings are open.
Only an explicit wake refreshes the character and publishes a new place entry. The lesson keeps its progress throughout.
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
Classmates remain in place. Practice and Watch again never restart arrival or warm-up.
The lesson uses the explicit character setup return mode and shared audio controller.
Initial setup explicitly uses ordinary mode; in-game settings explicitly retain the running scene.
Trainer and lesson speech follow the independent sound-effects switch. Replay and exit dispose only their owned voices.
Settings keep music continuous, pause current speech and stop location ambience; returning resumes enabled speech and ambience.
