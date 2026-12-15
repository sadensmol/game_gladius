# Together

Two or more people who play at the same time, each on an own device, see each other's characters.

## Where players meet

- Players meet in the metro, in its trains, on all streets and in the club. They do not meet in the street of the house:
  two homes can be at two stops. They do not meet inside the house and the McDonald's.
- Current peers match by place only. Two or more joined games use one server calendar for platform timetables and club entry.
  Existing train journeys retain their local ride progress. TECH-141 owns qualified train instances and the expanded meeting rules.
- A place shows at most 7 other characters.
- Visible peers are reciprocal. In a crowded place the server connects each player to nearby connection IDs in a ring.
  Each has seven peers, or six for one member of an odd-sized crowd. A high five stays within these pairs.

## What shows

The v2 public contract carries server-approved sit/seat plus authoritative seat-contact anchors and bounded visible motion.
The peer renderer uses those anchors rather than guessing a remote seat from window dimensions.
It retains a drawable old appearance until replacement textures are ready, but removes actual departures immediately.
Zero-size layout freezes local projection/input without sending departure. Real world/appearance integration and two-device checks remain required.
The historical standing-only observation below describes the former v1 live relay, not the new intended pose behavior.

School No. 98 has a stable public school-place identity for future presence: [school.md](school.md).
Its playable lessons and progress stay local. This version adds no school-peer transport or shared apartment location.

- Another character has its own sex, age and kimono color, and always wears the kimono. It stands behind the own
  character. A character that sits in a train stands on the other screens.
- A walk, a jump and push-ups of one player show to the other one within half a second.
- Push-ups share the current repetition's progress, not a repeating remote timer. A pause stays on straight arms until another tap.
  The local hundred-tap penalty, blocked exit, and completion rules do not change.
- Remote positions catch up within 100 milliseconds of an update, regardless of window shape. Age and sex still control gait animation.
- In the club, each shared horizontal position is a fraction of the same 2,400-unit gym, independent of age or window size.
  A center at 1,200 units has position 0.5 on every device. Scrolling and rotation change its view, not that position.
  Local and remote characters, high-five reach, hands and stars use world coordinates before the local view projection.
  Push-up floor limits also use the gym walls, not the current viewport edges.
- A character that goes away is gone at once.
- Each place entry has a connection-local number. The first is zero and omits the field; every later entry increases it.
  Snapshots and high fives carry the recipient's entry number. The game rejects previous entries, even after a rapid return.
  Messages from an old connection cannot change the current connection's peers.

## High five

- Come right up to another character: a hand appears on its chest. Where a button is in the way, the hand is on the head
  or on the belt.
- A tap on the hand gives a high five. On both screens both characters jump, with stars between them. More taps within
  a second change nothing.
- The recipient receives its current peer snapshot before the high-five event. Both follow the same entry and visibility checks.
- The hand targets an on-screen peer within the same world-space reach. Stars stay at the celebration's world position while the view moves.
- Both participants must be free to jump. Sitting, push-ups, automatic warm-up, active practice, and paused settings block high fives.
  An idle player sees no hand on a busy peer. Stale requests and events cannot make a busy participant celebrate.
  Finishing the activity or closing practice restores eligibility. Settings restore it only after explicit resume and character refresh.

## Without a connection

- The game works alone, with no message. The other characters go away, and the game tries again by itself: after 1, 2,
   4 and up to 30 seconds.
- Game membership begins at the first training-room entry, even at home. Hiding in a private room or settings does not disconnect it.
- A disconnect clears peers immediately and returns to solo time. Three seconds without a shared clock update does the same.
- Reconnect adopts the server calendar without resetting activity progress: [clock.md](clock.md), *Clock-source transitions*.
- Settings departure sends away but keeps the live transport reconnectable.
- Game destruction permanently disposes its transport: it cancels batching/retry timers, detaches socket handlers and closes the socket.
  Already queued callbacks cannot send or reconnect after disposal.

## Safety

Players can be children, and anybody can send a message to the server.

- Gameplay presence sends the place, position, movement, sex, age, kimono color and optional selected belt. It sends no name or private text.
  TECH-141's requested named roster is a separate future exception; there is no chat.
- The server and the game check each message and drop a wrong one. Right and wrong examples for both:
  `web/src/meet/wire-samples.json` supplies legacy logical scenarios for the migrated binary regressions.
  The live wire is Protobuf binary, with independent acceptance coverage in `web/src/qa/shared-time`.
- The optional `entry` field is protocol metadata, not another character attribute. It is a whole number from zero to 9007199254740991.
  The server echoes it only to its owner. It never shares the sender's entry number with peers.
- `pushUpMs` shares movement only: a whole number from zero to 600 milliseconds in the current repetition.
  Zero omits the field and means straight arms. Positive progress requires the `pushUp` pose.
  Peers draw the received progress; they never continue a repetition on their own. No penalty count or text travels.
- Optional `busy: true` says only that a visible character cannot high-five. False omits the field; absence means available unless the pose is `pushUp`.
  Both sides accept booleans only. The browser and server check both participants, including when a queued event reaches delivery.
  No warm-up stage, lesson answer, activity name, or private character field travels. Presence batching and connection limits stay unchanged.
  A high five waits behind any pending presence update, so the server sees restored eligibility before the action.
- The server passes a message only to players in the same place. It takes 100 players, 20 messages a second from each
  one on average with a 100-message/five-second burst limit, and only pages of the game. It keeps only in-memory session state, and its log only counts players.

## Dependent handoffs

[multiplayer-protocol.md](multiplayer-protocol.md) defines membership, shared time, message limits and extension rules.
[multiplayer-appearance.md](multiplayer-appearance.md) defines optional selected-belt transport; TECH-142 supplies and renders that selection.
[world-time.md](world-time.md) separates common world duration from paused local activities for TECH-143/144.

TECH-141 owns the named roster with optional rooms and meetings in all public places: station-qualified house common areas and elevators,
home/metro streets, trains/platforms, McDonald's and the gym. That expansion does not ship here.
Apartments remain private per player even with matching home station and floor.
