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

Handler/HandlerWithClock provide the implemented private-core engine. app.Handler retains strict full-production requirements.
WithClock configures its one clock once before any request/runtime construction; it cannot replace a running clock.
Actual public world/transport, hydration, school and shop bindings remain required pending integration. Missing production bindings return notReady.
There is no permissive test world or connected client-owned fallback. These pending integrations still require real routes, geometry and QA.

## Wire and generation

`/meet` is a same-origin WebSocket carrying one standard binary Protobuf envelope per frame.
The authoritative schema is `proto/gladius/meet/v1/meet.proto`, package `gladius.meet.v1`, version 1.
Go types live in `internal/meet/meetv1`; ES types live in `web/src/meet/gen/gladius/meet/v1`.
`make proto` regenerates both with local pinned tools. `make proto-check` lints and compares generated output.
It runs FILE breaking checks when PROTO_BASE (default origin/main) contains a schema; initial adoption reports comparison as inapplicable.
The existing make test entrypoint runs proto-check before frontend tests, without changing the GitHub workflow.
Only an implicit default in a shallow checkout fetches the fixed origin main branch. Explicit PROTO_BASE inputs never trigger this preparation.
Every comparison still requires a real resolved commit; missing, empty and noncommit inputs fail, never fall back to HEAD.

ClientFrame tags: version 1, Join 2, SoloClock 3, Here 4, Away 5, GiveFive 6.
ServerFrame tags: version 1, Session 2, Players 3, TakeFive 4.
Session contains epoch 1, sequence 2, mode 3 and optional game_time_ms 4.
Character retains x 1, pose 2, gender 3, age 4, kimono 5, push_up_ms 6 and busy 7; optional belt uses tag 8.
Keep all existing numbers and meanings. Leave tags 20–39 on envelopes and Here unallocated for additive dependent work.

Client frames are at most 512 bytes; browser receive frames are at most 4096 bytes.
Both sides validate version, payload direction, field presence, wire types, canonical varints, booleans, finite numbers and semantic bounds.
Malformed, unsupported and excessive-rate client input receives close 1008; oversized input receives 1009.
Unknown well-formed additive fields are ignored and never relayed, stored in peer state or logged as private text.
Unsafe IDs, entries and sequences exceed 9007199254740991 and are refused. IDs/sequences are positive; entries can start at zero.
Age is 3–50, x is finite in [0,1], and push-up progress is 0–600 only in that pose.
Invalid browser input leaves the last valid state intact. Selected-belt optional-field rules appear in [multiplayer-appearance.md](multiplayer-appearance.md).

## Membership and authority

One game-wide GameSession and GameClock live in the existing registry.
`start()` joins at the first valid Training entry, including a private bedroom. It is idempotent.
The first binary message is Join with the game's solo calendar. It must arrive within ten seconds of upgrade.
`away()` clears scene visibility, peers and high fives, but never leaves clock membership.
Private rooms, settings and room restarts keep membership. `stop()` or socket closure ends it.
`destroy()` permanently retires the game-owned transport, cancels batching/retry/clock timers and detaches socket callbacks.
Game teardown uses that disposal path; settings use only `away()` and keep the binary session reconnectable.
Physical connection capacity stays 100, including incomplete handshakes; only validated joined games count toward shared mode.

Zero-to-one membership accepts the first solo calendar and creates a 32-lowercase-hex epoch.
One-to-two promotes the incumbent's latest acknowledged solo calendar. A newcomer cannot replace it.
Two or more members share server monotonic time at one game minute per three real seconds.
During shared mode, queued SoloClock reports cannot change time.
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
High fives require both peers to be eligible, preserve the one-second cooldown and follow a current peer snapshot.
Opening either settings screen hides public presence and sleeps local activity/presentation without replacing the room or clock.
Solo time pauses through setPaused; shared time and world-calendar schedules continue. Explicit wake rebases pending timestamps,
refreshes the retained character and resumes enabled owned audio before publishing a fresh public entry.
The four apartment rooms never publish peers. Other current meeting filters remain unchanged.

## Ownership, verification and rollout

TECH-141 owns the named roster and wider public-place matching, including qualified station/floor/train context and private apartment isolation.
Names belong only to that separate requested roster, never Character or chat. Add new messages/fields instead of repurposing current tags.
The integrated gym uses the existing 2400-unit room and clubView projection. x is its normalized world center, never camera/viewport position.
Other rooms retain their existing normalized walk-limit position. Camera offset is local presentation, not a network field or another world model.
TECH-142 owns selected-belt scene publication/rendering. TECH-143/144 own inventory and hydration, not network bottle state.
School No. 98 reads the same GameClock.worldTime boundary for its calendar and correction-safe daily progress.
School participation never changes shared pace; lessons, answers and credits stay local, and its public-place descriptor adds no peer transport here.
TECH-133/138 retain keyboard and settings/audio ownership; their hooks must preserve membership, explicit resume and local activity state.

`make acceptance` runs the protected cross-language tests in `web/src/qa/shared-time/**` against a real Go handler.
`make test` includes that folder plus all legacy regressions; `make lint` runs Go vet.
Ship and roll back the embedded browser and server together. Old cached JSON clients receive a policy close and play solo until reload.
No production configuration, migration, accounts, roster UI or permanent time store is required by this foundation.
