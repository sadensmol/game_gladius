# Drinking water and training

## Bottle

The kitchen fridge has one drinking-water bottle, with a blue cap and a water-drop label.
Open the fridge and approach its hand to take it into the existing four-slot inventory.
A fresh kitchen bottle holds twelve sips. A full bag or unfinished food use refuses pickup without changing its contents.

The selected bottle offers Drink during ordinary play, except covered rest, warm-up, push-ups, settings and an open restaurant menu.
Each tap spends one sip immediately. It keeps the same bottle, source, slot and selection.
An empty bottle remains owned. Drink explains that it needs water instead of granting a sip.
Food, milk and restaurant drinks do not count as training water.

Near the kitchen sink, a selected partial or empty bottle offers Refill instead of Drink.
Refill restores twelve sips explicitly. The character must stand free of other item use and door transitions.
The sink's ordinary hand still washes hands. Washing never refills a bottle.
Returning, selecting, visiting rooms and opening settings never refill water.

## Training intervals

Club Practice requires three successful sips per twelve eligible game minutes.
Demonstrations, choosing answers and performing movements count. Greeting, warm-up, late push-ups and ordinary idle time do not.
School lessons, travel and other rooms do not count toward club hydration.
Replay, Close and success retain the current interval and sip credit for the running game.

During practice, Drink uses the owned bottle even when another slot remains selected.
It never eats the selected food, answers a movement card or enables walking.
The header keeps Drink between Watch again and Close. The water status shows sip credit, remaining time and bottle contents.
After ten eligible minutes, an unmet requirement also shows a reminder.
Three sips satisfy the current interval only. Further sips spend water but cannot prepay later intervals.
The next interval starts with no credit.

## Missing training

At an unmet twelve-minute boundary, the player feels unwell and sits out for three game minutes.
An absent, empty or ignored bottle produces the same consequence.
The lesson keeps its answers and unfinished movement, but stops its poses, owned speech and answer input.
The resting player cannot walk, jump or high-five. Close and settings remain available.
No answer completes and no success occurs during rest.

Recovery advances while the club remains visible and active, even after Close.
Leaving retains the remaining rest for the next club visit.
Drinking during rest credits the next interval, up to three sips, but never ends rest early.
After recovery, the unfinished lesson resumes. Enabled speech resumes only when settings and recovery both permit it.

## Time and private state

Hydration reads `GameClock.worldTime().elapsedMs` from the game's existing registry clock.
One game minute equals `MINUTE_MS`, or 1000 game-time units.
At normal speed, a twelve-minute interval takes 36 real seconds and recovery takes nine real seconds.
Calendar corrections on joining or reconnecting contribute no hydration duration.
Duplicate snapshots cannot count time twice.

Both settings screens and a zero-sized view exclude their local paused span.
Sip credit, interval progress, bottle contents and recovery remain intact on return.
Shared server time continues throughout. Hydration never changes the clock's pace, membership or calendar.
Scenes carry the current hydration state through room transitions; it is not a whole-game device save.
A fresh launch starts a new activity sequence but loads the last successfully saved bottle amount.
Failed writes preserve the running game's memory, not unsaved data after reload.

Inventory, source identities, water amounts and hydration phases travel only in owner-private v2 snapshots (`OwnerSnapshot`), never in peer `Players` or roster messages.
Peers receive only the public pose and generic busy flag while recovering, with no illness details.

## Save and source contract

The canonical item is `waterBottle`; its `WaterBottleSource` is exactly `kitchen.fridge.waterBottle` or `varketiliShop.water`.
A held entry contains its original recognized source and an integer `remainingSips` from zero to twelve.
A fresh pickup explicitly initializes twelve. Missing or invalid saved held amounts default to zero, never twelve.
The writer omits the zero amount. The decoder retains the empty bottle and unrelated valid slots without writing repairs.
Duplicate or mismatched sources remain invalid.

Returning this kitchen bottle records its non-full amount in optional `storedWaterSips`.
Zero remains explicit; absent or full returned contents use the twelve-sip source default.
Taking that source again restores its recorded amount and removes the returned-source field.
Other inventory operations preserve returned contents. A valid held kitchen bottle takes precedence over stale kitchen returned-source data.

`storedWaterSips` belongs only to the kitchen source. A shop bottle neither consumes nor replaces that cache.
Kitchen and shop bottles can occupy separate slots with different remaining amounts; duplicate checks compare exact sources.
The decoder retains the shop source and defaults invalid amounts to zero without writing a repaired device record.
The existing writer retains each bottle's source and nonzero amount. An omitted zero amount restores as the same empty bottle.
Taking, drinking and explicit refilling preserve the complete entry and unrelated state, including household use and kitchen returned contents.
The existing `returnItem` refuses every non-kitchen bottle unchanged, including shop bottles with zero, partial or twelve sips.
There is no shop returned-water cache or successful water Return; both the catalogue and server (`hydration.WaterSource("varketiliShop.water")` with `Returnable = false` and `shop.Gate`) refuse shop-water returns unchanged.
Connected play runs server-authoritative hydration via `hydration.Register(runtime)` (`HydrationDrink` 70, `HydrationRefill` 71, `HydrationSuspend` 72, `HydrationContinue` 73) and owner-private `HydrationState` snapshots; shop acquisition uses `shop.Register(runtime)` ([shop.md](shop.md)).
