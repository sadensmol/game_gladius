# Multiplayer protocol

## Authoritative v2 implementation boundary

Connected gameplay now uses the gladius.meet.v2 schemas and typed OpenGame/Intent/OwnerAck messages on the same /meet route.
The old v1 codec remains a pure diagnostic format, including additive sit/seat drawing fields. Live handlers reject v1 gameplay.
The historical foundation description below records the former relay behavior, not a compatible gameplay mutation route.

Runtime owns calendar, private games, attachments, generation/cursors and transactional core state under one lock.
The browser becomes ready only after a correlated Session, complete validated OwnerSnapshot and successful OpenResult.
Owner state never exposes its resume credential to application views. Recovery uses the private transport checkpoint, not inventory JSON.
Resume accepts no seed; source factories do not recreate restored held entries. Unknown/unbound whole entries are refused, not stripped or refilled.
Equal latest requests replay the original result with current confirmed state. Changed duplicates policy-close; gaps resynchronize without mutation.
Settings sends Pause explicitly and preserves membership. Zero-size geometry alone sends no Pause/Away or public departure.

Handler/HandlerWithClock provide the private-core engine. app.Handler wires the full production bindings: `internal/world`, `internal/hydration`, `internal/school`, and `internal/shop`.
WithClock configures its one clock once before any request/runtime construction; it cannot replace a running clock.
Missing required production bindings return notReady without any permissive fallback or client-owned connected gameplay.

## Wire and generation

`/meet` is a same-origin WebSocket carrying one standard binary Protobuf envelope per frame.
The authoritative live schema is `proto/gladius/meet/v2/meet.proto` (with `common.proto`, `school.proto`, `hydration.proto`), package `gladius.meet.v2`, version 2.
Go types live in `internal/meet/meetv2`; ES types live in `web/src/meet/gen/gladius/meet/v2`.
Historical v1 files (`proto/gladius/meet/v1/meet.proto`, `internal/meet/meetv1`, `web/src/meet/gen/gladius/meet/v1`) remain for pure codec diagnostics only; live `/meet` rejects v1 frames with close 1008.
`make proto` regenerates both with local pinned tools. `make proto-check` lints and compares generated output.
It runs FILE breaking checks when PROTO_BASE (default origin/main) contains a schema; initial adoption reports comparison as inapplicable.
The existing make test entrypoint runs proto-check before frontend tests, without changing the GitHub workflow.
Only an implicit default in a shallow checkout fetches the fixed origin main branch. Explicit PROTO_BASE inputs never trigger this preparation.
Every comparison still requires a real resolved commit; missing, empty and noncommit inputs fail, never fall back to HEAD.

v2 ClientFrame tags: version 1, OpenGame 7, GameplayIntent 8, OwnerAck 9, Profile 24, RosterRequest 25 (legacy v1 tags 2–6 are rejected on live `/meet`).
v2 ServerFrame tags: version 1, Session 2, Players 3, TakeFive 4, OwnerSnapshot 5, IntentResult 6, OpenResult 7, Roster 24.
Session contains epoch 1, sequence 2, mode 3, game_time_ms 4 and generation 5.
Character contains x 1, pose 2, gender 3, age 4, kimono 5, push_up_ms 6, busy 7, optional belt 8, optional seat 9, optional motion 10, optional Outfit 11, optional public combat 12 and Facing 13.
Owner ActorState carries Facing at tag 11. Facing values are unspecified 0, left 1 and right 2; unspecified means right.
The server sets the side from each move intent with a direction, also against a wall.
Outfit stays at tag 11 as released on main; public combat takes tag 12. Owner ActorState accepts optional Outfit at tag 10, keeping kimono_on at tag 8.
Outfit values are unspecified 0, home 1, kimono 2 and school uniform 3.
The server emits the extra owner field for uniform only; legacy home/kimono encodings stay unchanged.
Public uniform carries only drawable appearance and no worn belt; wardrobe, inventory and school progress stay private.
Absent owner outfit follows kimono_on; absent public outfit retains legacy kimono drawing.
Explicit owner outfit must agree with kimono_on. Unknown or contradictory clothing snapshots never replace accepted state.
Keep all existing numbers and meanings. Envelope tags 24/25 hold the generation-bound roster extension; tag 20 remains unknown.
Unused client tags 100–127 remain available for additive unknown-field forward compatibility.

