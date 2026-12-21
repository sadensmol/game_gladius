# BJJ combat

Each player has two move slots, separate from the four inventory slots.
The attack slot offers double-leg, single-leg and body-lock takedowns.
The defense slot offers sprawl, frame and hip escape.
The default choices are double-leg and sprawl.
These are short, non-injurious grappling exchanges. They add no strikes, damage, scores or stakes.

## Controls

A short press and release uses the chosen move once.
Holding for 400 real milliseconds opens that slot's picture-and-name selector without using a move.
Slide onto a choice and release, or tap a choice after opening.
Outside taps and Escape dismiss the selector. Cancellation, blur, resize and scene sleep clear pending input.
The selector releases movement controls and captures gameplay input without pausing shared time.
Existing movement keys and inventory digits keep their meanings.

Attack and defense are two round buttons in the bottom-right control area, in the design of the movement buttons:
a half-transparent white disc with a black rim, the black picture of the selected move and no text.
Attack sits right above jump, defense right above the food or push-up slot, at the size of jump and at least 44 pixels wide.
They never cover another button, an inventory slot, a school target, a visible hand or a door picture, whatever the door hand shows (a tap anywhere on a door reaches the door, also to show its notice): the pair moves up the right edge
in small steps instead. When a tall door leaves no free step above jump, the pair sits side by side in the lowest free row
of the right side, as far right as it can, left of jump and the food or push-up slot. It hides only when no free place is left below the clock.
The selector opens right above the pair, right-aligned: a column in a tall window, a row in a short one.
Its choices keep picture and name, in the same white-and-black style.
The hint, the incoming-attack line and the result sit right above the pair, or above the open selector.
Selection shows only confirmed owner choices online.
The closest current on-screen peer within 75 world units receives a gold floor marker.
An attack checks that target again on release. A stale target refuses instead of selecting another player.
A defense during an incoming exchange addresses only that exchange's opponent.
Without a target, either slot demonstrates its move alone, with no victory or fabricated opponent.

## Animation

Each exchange draws its own public state only: move, role, phase, elapsed time and result.
Every move has its own key poses, blended smoothly through windup, action and recovery:

| Move | Key poses |
|---|---|
| Double-leg | Level change; penetration step with the lead knee to the mat, head to the side, both arms around both thighs; drive forward |
| Single-leg | Level change; knee down, both hands clasped on one leg; rise and lift the leg |
| Body-lock | Step in chest to chest; hands locked at the waist, hips low; leg trip |
| Sprawl | Hips drop; both legs straight back and wide, chest heavy toward the partner, arms pressing down; hop back to stance |
| Frame | Hands up; both forearms out at chest height, hips back, legs staggered; step back to stance |
| Hip escape | Sit down; post one hand, slide the hips away; technical stand-up |

A defender without a response waits in a guarded stance.
Recovery shows the outcome: a winner follows to a top kneel, a taken-down player falls to the back with guard frames
and stands up technically, a sprawled double-leg shooter is flattened, a draw is a collar-tie clinch, and other
results return to stance. Every exchange ends standing, at the height of the ordinary standing picture.
Each screen turns a fighter toward the nearest other fighter within 75 world units, from positions it already draws;
with none, the fighter faces right. A figure turned left is the mirror picture of the same place turned right.
Drawing shifts never change world positions.

## Eligibility

Both participants must actually wear a kimono and stand free of other activities.
Choosing a kimono color in character settings does not mean wearing it.
Rest, jumping, push-ups, washing, unfinished item use, menus, lessons, warm-up, hydration recovery and door transitions block combat.
Phone and household viewers also block the local combat controls.
Combat blocks unrelated gameplay actions until recovery ends.

The same rule applies in all eligible rooms, streets, trains and occupied lift cabins.
Existing place, station, floor, train-run and reciprocal visibility boundaries remain unchanged.
Private apartments allow solo demonstrations only.
TECH-174 owns uniform equipment and school admission.
Combat uses `EffectiveOutfit().CanFight()` on the server and `clothingEligibility(outfitOf(owner.actor)).fighting` in the browser.
School uniform and home clothes block initiation and receipt. Lost eligibility cancels both participants during windup.
Actual merged uniform interoperability still requires fresh integration evidence.

## Server timing

The server measures receipt time, not client clocks or animation callbacks.

| Phase | Total real elapsed time |
|---|---|
| Windup and defense window | 0–899 ms |
| Reciprocal attack window | 0–149 ms |
| Action and resolved result | 900–1349 ms |
| Recovery | 1350–1949 ms |
| Ordinary eligibility | from 1950 ms |
| Any attack on the released target refused as busy | 1000 ms after the exchange ends |

Only one response counts. Repeated use never queues another exchange.
After an exchange ends, settled or cancelled, no player can start a new exchange on its target for 1000 real milliseconds (`combatReattackWindow`).
Attackers who take turns therefore cannot keep the target frozen: it gets free ticks to move or act.
The protection belongs to the target only. The starter gets no window; the target can still act at once, including attacking the starter.
An unanswered attack wins; the recipient loses.
A matching defense gives both participants `defended`. Another timely defense gives both `escaped`.

| Attack | Matching defense |
|---|---|
| Double-leg | Sprawl |
| Single-leg | Hip escape |
| Body-lock | Frame |

For simultaneous attacks, double-leg beats body-lock, body-lock beats single-leg, and single-leg beats double-leg.
Equal attacks draw. Receipt order does not change the matchup.
Age, gender and belt never decide a winner.
These simplified game matchups do not promise real-world technique outcomes.

## Lifecycle and privacy

Pause, disconnect, replacement attachment and lost eligibility cancel unfinished windup for both participants.
Automatic lift arrival cancels unfinished combat without delaying the captured journey.
Cancellation awards no win. Already resolved results stay resolved.
Paused owners retain recovery until explicit resume; their partners recover normally.
Both candidates validate before either commits, including response and cancellation changes.
Exchange advancement uses stable exchange order. A failed participant cannot commit only its partner's combat progress.

The owner receives its loadout and current exchange.
Peers receive only performed moves, role, phase, elapsed time and visible result.
They receive no unplayed choices, opponent identity, inventory, source identity, name or lesson data.
Positions remain authoritative world centers; vector poses only change the drawing.
Managed recovery never falls back to local combat.

## Binary contract

The additive v2 intents are CombatSelect44 and CombatUse45.
CoreState combat uses tag 9; Character public combat uses tag 12, after the released Outfit at tag 11.
Selection accepts only a move from its slot. Explicit invalid targets refuse rather than becoming practice.
Absent combat means default idle state. Malformed present combat cannot replace accepted state.
The existing frame limits, binary validation, request replay and recipient-entry checks remain in force.
Ship the embedded browser and server together; old cached strict clients need a reload.

All captions and refusals use the four-language catalogue in `web/src/combat-texts.ts`.
Combat adds no audio and does not change existing lesson, room-music or sound-effect ownership.
