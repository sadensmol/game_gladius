# Together

Two or more people who play at the same time, each on an own device, see each other's characters.

## Game rooms

- The server splits the players into game rooms. A game room is a whole game world of its own: its players, places, lifts, trains,
  game clock and list of online players. Players of different rooms never see each other.
- A room holds at most `GLADIUS_ROOM_SIZE` games (8 by default, 1–100). The server keeps at most `GLADIUS_ROOMS` rooms (12 by default, 1–100)
  and at most 100 connections in all, also before a game opens.
- A new game joins the fullest room that still has a free place; of two equal rooms, the older one. When no room has a place,
  the server opens a new room, up to its limit. Beyond it the server answers "full".
- A player whose connection drops keeps the place for 2 minutes: newcomers do not get it. At most half of a room's
  places are held this way, so games that open and drop can never keep a room full without live players.
  A room that holds 16 dropped games takes no new game until a hold ends; a held game is never removed for a new one.
- One check admits every game that is not live: a returning game or a repeated start goes back into its room only while
  the room has fewer live games than its size, else it is refused as full and keeps its game. A game live on another
  connection, as after a reload, moves to the new connection, because its place moves with it. The returning game and a repeated
  start always go back into the room that holds them. A returning game finds its room full only when the 2 minutes passed
  and other players took the places; it is then refused as full.
- A game refused as full shows a notification in the chosen language and asks again every 30 seconds, until a place is free.
  Rooms stay until the server stops; a restart ends every room. On the Cloudflare edge every deploy of a new version restarts
  the game server, so it ends every room too ([deploy.md](deploy.md)).

## Where players meet

- Players meet in the metro, shared train runs, public streets, house common areas, McDonald's, the Varketili shop, the club and School No. 98.
- House landings match the home station and floor. Ground floors and lifts match the station, not an apartment floor.
  Each station has one public lift cabin identity; the server retains occupied travel and captured endpoints per rider.
- A resident's home street and a visitor's first city street share a place. Technical University's home exit remains separate
  from its street toward the club. Second streets and the two Station Square platforms remain distinct.
- Two or more joined games of one room use the room's server calendar. New online boardings identify a train by line, direction and absolute run origin.
  Solo and retained journeys preserve their progress; an unscheduled retained carriage cannot claim a scheduled public train.
- Bedroom, toilet, hall and kitchen stay private even when station and floor match. Unsupported/private place identities show no peers.
- A place shows at most 7 other characters.
- Visible peers are reciprocal. In a crowded place the server connects each player to nearby connection IDs in a ring.
  Each has seven peers, or six for one member of an odd-sized crowd. A high five stays within these pairs.

## What shows

The v2 public contract carries server-approved sit/seat plus authoritative seat-contact anchors and bounded visible motion.
The peer renderer uses those anchors rather than guessing a remote seat from window dimensions.
It retains a drawable old appearance until replacement textures are ready, but removes actual departures immediately.
Zero-size layout freezes local projection/input without sending departure. Connected play runs through the wired v2 world, school, hydration and shop server bindings.

School No. 98 uses its stable public school-place identity: [school.md](school.md).
Its independent standalone lessons retain local progress. Managed lessons require the actual owner-private server adapter; answers and progress never enter peers or roster.
Active lessons block high fives; apartments remain private.

- Another character has its own sex, age and confirmed worn outfit. Uniform has no BJJ belt; kimono keeps its selected color and belt. It stands behind the own
  character. A character that sits in a train renders seated at its server-assigned seat anchor on other screens.
- A walk, a jump and push-ups of one player show to the other one within half a second.
- Push-ups share the current repetition's progress, not a repeating remote timer. A pause stays on straight arms until another tap.
  The local hundred-tap penalty, blocked exit, and completion rules do not change.
- Other characters are drawn 150 ms behind their newest server sample, between the samples around that moment, so they walk at an even speed; late samples let them walk on for at most 100 ms. Samples are timed by their arrival, fitted to the server's 100 ms rhythm. Positions stay world positions, regardless of window shape. Age and sex still control gait animation.
- The connected owner's walking and running display moves at once while a direction is held and the server would let it walk; each confirmation is compared with the display one round trip earlier and corrected within 300 ms, a difference over 400 units at once.
  Activity anchors, pause, room changes and reconnects discard the old blend. Display motion never authorizes an action.
- On streets, the shared horizontal position is a fraction of the fixed street world, not of the visible window.
  Each device applies its own view offset after reconstructing that world position. Rotation and scrolling send no camera data.
  Nearby hands use the same world distance; an offscreen peer has no usable hand. Geometry: [metro-visuals.md](metro-visuals.md).
- In the club, each shared horizontal position is a fraction of the same 2,400-unit gym, independent of age or window size.
  A center at 1,200 units has position 0.5 on every device. Scrolling and rotation change its view, not that position.
  Local and remote characters, high-five reach, hands and stars use world coordinates before the local view projection.
  Push-up floor limits also use the gym walls, not the current viewport edges.
- A character that goes away is gone at once.
- Each place entry has a connection-local number. The first is zero and omits the field; every later entry increases it.
  Snapshots and high fives carry the recipient's entry number. The game rejects previous entries, even after a rapid return.
  Messages from an old connection cannot change the current connection's peers.

