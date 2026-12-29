# BJJ combat

Each player has two move slots, separate from the four inventory slots.
Standing, the attack slot offers double-leg, single-leg and body-lock takedowns,
and the defense slot offers sprawl, frame and hip escape.
The default choices are double-leg and sprawl.
Combat goes in chains by position: a won takedown keeps the partner down, and each position has its own lists
for the top and the bottom fighter, which switch with the position (see *Positions*).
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
The pair has one fixed place for each window size, chosen only by the window shape (`combatButtonPlaces`). It never moves during play,
for hands, doors, food or school targets.
A hand that the pair would cover moves instead: straight up or down to the nearest place clear of the pair, the controls and the
other hands, or else to the nearest such place around it. The same rule moves room hands, school hands and a peer's hand.
In a tall window (height above width) attack sits right above jump and defense right above the food or push-up slot, at the size of jump.
In a wide window both sit in the row of jump: attack left of the food or push-up slot, defense left of attack.
There they shrink, down to 44 pixels wide, to stay clear of the inventory bar. In a phone window (shorter side under 600 pixels,
for example 568 × 320, 600 × 560 or 667 × 375) the inventory sits in its card, so the pair always stays in the row of jump.
In a larger window where two 44-pixel buttons do not fit in that row, for example in a 640 × 600, 700 × 600 or 800 × 600 window,
the pair takes the tall-window place above jump and the action slot.
The pair hides only when that place too lies under the clock strip or the window is smaller than 280 pixels on a side.
Both places lie low in the window, below the line where the doors end.
The selector opens right above the pair, right-aligned: a column in a tall window, a row in a short one.
Its choices keep picture and name, in the same white-and-black style.
The hint, the incoming-attack line and the result sit right above the pair, or above the open selector.
Selection shows only confirmed owner choices online.
The closest current on-screen peer within 150 world units on the side the character faces receives a gold floor marker.
Reach counts between the middles of the two bodies: two adults chest to chest are about 120 apart, so a partner who stands next to the character or one short step away is in reach.
A grab is never only an animation: with a partner in reach the attack holds that partner.
A peer at the same place counts on both sides; a peer behind is never a target until the character turns to it.
An attack checks that target again on release. A stale target refuses instead of selecting another player.
A defense during an incoming exchange addresses only that exchange's opponent.
Without a target, either slot demonstrates its move alone toward the side the character faces, with no victory or fabricated opponent.

## Positions

A won takedown starts a position for both fighters: the server keeps a hold (`CombatState.Hold`) with the pair number,
the partner, the position, the side (top or bottom), the selections and the idle time.
In each list the first move is the most common one and is selected by default. The last list holds submissions.
The fighter underneath can defend in every position, also against a submission.

| Position | Top attacks | Top defenses | Bottom attacks | Bottom defenses |
|---|---|---|---|---|
| Standing | double-leg, single-leg, body-lock | sprawl, frame, hip escape | — | — |
| Opponent down | closed guard, knee-cut pass, mount | — | — | hip escape, knee shield, technical stand-up |
| Guard | knee-cut pass, toreando pass | posture, base | armbar, triangle, scissor sweep | knee shield, hip escape |
| Side control | americana, kimura, mount | — | — | elbow tuck, hip escape |
| Mount | americana, cross-collar choke, armbar | — | — | elbow tuck, bridge |

| From | Attack | Unanswered | Matching defense | Defended |
|---|---|---|---|---|
| Standing | double-leg, single-leg, body-lock | opponent down, attacker on top | sprawl, hip escape, frame | standing |
| Opponent down | closed guard | guard, attacker on top | technical stand-up | standing |
| Opponent down | knee-cut pass | side control | knee shield | guard, attacker on top |
| Opponent down | mount | mount | hip escape | guard, attacker on top |
| Guard (top) | knee-cut pass / toreando pass | side control | knee shield / hip escape | guard |
| Guard (bottom) | armbar / triangle | submission, both stand | posture | guard |
| Guard (bottom) | scissor sweep | mount, the sweeper on top | base | guard |
| Side control | americana / kimura | submission, both stand | elbow tuck | side control |
| Side control | mount | mount | hip escape | guard, attacker on top |
| Mount | americana / armbar | submission, both stand | elbow tuck | mount |
| Mount | cross-collar choke | submission, both stand | bridge | guard, defender on top |

Another timely defense gives `escaped` and keeps the position. Two attacks on the ground in the reciprocal window draw
and keep the position. Standing keeps its matchups.
Selections reset to the first move of each list when the position or the side changes, and stay when both stay.
The standing loadout is never changed by a position.
An empty list (the bottom's attacks in opponent down, side control and mount; the top's defenses there) is refused as blocked.
In a position an attack goes only to the partner, with no reach or facing check; a defense answers only an incoming attack.
A third player cannot attack either fighter of a position. Walking, jumping and every action other than selection,
use, pause, resume and profile edit are refused while a position lasts.
A position ends after 5000 ms with no exchange, after a submission, a technical stand-up, a cancel, a pause, a disconnect
or lost eligibility of either fighter; then both stand at their own places and the 1000 ms re-attack protection covers both.
The server alone judges; `web/src/combat.ts` mirrors the table only for the lists, the names and the pictures.

