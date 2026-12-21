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

The ordinary light controls avoid inventory, school targets and nearby hands.
Selection shows only confirmed owner choices online.
The closest current on-screen peer within 75 world units receives a gold floor marker.
An attack checks that target again on release. A stale target refuses instead of selecting another player.
A defense during an incoming exchange addresses only that exchange's opponent.
Without a target, either slot demonstrates its move alone, with no victory or fabricated opponent.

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
