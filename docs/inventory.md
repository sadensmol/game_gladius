# Inventory

The player has four fixed slots. Each slot holds one object or food portion.
There are no automatic stacks. Two apples from different sources use two slots.
A blue frame marks the selected slot. Its object follows the character's hand or lap.
Tapping the selected occupied slot again clears the hand without removing any belongings or changing water amounts, even when all four slots are occupied.
Tapping an empty slot also clears the hand without removing any belongings.
While slots are visible and an occupied slot is selected, a non-interactive localized hint near the bar explains the selected-slot gesture.
During unfinished food, drying or brushing use, tapping the selected slot keeps selection and progress and shows the busy notice.
Desktop number-row and numpad keys1–4 use the same selection path. Keys5–9 and0 address unavailable slots and change nothing.
Each desktop slot shows its key below it. Text fields, editable content, modifiers, repeated keydown, settings and blocked controls cannot select.

## Phone inventory button

A window whose shorter side is under 600 px is a phone window, in portrait and in landscape.
There the slots, the caption and the hint leave the room. A round inventory button in the movement-button style sits right above the left movement button.
The button shows the carried item's picture, or an empty bag when the hands are free.
A tap on the button opens a light card centred above it, below the clock strip and the top reminder line, clear of every round control.
The card holds the caption, the four slots in one row, the desktop key under each slot, the free-hands hint and a close mark in its top-right corner.
The caption gets the room of the bar caption (280 px) beside the close mark, or the whole card width less the close mark in a narrower window. A long translation wraps onto a second line before its font gets smaller.
The card closes on a second tap of the button, on the close mark or on a tap outside it. That outside tap does nothing else.
A slot tap in the card uses the ordinary selection path. An applied selection closes the card; a refused tap keeps it open with its notice.
Turning the phone keeps the card open or closed and lays it out again. Wherever the slots are hidden, the button is hidden too and the card closes.
With the card closed, the selected item's action shows right of the button; it hides while the card is open. Club and school lessons keep their own action places.
Desktop keys 1–4 select with the card open or closed. Windows of 600 px and more keep the always-visible bar.
The card is presentation only: opening and closing it saves nothing and sends nothing to the server or to other players.

## Sources and returns

Open furniture and approach its item hand to take an object.
The fridge, both kitchen cabinets, washbasin cabinet, wardrobe towel and cooked stove dishes use the same inventory.
The fridge holds raw pasta, apple, milk and ready-to-eat cake, each with its own source hand.
The bedside table holds cookies and a small phone, each with its own hand. An apple lies on the home street.
These sources are separate from the kitchen cookies and fridge apple.
The kimono, selected worn belt and school uniform remain clothing, not inventory entries.
Switching or removing outfits changes no slots, selected item, source ownership or water amount.

A pickup fills the first empty slot and selects it. It never returns another object automatically.
An owned source hides its object but keeps its nearby return hand.
Tap that hand to return that exact object, even when another slot is selected.
The source then shows the object again. A source cannot supply a second copy while its object remains owned.
Food sources replenish after consumption, as before. A full bag leaves the refused source unchanged.
After a full refusal the player still walks, selects slots, opens settings and leaves through the place's door, without a reload.
The full-inventory notice explains the refusal in the selected language.

## Use and cooking

Combat uses separate controls and never changes inventory entries or their selected slot.
Unfinished item use and combat exclude each other: [combat.md](combat.md).

The selected food offers Eat and the existing food-picture button.
Eating takes 1.5 active real seconds. Repeated taps cannot restart it or eat another slot.
While it runs, pickup, return and selection cannot replace that portion. A notice explains the refusal.
The character can eat food in other rooms, subject to the existing activity restrictions in [rooms.md](rooms.md).
Raw pasta, soap, shampoo, towel, toothbrush, phone, plate and mug have no eating action.
Selected raw pasta offers Cook beside an available kitchen stove. Selected soap offers Wash hands beside a sink or washbasin.
These actions recheck selection, activity and reach on activation. Washing preserves soap and all neighboring slots.
Connected callbacks enqueue intent only; complete confirmed owner state supplies inventory and saves. Queue acceptance is not possession or completion.

The stove cooks selected raw pasta only. Pasta in an unselected slot stays there.
Cooking removes that one raw portion and leaves all other slots unchanged.
The stove retains its existing game-clock preparation time and one-dish lifecycle.
Taking another object never returns an owned cooked dish to the stove.

### Fridge cake and pasta

Cake is a separate frosted cake, not the stove pie or restaurant apple pie.
It uses the existing selected-food action and 1.5-active-second eating animation.
The four languages name it ნამცხვარი, Торт, Торт and Cake.
Its source is `kitchen.fridge.cake`; raw pasta keeps `kitchen.fridge.pasta`.
Taking cake fills one free slot and selects it. Its source stays hidden until explicit return or consumption.
Full or busy refusal changes neither the source nor another possession.
The selected cake finishes once; it does not clear or restart a pending stove dish.

