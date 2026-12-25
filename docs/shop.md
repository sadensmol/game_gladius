# Varketili shop

The large grocery shop belongs on Varketili's first street.
A Varketili resident sees its facade on the home street instead.
The playground landmark, metro entrance, house door and street corner keep their original routes.
The facade uses grocery pictures, not new street words.

## Geometry and interaction

The facade uses a 460×280 reference drawing.
Its actual doorway is the local box `(155,100,150,180)`, not the whole facade.
The current 3200-unit street places the facade at `(1970,140,460,280)`.
Its world aperture is `(2125,240,150,180)` and the hand centers on `(2200,330)`.
The street projection moves the drawing, doorway hit area and hand together as the view follows the character.
Reach is strictly less than 75 reference units horizontally.
A distant doorway tap explains Come closer. Taps elsewhere on the facade do not enter.

The closed and open drawings share the same doorway geometry.
Arrival back outside places the drawn body ten reference units to the right of the aperture.
It uses the street's existing body bounds and beside-door rule, not a separate shop gap.
The shop keeps the original street-room identity through both settings screens.
A home-stop edit follows the existing home-street rules; it does not create a shop at another station.
If that edit removes the facade, the return uses its former doorway only as an arrival anchor.

The interior has three stocked shelf bays, a tiled floor and a separate checkout.
The checkout box is `(560,200,200,350)` in its 800×600 reference interior.
Its interaction point is `(660,375)`. The left exit returns to the stored street origin.
The character retains its usual age, gender, clothes, belt, carried item and movement rules.
Clock and school reminder space stays clear above the room and catalogue.

The house remains at world center 400, the outdoor apple at 800 and the metro entrance at 1200.
The shop adds no width-ratio conversion or replacement route. Body clearance and device behavior still need admitted verification.

## Catalogue presentation

The nearby checkout opens a picture-and-name catalogue with water, an apple, cookies and soap.
The water picture uses the canonical SKU spelling `waterBottle`; it does not create an inventory kind or amount field.
All catalogue words and refusal messages exist in Georgian, Russian, Ukrainian and English.
Buy without a selection asks the player to choose an item.
Selection changes only the card frame. Close orders nothing and clears the choice.

The catalogue captures touches and desktop keys instead of passing them to the room.
Opening and closing release held movement input. Close restores ordinary controls immediately.
Inventory selection, food actions, doors and settings do not operate behind the catalogue.
Close the catalogue before opening either settings screen.
Resize and rotation keep the visible labels and hit areas together; very small unusable views close it safely.
Leaving the shop always opens the street, also after a full refusal or with no purchase. At scene shutdown Phaser has already destroyed the catalogue objects, so the shutdown only destroys them and never changes their input (TECH-204).

## Current server boundary

In production managed play (`app.Handler`), `internal/app/gameplay.go` wires `shop.Register(runtime)` together with `hydration.WaterSource`, `internal/world` shop bindings, and the v2 `ShopBuy` (50) and `ShopReturn` (51) intents.
Connected shop entry (`shop` doorway -> `varketiliShop`), movement, checkout, purchases and ordinary returns execute authoritatively on the server and update the player's inventory only from confirmed owner-private snapshots.
`varketiliShop` is peer-visible (`PeerVisible: true`) so players meet inside the shop while their purchases and inventory stay owner-private.
Every shop-water return is refused both in the catalogue and on the server (`Returnable = false` + `shop.Gate`), leaving inventory unchanged.
An unmanaged scene that carries a non-managed legacy `membership` transport refuses shop entry and actions with `shopUnavailable` instead of falling back to local mutations.
Isolated standalone scenes without a multiplayer session run the local room, doorway and catalogue rules.

## Canonical inventory sources

The canonical validator and saved-entry decoder recognize these exact item/source pairs:

| Item | Source |
|---|---|
| `waterBottle` | `varketiliShop.water` |
| `apple` | `varketiliShop.apple` |
| `cookies` | `varketiliShop.cookies` |
| `soap` | `varketiliShop.soap` |