## High five

Online BJJ exchanges use the same place and reciprocal peer boundaries: [combat.md](combat.md).
Active combat makes both participants busy for high fives.

- Come right up to another character: a hand appears on its chest. Where a button is in the way, the hand is on the head
  or on the belt.
- A tap on the hand gives a high five. On both screens both characters jump, with stars between them. More taps within
  a second change nothing.
- The recipient receives its current peer snapshot before the high-five event. Both follow the same entry and visibility checks.
- The hand targets an on-screen peer within the same world-space reach. Stars stay at the celebration's world position while the view moves.
- Both participants must be free to jump. Sitting, push-ups, automatic warm-up, active practice, hydration recovery and paused settings block high fives.
  An idle player sees no hand on a busy peer. Stale requests and events cannot make a busy participant celebrate.
  Eligibility returns only after every busy activity ends. Closing practice alone does not end [hydration recovery](hydration.md#missing-training).
  Settings restore eligibility only after explicit resume and character refresh.

## Without a connection

- In connected managed mode, losing `/meet` clears peers immediately, freezes authoritative gameplay writes, shows the unavailable notice and retries with backoff: after 1, 2, 4, 8, 16 and up to 30 seconds. It never silently falls back to client-owned connected mutation.
- Game membership begins at the first training-room entry, even at home. Entering a private room or opening settings does not disconnect it.
- Three seconds without a server snapshot triggers the same reconnect recovery flow; the local clock display falls back to solo pace only while disconnected and cannot authorize gameplay writes.
- Reconnect adopts the server calendar without resetting activity progress: [clock.md](clock.md), *Clock-source transitions*.
- Menus and both settings screens keep an already public character visible in its current place.
  Settings pause its actions at the confirmed position and mark it busy. Private rooms remain invisible.
  Only explicit resume restores controls; draft edits never change public appearance.
- Game destruction permanently disposes its transport: it cancels batching/retry timers, detaches socket handlers and closes the socket.
  Already queued callbacks cannot send or reconnect after disposal.

## Safety

Players can be children, and anybody can send a message to the server.

- Gameplay presence sends the place, position, movement, sex, age, kimono color and optional selected belt. It sends no name or private text.
  Character names travel only through the separate requested roster; there is no chat.
- The server and the game check each message and drop a wrong one. Right and wrong examples for both:
  `web/src/meet/wire-samples.json` supplies legacy logical scenarios for the migrated binary regressions.
  The live wire is Protobuf binary, with cross-language acceptance coverage in `web/src/meet/shared-time.test.ts`.
- The optional `entry` field is protocol metadata, not another character attribute. It is a whole number from zero to 9007199254740991.
  The server echoes it only to its owner. It never shares the sender's entry number with peers.
- `pushUpMs` shares movement only: a whole number from zero to 600 milliseconds in the current repetition.
  Zero omits the field and means straight arms. Positive progress requires the `pushUp` pose.
  Peers draw the received progress; they never continue a repetition on their own. No penalty count or text travels.
- Optional `busy: true` says only that a visible character cannot high-five. False omits the field; absence means available unless the pose is `pushUp`.
  Both sides accept booleans only. The browser and server check both participants, including when a queued event reaches delivery.
  No warm-up stage, lesson answer, activity name, or private character field travels. Presence batching and connection limits stay unchanged.
  A high five waits behind any pending presence update, so the server sees restored eligibility before the action.
- The server passes a message only to players in the same place. It takes 100 players in its rooms, 20 messages a second from each
  one on average with a 100-message/five-second burst limit, and only pages of the game. It keeps only in-memory session state, and its log only counts players.

## Dependent handoffs

[multiplayer-protocol.md](multiplayer-protocol.md) defines membership, shared time, message limits and extension rules.
[multiplayer-appearance.md](multiplayer-appearance.md) defines optional selected-belt transport; TECH-142 supplies and renders that selection.
[world-time.md](world-time.md) separates common world duration from paused local activities for TECH-143/144.

## Online players

Game settings offers Online players. Close returns to the two audio switches; Back resumes the retained room.
The list includes its reader and every joined game of its room, even at home or in settings. An incomplete handshake never appears.
It shows names only, not rooms, home stations, floors, pet names or lesson data. Duplicate names remain separate connections.
Older members without a published name use the local translated Player label and their connection ID.

The server orders entries by connection ID in pages of at most twenty. Next and Previous also page the visible rows on small screens.
Refresh starts again at the first network page; an open list refreshes its current page once a second.
Membership can change between pages; this is a current list, not a historical snapshot. Refresh starts a new traversal.
The connection stores only the latest valid name; valid character-settings Done updates it, never an unfinished draft.
Names use the existing trimmed 1–20 UTF-16-code-unit bound and at most 80 UTF-8 bytes.
The list draws literal text and replaces control/format characters with spaces for display, without changing the stored name.
Disconnect clears cached names. Reconnect publishes the active name again; list requests never change time or scene progress.
Closing the list disposes its polling and display timers. Game destruction disposes transport requests and retries.