Take raw pasta from its fridge hand, select it, use the stove, and take the ready pasta after three game minutes.
The cooked portion uses `kitchen.stove.cookedPasta`. Eating it leaves an owned cake and every unrelated slot unchanged.
A full inventory leaves ready pasta on the stove. Cake needs no cooking and is not a new stove recipe.
The catalogue has sixteen household item kinds, including the phone, reusable toothbrush and finite water bottle, and the six restaurant dishes.

## Restaurant

The table hand still eats the next served dish. Take away transfers the next served portion into one slot.
It appears only near a served table, outside an unfinished table meal.
Successful transfer removes that portion from the tray. Full or busy refusal changes neither the tray nor the inventory.
All six dishes use the same carry and food-use path outside the restaurant.
Four empty slots accept four portions of a six-dish order. The other two stay on the tray.
Uncollected portions and unfinished preparation survive room visits during the current game.
Preparation advances in active real time even while the player is outside the restaurant.

## School café

School serves existing apple and milk kinds as source-less portions. These are not objects from the home fridge.
Each serving uses the current acquisition transaction, selects one free slot, and preserves every full/busy refusal rule.
The ordinary save decoder already accepts these entries; no field, source identity or migration changes.
School food can be eaten while walking or seated, outside active questions/drills and the serving tray.
An unfinished portion refuses a teacher start. School never replicates food, selection or partial use to another player.

## Isani shopping centre

Inside the Isani shopping centre (`isaniShopping`), the nearby counter opens a localized catalogue offering source-less apple and milk portions without prices or currency.
Choosing an item and confirming Take runs the same `takeItem` transaction, granting one portion per activation into the first free slot and selecting it.
Full-inventory and unfinished-use refusals show the ordinary localized notice without mutating any slot.
Received items stay private to the player, survive exit and both settings screens (including unfinished consumption), and can be carried and eaten outside.

## Device save and lifecycle

The browser stores belongings under `gladius.inventory`, separately from character answers, language and audio settings.
The record holds four slot positions, optional selection and optional unfinished-use progress.
Each source-backed entry includes its source identity. Validation rejects unknown kinds and mismatched or duplicate sources.
Invalid fields default independently. Loading does not repair or overwrite the original record.
Accepted changes save immediately. Room exits and settings checkpoint unfinished use without advancing it offline.
If storage refuses a write, the current in-memory inventory remains usable.
Cake adds an allowed item/source pair, not a new save field or version.
Existing pie, pasta and other source identities remain unchanged; loading does not migrate or refill any slot.
Cake uses the same selection and unfinished-use fields, including when it occupies a nonzero slot.
The decoder rejects duplicate or mismatched cake sources independently and retains unrelated valid entries.
A new launch retains the intro. Solo time starts on Monday at 8:00; joining shared play adopts the server calendar.
The inventory save is independent of that calendar and is not a whole-game save.
Restaurant orders and obsolete stove timestamps do not restore across a browser reload.

Room transitions carry the complete inventory and current restaurant order explicitly.
An explicit fresh scene start without inventory data is not a settings-return operation.
The combined implementation uses TECH-138's actual sleep/wake lifecycle for both settings screens.
The retained scene keeps its live inventory, use progress, cooking and restaurant order, including when a browser save fails.
The inventory bar stays in viewport coordinates while TECH-139 scrolls the gym's world and carried character.
Combined settings/scrolling/input verification remains required before acceptance; the current merge is not that proof.
The combined renderer uses TECH-142's actual selected-belt implementation; equipment/inventory proof remains required.
The combined implementation uses TECH-140's actual game-wide clock and binary session, including private-room membership and reconnect.
Its calendar and world duration continue in shared mode while one player opens settings.
Inventory consumption, restaurant preparation and table eating still advance only through local active real-time updates.
The stove's three-game-minute deadline follows the common calendar. Actual shared advancement can finish it while local presentation is paused.
Calendar-source corrections rebase its start timestamp without creating or erasing preparation duration.
Cooking and arrival data carry their correction origin across queued room transitions; those fields are not inventory-save fields.
The selected belt uses the reviewed appearance field and refreshes a remote actor when the selection changes.
Inventory contents, slot selection, source identities and partial use never enter multiplayer presence messages.
Actual shared-time/private-state and equipment/inventory proof remains required; upstream implementation is no longer missing.

## Water bottle

The fridge bottle is `waterBottle` from `kitchen.fridge.waterBottle`, with twelve sips on its first pickup.
Its typed entry retains integer `remainingSips`. Drink changes that entry by one sip without removing the bottle.
Empty bottles remain owned; partial and empty contents survive room/settings changes and valid device saves.
Missing or malformed saved contents default to zero. They never create a full bottle on loading.
Returned non-full kitchen contents use optional `storedWaterSips`; unrelated inventory operations preserve that field.
A held kitchen bottle takes precedence over stale kitchen returned-source data. The writer omits zero held contents and full returned contents.
Only explicit Refill at the kitchen sink restores twelve sips. Returning and retaking preserve the amount.