Client frames are at most 512 bytes; browser receive frames are at most 4096 bytes.
Both sides validate version, payload direction, field presence, wire types, canonical varints, booleans, finite numbers and semantic bounds.
Malformed, unsupported and excessive-rate client input receives close 1008; oversized input receives 1009.
Unknown well-formed additive fields are ignored and never relayed, stored in peer state or logged as private text.
Unsafe IDs, entries and sequences exceed 9007199254740991 and are refused. IDs/sequences are positive; entries can start at zero.
Age is 3–50, x is finite in [0,1], and push-up progress is 0–600 only in that pose.
Invalid browser input leaves the last valid state intact. Selected-belt optional-field rules appear in [multiplayer-appearance.md](multiplayer-appearance.md).

## Membership and authority

CombatSelect44 and CombatUse45 run through the same authoritative core transaction.
Owner-private CoreState combat9 holds selected moves and the current exchange; peers receive drawing state only.
Timing, eligibility, lifecycle and privacy rules: [combat.md](combat.md).

Multiplayer gameplay decisions, including private inventory actions, belong to the server.
A client's final state or its private recipient does not establish authority.
Connected Varketili shop entry, checkout, purchases (`ShopBuy` 50) and returns (`ShopReturn` 51) execute through the server-authoritative `internal/shop`, `internal/hydration` and `internal/world` bindings and confirm via owner-private snapshots: [shop.md](shop.md).