The buttons show the selected move of the current list, and the selector offers only that list with the first move marked.
An empty list leaves its button in place, dimmed and without a picture; a tap shows *no attack from here* (`combatNoAttack`).
A defense tap in a position with no incoming attack shows *wait for the partner's attack* (`combatWaitAttack`).
Captions on the ground name the position reached, a reversal, a submission won (the partner taps) or lost (you tap),
and *attack blocked* for `escaped`.

## Facing

Every character keeps the side it last walked to; a new one faces right. A turn against a wall counts.
Standing in a kimono, a character shows this side in side view with its arms down, ready to fight.
Home clothes and the school uniform still face the player when they stand.
The server keeps the side per player (`ActorState.Facing`) from its move intents and shares it with peers,
so every screen turns the same side. A missing side means right.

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
Recovery shows the outcome: a winner follows to a top kneel over the taken-down player on its back (the opponent-down picture),
a sprawled double-leg shooter is flattened, a draw is a collar-tie clinch, and other results return to stance.
An exchange that opens no position ends standing, at the height of the ordinary standing picture.

Each position has one pair picture, shown between exchanges by the owner and by peers (`POSITION_FRAMES`):
opponent down (top kneel at the legs, bottom on the back), guard (top kneeling upright between the legs, bottom on the back
with the legs up round the waist), side control (top chest across the chest) and mount (top sitting on the hips).
The top fighter is placed over the hips or the middle of the fighter underneath.
A ground exchange keeps the start picture through windup, adds the key change of its move in the action
(passes slide the knee across or push the knees aside, mount steps a leg over, the sweep scissors the legs,
americana and kimura bend the near arm, the armbar swings a leg over, the triangle closes the legs, the choke crosses the hands,
the defenses post, base, shield, tuck the elbows or bridge) with the hands on the partner, and blends in recovery to the picture
of the place its result leads to; a submission or a technical stand-up ends with both standing.

The two fighters of one exchange, matched by the shared exchange number, or of one position, matched by the pair number,
are posed together (`combatFigures`).
They turn to each other. The attacker closes the gap and its hands land on the partner's grip points:

| Attack | Grip |
|---|---|
| Double-leg | One hand on each thigh |
| Single-leg | Both hands on one shin; when the attack wins, the partner's leg goes up |
| Body-lock | Both hands at the waist |

The partner answers in the same time line: an unanswered or beaten partner falls to its back and the winner kneels over it;
a sprawl lies over the flattened shooter; a hip escape frees the held leg; a frame pushes both hands against the attacker's chest;
a frame against another attack breaks the grip; two equal attacks end in a collar-tie clinch with a hand on each neck.
A lone fighter, also a practice move, faces its own side. A figure turned left is the mirror picture of the same place turned right.
Drawing shifts never change world positions; when a position ends both fighters stand at their own places.

## Eligibility

Both participants must actually wear a kimono and stand free of other activities.
An attack needs its target within 150 world units on the side the attacker faces; the server refuses a target behind as out of reach.
A defense answers the incoming exchange whatever side the defender faces.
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

The owner receives its loadout, current exchange and hold.
Peers receive only performed moves, role, phase, elapsed time and visible result, and for a position only the pair number,
the position and the side (`PublicCombatHold`), on a busy fighter.
They receive no unplayed choices, opponent identity, inventory, source identity, name or lesson data.
Positions remain authoritative world centers; vector poses only change the drawing.
Managed recovery never falls back to local combat.

## Binary contract

The additive v2 intents are CombatSelect44 and CombatUse45.
CoreState combat uses tag 9; Character public combat uses tag 12, after the released Outfit at tag 11.
The facing side is the enum `Facing` (unspecified, left, right): `Character.facing` uses tag 13 and `ActorState.facing` tag 11.
`CombatMove` values 7–22 are the ground moves; `CombatPosition` is standing 0, down 1, guard 2, side control 3, mount 4.
`CombatState.hold` uses tag 4 (`CombatHold`: id, partner_id, position, top, optional attack and defense, idle_ms);
`Character.combat_hold` uses tag 14 (`PublicCombatHold`: id, position, top).
The browser rejects a hold outside positions 1–4, a selection outside its list or a public hold on a fighter that is not busy.
Unspecified means right.
Selection accepts only a move from its slot. Explicit invalid targets refuse rather than becoming practice.
Absent combat means default idle state. Malformed present combat cannot replace accepted state.
The existing frame limits, binary validation, request replay and recipient-entry checks remain in force.
Ship the embedded browser and server together; old cached strict clients need a reload.

All captions and refusals use the four-language catalogue in `web/src/combat-texts.ts`.
Combat adds no audio and does not change existing lesson, room-music or sound-effect ownership.