The inventory bar routes contextual actions independently of slot visibility and lesson answers.
Practice can drink from an unselected bottle while retaining the selected item.
The food adapter keeps its original Eat restrictions. Water is not food and never uses whole-portion consumption.
Hydration follows the existing correction-free world duration, not food-animation time.
Intervals, eligible activity, recovery and source-extension constraints: [hydration.md](hydration.md).

### Shop sources

The exact additive pairs are `waterBottle/varketiliShop.water`, `apple/varketiliShop.apple`, `cookies/varketiliShop.cookies` and `soap/varketiliShop.soap`.
Household and outdoor source identities stay unchanged. Source-less bottles and mismatched or duplicate sources remain invalid.
Loading preserves each valid slot, selection and unfinished food/dry/brush use independently; it never writes repairs.
Shop bottles keep their canonical remaining amount. They never borrow, overwrite or consume kitchen `storedWaterSips`.
The existing acquisition operation keeps complete entries, fills the first hole and selects it after busy/duplicate/full guards.
Ordinary source returns remove only the exact owned source, even when another slot is selected; unfinished use refuses changes.
Every shop-water return leaves the complete inventory unchanged. There is no full-bottle exception or shop water cache.
In connected managed play, shop purchases (`shop-buy`) and ordinary returns (`shop-return`) run through `internal/shop` on the authoritative server and confirm via owner-private snapshots: [shop.md](shop.md).

## Household activities

The towel remains `towel` from `toilet.wardrobe.towel`. The toothbrush is `toothbrush` from `toilet.washCabinet.toothbrush`.
Both use normal acquisition, selection, explicit source return and device saving. Full refusal leaves the source and every possession unchanged.
The selected towel offers Dry for two active seconds; the selected toothbrush offers Brush teeth for three.
Completion clears only unfinished use. It keeps the same item, slot, selection and source identity.
Neither reusable item is food. Food-only `startItemUse` does not start household use.

`startHouseholdUse(inventory, 'dry' | 'brush')` starts only the matching selected item, with no active use.
The existing use lock prevents pickup, return, selection, eating or a repeated action from replacing or restarting that item.
It also refuses drinking or refilling until household use finishes. Household completion preserves held bottle contents and any returned-source water amount.
`advanceItemUse` advances either activity using eligible local frame time, not calendar or shared-world duration.
Room changes retain progress; settings retain the actual live scene even when browser writes fail.
Valid device saves retain progress through the actual initial Done path, without offline advancement or a whole-game save.

Household use starts during ordinary standing or walking play, anywhere the item is carried. Walking, jumping and travel remain available.
Seated or covered rest, washing, menus or served-table meals, push-ups, warm-up, active lessons, settings and opening a door pause it.
The school café chair, serving tray and sink follow the same restrictions. Internal school-door transitions also retain and pause household progress.
Club hydration recovery also pauses household use without consuming its item or crediting the missed frame to its local timer.
The normal carried pose replaces the household pose during those restrictions. Resume keeps the remaining active time.
The existing localized refusal notices explain busy inventory and restricted activities. Both action labels exist in all four languages.

Saved `using` optionally adds `kind: 'dry' | 'brush'`; untagged records remain food-only.
For example, invented progress for an existing towel identity is `{"slot":2,"elapsedMs":400,"kind":"dry"}`.
Validation requires a matching selected item and finite nonnegative progress below its activity duration.
An unknown tag, a household tag on food, invalid progress or a mismatched slot drops only the invalid use.
Duplicate or mismatched toothbrush sources do not discard unrelated valid entries. Loading never writes a repaired record.

The real action interface is `ContextualItemAction`, with a localized `label` and a `use` callback.
The inventory bar accepts it through `show(inventory, { slotsVisible, action })` independently of visible slot controls.
Optional `actionX` and `actionY` position the action's visible label and hit target together in viewport coordinates.
The club keeps its 44-pixel food action at least eight pixels clear of the 44-pixel Practice target.
Near the street find, the action moves beside its visible hand, or above it when horizontal room is insufficient.
The hand stays enabled and independently reachable; selecting or using food never disables the source globally.
Contextual actions draw above world hands but below lesson controls. Their visibility and activity gates still apply.
The adapter's `targets()` reports its currently visible hit areas so peer-hand placement follows the same geometry.
That adapter routes a callback; the household consumer owns eligibility, animation and non-consuming completion.
Household actions reuse its viewport target and move above nearby world hands when needed.
Food completion still removes only its portion. Household completion never removes its entry.
Household items, source identities, selection and activity progress remain outside multiplayer presence messages.

## Bedside phone

The phone uses kind `phone` and source `bedroom.bedsideTable.phone`.
The actual bedside-table branch creates both phone and cookies with independent source hands.
The phone follows normal acquisition, selection, explicit return and save validation.
It is not food and never enters the consuming food-use timer.
Its selected contextual action opens only while grounded and standing in an actual train room.
Closing its local picture viewer leaves the same phone entry and selection intact.
Both settings routes retain the same viewer and picture, even if device saving fails.
The phone adds an allowed kind/source pair, not another inventory field or save version.
Private belongings and activity details stay outside multiplayer messages; only the existing busy flag changes.
Full phone rules and human verification: [phone.md](phone.md).