Each room has one GameSession and GameClock in its own runtime; the rules below hold per room: [together.md](together.md), *Game rooms*.
`start()` joins at the first valid Training entry, including a private bedroom. It is idempotent.
The first binary message is OpenGame (create with the game's bootstrap seed and solo calendar, or resume with its transport credential). It must arrive within ten seconds of upgrade.
`away()` clears scene visibility, peers and high fives, but never leaves clock membership.
Private rooms, settings and room restarts keep membership. `stop()` or socket closure ends it.
`destroy()` permanently retires the game-owned transport, cancels batching/retry/clock timers and detaches socket callbacks.
Game teardown uses that disposal path; settings keep the binary session reconnectable and do not call `away()`.
Physical connection capacity stays 100 per server, including incomplete handshakes; only validated joined games count toward shared mode.
The server binds a connection to a room at its first OpenGame. A refusal there sends only OpenResult (full or expired) and keeps the socket open for another OpenGame.
Once bound, a connection may only repeat its admitted OpenGame while it still owns that game; any other OpenGame,
or a repeat after another connection took the game, receives policy close 1008.

Zero-to-one membership accepts the first solo calendar and creates a 32-lowercase-hex epoch.
One-to-two promotes the incumbent's latest acknowledged solo calendar. A newcomer cannot replace it.
Two or more members share server monotonic time at one game minute per three real seconds.
During shared mode, client snapshots or open seeds cannot change server monotonic time.
Two-to-one emits the sampled final shared instant as solo mode. Later solo checkpoints cannot rewind that instant.
One-to-zero retires the epoch; another game creates a fresh one. The server stores no durable identity or calendar.

The server sends Session on membership changes and at least once per second while shared, independently of visible peers.
Each recipient receives increasing session sequences. The browser rejects stale sequences and old connection events.
Only a fresh current connection can adopt another epoch.
The browser interpolates for at most three seconds without a shared snapshot, then clears peers and reconnects.
Retries follow 1, 2, 4, 8, 16, 30, 30 seconds; a valid invisible session resets backoff.

## Time and scene safety

Shared sleep, rest, waking, settings and train seating cannot change shared time or speed the ride/tunnel.
Solo start, pauses and accelerations remain intact. Promotion cancels an unfinished accelerated night without finishing it.
A join/reconnect can correct the displayed calendar in either direction. `rebaseMs()` reports signed source corrections.
Scene ride starts, retained platform arrivals and cooking deadlines shift by that correction.
Carried arrival and cooking state record their correction origin when produced, so a source change during queued room creation preserves remaining duration.
Real-time lesson, warm-up, penalty and audio progress remain local and never reset because the calendar changes.
`worldTime()` exposes the same world source with correction-free duration: [world-time.md](world-time.md).

Peer visibility retains reciprocal capped edges, recipient entry stamping, latest-state 100ms batching and stale-entry rejection.
While one request is in flight, a new movement request replaces a movement request that still waits, keeping its request number; the browser measures the request round trip for its own-character prediction.
High fives require both peers to be eligible, preserve the one-second cooldown and follow a current peer snapshot.
Opening either settings screen retains public presence and sleeps local activity/presentation without replacing the room or clock.
Pause freezes owner actions and marks its allowed public projection busy. Menus retain their existing public membership.
The browser keeps valid scoped peer updates during Pause, but refuses gameplay writes and high-five events.
Solo time pauses through setPaused; shared time and world-calendar schedules continue. Explicit wake rebases pending timestamps,
refreshes the retained character and resumes enabled owned audio and controls without a new public entry.
The four apartment rooms never publish peers. Public place identifiers qualify station/floor and scheduled train runs.
Unknown or private identities act as Away without ending game membership. Existing scene entries still stamp peer snapshots.

## Ownership, verification and rollout

The named roster and public-place matching include station/floor/train context and private apartment isolation.
Names belong only to Profile/Roster, never Character or chat. Add new messages/fields instead of repurposing current tags.
The integrated gym uses the existing 2400-unit room and clubView projection. x is its normalized world center, never camera/viewport position.
Street scenes use x as the normalized center in their fixed 3200-unit world, through worldView projection.
Non-scrolling rooms project x from their centered placeState.width world coordinate rather than window walk limits.
Camera offsets stay local presentation; neither mapping adds a wire field or changes the existing place/privacy filters.
TECH-142 owns selected-belt scene publication/rendering. Hydration and inventory run through server-authoritative owner-private snapshots (proto/gladius/meet/v2/hydration.proto) without leaking private bottle state to peers.
School No. 98 reads the same GameClock.worldTime boundary for its calendar and correction-safe daily progress.
School participation never changes shared pace; lessons, answers, cafe snacks and credits run through server-authoritative owner-private snapshots (proto/gladius/meet/v2/school.proto). Its public peer places are avlabari.school98.hall, avlabari.school98.classroomA, avlabari.school98.classroomB and avlabari.school98.cafe.
TECH-133/138 retain keyboard and settings/audio ownership; their hooks must preserve membership, explicit resume and local activity state.

`make acceptance` runs the cross-language tests in `web/src/meet/shared-time.test.ts` against a real Go handler.
`make test` includes that suite plus all feature tests; `make lint` runs Go vet.
Ship and roll back the embedded browser and server together. Old cached JSON clients receive a policy close and play solo until reload.
No production configuration, migration, accounts or permanent time store is required.

## Roster extension

Profile contains name at tag 1 and generation at tag 2. RosterRequest contains request_id at 1, after_id at 2 and generation at 3.
Roster contains request_id at 1, repeated players at 2, next_after_id at 3 and generation at 4.
Each RosterPlayer has id at 1, name at 2 and optional room at 3 (omitted on the live roster stream). A blank name represents a joined member without a published name.
Only opened v2 games with a matching generation can publish or request names. The server trims names and checks UTF-8, 1–20 UTF-16 code units and 80 bytes.
Request IDs and generations are positive safe integers; cursors are nonnegative safe integers. Invalid input or mismatched generation receives policy close 1008.
Responses contain at most twenty joined members in increasing ID order. Zero next_after_id ends traversal.
Responses use the existing single connection writer and frame/rate bounds. No names appear in movement frames or logs.
The browser allows one outstanding request and accepts only its current connection, generation, request ID and valid ordered cursor page.
Malformed, duplicate, stale, oversized or invalid pages preserve accepted data. A three-second request timeout clears cached roster data.
Disconnect, stop and destruction clear pending requests and names; the active local name survives reconnect without durable server identity.

Public examples: corridor-samgori-3, ground-samgori, lift-samgori, samgoriStreet, avlabari.school98.hall, avlabari.school98.classroomA, avlabari.school98.classroomB, avlabari.school98.cafe, varketiliShop, mcdonalds and ft-480000.
Shared train prefixes are ft, ftb, st and stb. Origins use full ten-minute calendar boundaries, offset five minutes for reverse trains.
Unsupported, private, malformed station/floor/run identities cannot form peer edges. Legacy opaque train names do not identify scheduled runs.