They remain distinct from household sources. A shop bottle retains `remainingSips` from zero to twelve and its original source.
Missing or invalid saved amounts become zero, not twelve. Loading never repairs storage or rewrites the source to the kitchen.
Saving retains complete canonical entries, slot positions, selection, unfinished food/dry/brush use and the independent kitchen cache.
Existing acquisition guards refuse busy, duplicate and full requests without changing possessions or refilling a bottle.
Ordinary returns target the exact owned source. The canonical reducer refuses every shop-water return unchanged at every amount.
Source recognition and pure inventory operations do not enable connected shop transactions or authorize a saved purchase.

## Required purchase integration

Actual connected purchases require the real server-owned intent/private-snapshot framework.
The server must check owner, location, reach, activity, capacity and exact source before committing a purchase or ordinary return.
Only the current complete owner-private acknowledgement may change the connected player's bag.
Peers receive only the permitted public projection; a local public-place descriptor is not enough.
Register the shop through the actual server validator and browser publication contracts when they exist.

Use the actual canonical `waterBottle` and `remainingSips` implementation, not a second bottle model.
The additive shop source is `varketiliShop.water`; `storedWaterSips` remains kitchen-only.
Every shop-water return refuses unchanged on both client and server, including a full bottle.
Canonical hydration, `hydration.WaterSource`, `shop.Register(runtime)` and public-shop world bindings are wired in `internal/app/gameplay.go`.

## Independent server domain and transport

`internal/shop` supplies typed Buy/Return intents, pure refusal predicates, a canonical source-return Gate and transaction Apply.
Its rule files import no Protobuf or meet transport. Only `transport.go` decodes the actual generated ShopBuy/ShopReturn bodies.
The copied `IntentCodecs` manifest contains exactly DomainShop kind50 with raw limit2 and kind51 with raw limit23.
Decode accepts one canonical field and an exact known SKU/source; missing, duplicate, unknown, overlong and trailing fields refuse.
`Registrations` pairs those decoders with Apply. The transport must decode before entering the Runtime lock; Apply performs no decoding.

Eligibility requires an initialized owner in the actual public shop, consistent finite world geometry and the enabled canonical checkout.
The actor must stand idle on its floor, unpaused, without a seat, jump, unfinished inventory use, activity, washing, rest or transition.
Open restaurant selection, table eating and active club preparation/practice also refuse; retained cooking orders and idle/ready club progress do not.
The canonical center must remain strictly less than 75 units from checkout x660; the boundary itself refuses.
Buy refuses an owned exact source or a full bag, then delegates acquisition and first-hole selection to the shared Transaction.Take.
Return requires the matching owned item/source, not a free slot or an absent source, and delegates ordinary removal to Transaction.Return.
Every recognized owned shop bottle refuses after those ordinary guards, independently of its hydration details or remaining amount.
The Gate handles canonical ReturnSourceIntent for all four shop sources, irrespective of their lifecycle domain.
Other intents and unrelated sources impose no shop restriction. Core must invoke it before hooks/removal for outer51,40 and owned-source12.

`OrdinarySources` returns fresh exclusive, returnable apple/cookies/soap registrations with exact core-entry factories and validators.
It deliberately supplies no water source, hydration details, returned-water cache or private Shop DomainState.
These factories construct candidates only; they do not authorize actions, mutate inventory, initialize an owner or commit a purchase.

`shop.Register(runtime)` binds the three ordinary sources, both intent registrations, the stateless DomainShop Gate and the single unchanged `hydration.WaterSource("varketiliShop.water")` result (preserving `DomainIDHydration` and `Returnable = false`) on one `gameplay.Runtime`.
`internal/app/gameplay.go` composes `shop.Register(runtime)` alongside `world`, `school` and `hydration` and enforces the canonical shop world bindings via `runtime.Require(gameplay.Requirements{ShopWorld: &shopWorld, ...})` before sealing the production runtime.

## Original assets and audio

The shop SVG drawings are original Gladius flat vector artwork under the repository's MIT license.
The eight-second shop ambience is original deterministic mathematical synthesis from the location-audio generator.
It uses the existing single music controller, independent effects switch and gesture recovery.
Its source and reproduction steps appear in [audio.md](audio.md).
