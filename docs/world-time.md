# World-time consumer contract

Managed gameplay uses server-owned calendar and owner-active durations; local frame time only animates confirmed presentation.
The independent standalone scene retains the local activity rules described below. It is not a recovery fallback for managed play.
Global settings Pause excludes owner-active progress while shared time continues. Geometry loss alone does not leave membership or change entry.
Actual domain-specific hydration/club suspension and school continuation require their real adapters; no global viewport pause substitutes for them.

## Ownership and implementation status

TECH-140 owns the common world-time source and its read API.
TECH-143/144 own inventory and training hydration, including bottle contents, eligibility, pause policy and consumption.
The selected hydration default is three sips per twelve game minutes.
This timing handoff does not implement that rule or add inventory, bottles or sips to network messages.

The application method reads the existing game-wide clock.
It returns the current calendar, elapsed world duration and current solo/shared mode.
It does not implement hydration eligibility or alter existing solo behavior.

School No. 98 uses this same registry clock through readSchoolTime: [school.md](school.md).
Its 14:20 arrival/opening goal reads totalMs; elapsedMs separates natural midnight from a calendar-source correction.
School answers, speech and lesson participation remain local real-time activities, without ticking or accelerating shared world time.
Its five 50-game-minute slots derive from that same calendar. Breaks and released catch-up work do not create a second timer or cancel an attempt.

## Stable read API

Import `WorldTime` and `GameClock` from `web/src/game-clock.ts`.
Read `GameClock.worldTime(): WorldTime` on the existing game-wide clock at GAME_CLOCK_KEY.
Do not construct another GameClock for hydration or derive a private online calendar from frame deltas.

| Readonly field | Meaning after implementation |
|---|---|
| `totalMs: number` | Current absolute game calendar, in the same units and origin as GameClock.totalMs(). |
| `elapsedMs: number` | Nondecreasing world duration since this GameClock's creation, excluding calendar corrections on source changes. |
| `mode: 'solo' \| 'shared'` | Shared means server-authoritative time; solo means the existing lone/offline local clock rules. |

One game minute equals MINUTE_MS, currently 1000 of these game-time units.
Monday 8:00 equals totalMs 480000. Twelve game minutes equal 12000, not 720000 real milliseconds.
At normal speed, twelve game minutes take 36000 real milliseconds.

Each call returns one value snapshot whose fields describe the same instant.
Reading it cannot advance the clock, set a pace, change an activity or mutate another player.
Repeated reads at the same instant return equal values, without adding elapsed time.
Returned objects do not expose mutable clock state. No consumer writes a WorldTime back to the session.

## World time versus player activity

In shared mode, both calendar and elapsed world duration advance at the server's normal rate.
They continue while one player opens settings, pauses a lesson, rests, sleeps, sits or becomes invisible.
Neither a local animation pause nor train seating can change this world rate.
The common clock uses its existing bounded interpolation and reconnect rules, not a new timer per consumer.

Solo mode retains the existing room, sleep, nap, train-seat and paused-screen rules.
Intended solo fast-forward advances elapsed world duration as well as the calendar.
WorldTime does not introduce another solo pause or pace setting.

Activity and presentation remain local to their owners.
Animations, speech, lesson answers and inventory changes do not become server state through this API.
For a world-duration rule, compare two elapsedMs samples from the same GameClock instance.
Do not use totalMs differences across a join or reconnect: the authoritative calendar may change in either direction.
Do not use a paused animation's real-millisecond counter as game time.

Club hydration counts active practice and its local recovery, excluding warm-up, school, travel, settings and zero-size pauses.
The consumer checkpoints the duration on settings entry and resets its sample on return or visibility changes.
It retains sip credit and remaining recovery without crediting the excluded shared-time span: [hydration.md](hydration.md).
The world API still advances; it never applies that player's eligibility to the common clock.
The common clock does not decide hydration catch-up, rounding, sip distribution or bottle capacity.

## Source transitions and duration safety

elapsedMs starts at zero when a GameClock is created and never resets during that instance's life.
Promotion, demotion, reconnect and server-epoch adoption retain that duration.
A calendar correction contributes zero duration and cannot itself trigger a twelve-minute consumption interval.
Actual world advancement contributes duration exactly once; a repeated or stale session snapshot adds nothing by itself.
The existing rebaseMs accounting serves calendar-based deadlines; elapsedMs serves new relative-duration consumers.
Consumers must not subtract rebaseMs a second time from elapsedMs.

After connection loss, preserve duration continuity while entering the existing offline-solo mode.
Do not credit an unknown network gap twice when reconnecting to a later server calendar.
On a fresh launch, consumers start a new sample sequence rather than comparing durations from separate clock instances.
Different players can have different elapsedMs origins; only shared totalMs is their common calendar.
elapsedMs is not a second network clock or a timestamp to send to peers.

Invented normal-rate example for one clock:

| Event | totalMs | elapsedMs | mode |
|---|---:|---:|---|
| New clock, Monday 8:00 | 480000 | 0 | solo |
| After 3000 real milliseconds in a room | 481000 | 1000 | solo |
| Join an existing shared calendar | 900000 | 1000 | shared |
| After 3000 real milliseconds, with presentation paused | 901000 | 2000 | shared |
| After another 33000 real milliseconds | 912000 | 13000 | shared |

The last three rows contain twelve game minutes of actual shared advancement, not the calendar jump at joining.
The three-sip default belongs to that game-duration scale; TECH-144 owns applying it to eligible training intervals.

## QA handoff

- Import WorldTime from `web/src/game-clock.ts` and call `worldTime()` on the same instance that receives applySession updates.
- Assert mode and calendar consistency, monotonic duration, no read-driven advancement and progress across a local scene pause.
- Assert that source corrections, duplicate snapshots and reconnect cannot create or erase duration by themselves.
- Keep the existing solo acceleration and screen-pause regressions; this API must not alter them.
- TECH-140 cross-language coverage lives in `web/src/meet/shared-time.test.ts`. Bottle contents and hydration behavior belong to hydration feature tests.
- A new solo clock returns totalMs 480000, elapsedMs 0 and solo mode; source corrections preserve elapsed duration.
