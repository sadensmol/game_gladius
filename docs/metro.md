# Street and metro

The way from the house by metro to the jiu-jitsu club. Each place is one room of the training screen, with the
character, the buttons, the hand and the carried thing of [rooms.md](rooms.md).

## Places

A left door leads one place back, a right door one place on. On the second street to the club it is the other way
round: the character comes out at the right end and walks to the left. Trains go both ways.
Settings preserve the current location; they do not provide a shortcut home.

The character wears either the kimono or school uniform in outdoor and metro places:
[rooms.md](rooms.md), *Wardrobe*. Character settings preserve the worn outfit and update selected kimono appearance without equipping it.

| Place | Left | Right | Train |
|---|---|---|---|
| street of the house | the door of the house, to the ground floor | the metro entrance, to the home stop | – |
| Varketili | the stairs up, to its first street | – | the first train |
| station on the way, for example Samgori | the stairs up, to its first street | – | the train of its line, on and back |
| first street over a station | the metro entrance, to its platform | the corner, to its second street | – |
| second street over a station | the corner, to its first street | – | – |
| Station Square, first platform | the stairs up, to its first street | the passage | the first train back |
| passage | to the first platform | to the second platform | – |
| Station Square, second platform | to the passage | – | the second train |
| Technical University | – | the stairs up, to the first street to the club | the second train back |
| first street to the club | the metro entrance, to Technical University | the corner, to the second street | – |
| second street to the club | the club door, to the club | the corner, to the first street | – |
| club | – | the club door, to the second street | – |
| McDonald's | to the second street | – | – |
| Isani shopping centre | to Isani's second street | – | – |

## Home stop

- The street of the house is over the stop that the player chose: [character.md](character.md), *Home stop*. Its metro
  entrance leads down to the platform of that stop, and the left stairs of that platform lead up to the street of the house.
  The city streets of that stop are then out of reach.
- Station Square means its first platform.
- Only a player who lives at Technical University has left stairs there. The right stairs always lead to the club.

## The city

Every exterior street has a fixed 3200-unit world. The player can walk left and right beyond the opening view.
The view follows the player and stops at both world ends. Stone walls mark these ends; they do not lead to another station.
The clock, notices, school goal and controls stay on the screen. Doors and their hands move with the street.
Rotation preserves the character's world position, including after a zero-sized window.
Reference periods, station architecture and designed frontage: [metro-visuals.md](metro-visuals.md).

The second street over a station has a sight of that part of the city in the middle. No way on foot leads from one
station to another one.

Walk right through the first street's corner to reach the landmark. Turn left to return through that same corner,
then left again to reach the original platform. The landmark street's right end has no return passage.
An arriving character stands beside the matching passage, outside its hand's reach. Repeated taps cannot cause a bounce.
These two streets are an out-and-back route, not a square loop. A genuine square loop needs three or four consistent turns.
The intentional turn from Technical University toward the club stays unchanged.

Each landmark belongs to a complete flat vector setting with nearby houses, terrain, paths and vegetation.
Small, subdued distant houses and converging paths establish depth. Landmark bases stand on their forecourts or park ground,
which join the street pavement. Never paste rectangular landmark pictures over unrelated buildings.
The setting scales uniformly and appears once, without mirroring or tiling its landmark. A matching sky backdrop fills
wide margins and tall windows. The complete setting stays behind passages, dogs and characters; the top HUD strip stays clear.
Resizing or rotating keeps the whole landmark visible and preserves the ground line and passage access.

| Station | Sight |
|---|---|
| Varketili | tall houses with a playground |
| Samgori | a market |
| Isani | a glass shopping centre (enterable through its nearby central doorway) |
| 300 Aragveli | the memorial in a park |
| Avlabari | the cathedral with golden domes |
| Liberty Square | the column with the golden rider |
| Rustaveli | the striped opera house |
| Marjanishvili | a theatre with columns |
| Station Square | the railway station |
| Tsereteli | a garden with a wheel and a little train |

School No. 98 stands on Avlabari's first street, before its cathedral street: [school.md](school.md).
The large Varketili shop stands on its first street, or its home street for a Varketili resident: [shop.md](shop.md).
Its aperture is separate from the broad facade. It preserves the metro, house, corner and playground routes.
Connected shop entry uses the authoritative server world transition from the Varketili street `shop` doorway into the public `varketiliShop` interior.
For an Avlabari home, the home street has the same school instead. Its door returns to the original street.
The school adds no train route or replacement landmark. Its facade uses a book symbol and the digits 98, not words.
The localized school goal belongs to the top game interface, directly below the clock, not to station signs or street scenery.

At Isani's second street, the character can approach the shopping centre's drawn central entrance and enter through its nearby doorway hand.
Distant taps refuse entry with the ordinary come-closer notice. Inside, the character walks to the counter to choose apple or milk into the four-slot inventory ([inventory.md](inventory.md)), then leaves through the left door beside the same exterior entrance, outside immediate reentry reach.
The shopping centre is a private local interior (`away` in public presence) while keeping shared clock and online roster membership connected; exiting restores street presence. Existing station routes and landmarks remain unchanged.

## Roaming dogs

Four named street dogs run in the city:

| Station | Dog | Coat |
|---|---|---|
| Samgori | Буханка (Bukhanka) | ginger |
| Samgori | Чернопс (Chernops) | black |
| 300 Aragveli | Беллопс (Bellops) | white |
| Liberty Square | Татушка (Tatushka) | brown |

The same dogs appear on both streets over their station. If the player lives there, they run on the home street instead.
They run and turn on the pavement without player input, within the visible street, also after a window resize or rotation.
Their names identify them in the world rules, not on-screen labels: the streets remain text-free.
They take no touches and do not block hands, doors or controls. They never enter platforms or indoor rooms.
They are local street characters, not the chosen household pet or real online players. They never join the player roster.
Each street visit starts their local movement again; they do not follow the player into the next place.

## Trains

- A train that goes on stops at every full ten minutes of the game clock: 8:00, 8:10, 8:20. A train back stops five minutes
  later: 8:05, 8:15, 8:25.
- A train that goes on slides in from the left and leaves to the right, and a train back the other way round. It stands
  three game minutes with open doors, and four on a platform with only one train.
- The tunnel lights pass to the left in a train that goes on, and to the right in a train back.
- The hand shows on the doors only while the train stands and the character is at it. A tap boards.
- The sign of such a platform shows the station and the time of the next train: "Варкетили · Поезд 8:10". While a train
  stands, it is the time when that one came. Where trains go both ways, the sign names the last station of the next one in
  place of the word: "Исани · Варкетили 8:05".
- From one station to the next one the ride takes three game minutes, the stop there included, also on a seat: *Seats*. A
  train goes on from the station where the character boards.

| Train | Stations |
|---|---|
| first, 8 stops | Varketili, Samgori, Isani, 300 Aragveli, Avlabari, Liberty Square, Rustaveli, Marjanishvili, Station Square |
| second, 2 stops | Station Square, Tsereteli, Technical University |
| first back, 8 stops | the stations of the first one, from Station Square to Varketili |
| second back, 2 stops | the stations of the second one, from Technical University to the second platform of Station Square |

## In the train

- The doors open at every station. On the way they stay open for two of the three game minutes, then they close and the
  train goes on. At the last station the train waits until the player gets off.
- The sign shows the station while the doors are open, and the next station between two of them.
- The wall, doors and four seats have one scale in every window. The doors stand between the windows;
  they cover no window or yellow pole. A wide window shows more wall, mirrored at the sides.
- In a tall window the ceiling fills the space above the wall. The tunnel lights stay behind the windows.
- The character walks and jumps. Lights of the tunnel pass behind the windows.
- The hand shows on the doors only while they are open. A tap leads to the platform of that station.
- The character boards in front of the doors, in the middle of the window. It gets off there too; on a platform where it
  can board again, it comes out beside the doors.
- At an intermediate stop, the train the player just left remains available for the rest of its open-door period.
  The platform sign follows that arrival. Getting off does not restart or extend the stop.

## Seats

A selected bedside phone offers Use phone while the player stands on the floor in any train.
Its BJJ picture viewer keeps normal train, clock and passenger updates running.
Close it before sitting or leaving; both settings buttons retain the viewer and current picture.
Free seats do not block phone use. Full rules: [phone.md](phone.md).

- Each train has four seats, two on each side of the doors. They stand on the floor and fit the window with the
  character. The benches stand farther back, leaving a deeper aisle for walking and waiting passengers.
  The seats keep their full size and horizontal positions; the central doors and movement buttons stay clear.
- Each time the character boards, two or three different people sit on seats chosen at random, so at least one seat is
  initially free. They stay there until the end of the ride.
- When the doors open at another stop, one new passenger enters if room remains. The passenger walks from the doorway
  to a free seat, with moving arms and legs. Its age and gender set its gait, as for the player.
  Closing the doors does not cancel a walk already inside. A stop admits at most one newcomer, including the last stop.
- The first ten real seconds after player entry give the player time to reach any initially free seat.
  New passengers can walk during that time but cannot sit yet. Faster game time does not shorten this opportunity.
- A walking passenger does not reserve its target. The free-seat hand remains usable until someone sits.
  If the player takes the seat first, the passenger walks to another free seat or waits beside the doorway, clear of it.
  A waiting passenger can take a seat the player later leaves. Nobody displaces a seated player or shares an occupied seat.
- A full carriage admits nobody. Skipping stops does not create a crowd, and resizing does not restart a passenger's walk.
  Leaving the scene discards its boarding work. These passengers are local scenery, separate from the other players
  described in [together.md](together.md); they have no high-five hands or shared player identities.
- The hand shows on a free seat when the character is at it. A tap seats the character, in its kimono; the next tap
  makes it stand up where it stood: [rooms.md](rooms.md), *The hand*. A taken seat has no hand.
- Alone, while the character sits, the game clock and ride run four times as fast. Standing restores normal speed.
  Settings retain the seat and pause solo ride time and local passenger updates; returning restores the seated pace.
- With a shared online clock, seating never accelerates the calendar, ride or tunnel animation. Settings do not pause shared time.
- A clock-source change keeps the current ride's elapsed progress and the remaining open-door period of a train just left.
  It does not restart or finish either interval by itself.

### Shared online train runs

For new shared-clock boardings, forward run origins follow full ten-minute boundaries and reverse origins follow five minutes later.
Downstream platforms offset these times by three game minutes per preceding stop. The run keeps one line/direction/origin identity.
The game captures that identity at the boarding tap, before the door transition. A downstream boarding can join the same carriage.
The train view uses the run's current route progress, not elapsed time since the particular rider tapped.
Retained arrivals carry the identity so stepping off and back on does not invent a different carriage.
Solo boardings keep the original timetable, durations and seating acceleration. Promotion/reconnect never resets an existing ride.
An unscheduled retained ride uses an ephemeral local carriage identity, not a scheduled public run. Subsequent shared boardings use the schedule.
Source corrections preserve remaining progress and detach a corrected retained ride from an unrelated scheduled run.
This is TECH-141's autonomous implementation choice for public meetings, not a new owner instruction about solo travel.
- Boarding passengers and a full carriage do not change the player's carried item, its hand/lap rendering or movement
  controls. Held-item actions keep their own controls; passengers do not intercept taps.
- The train stops at every station for a sitting character too: *In the train*. The character gets off there only after
  it stands up.

## The club

Club entry requires kimono before any knock, late penalty or automatic preparation begins.
School uniform refuses entry with the localized kimono requirement. The player can still return along the ordinary street.

- A McDonald's with its yellow arches stands in the middle of the second street, between the corner and the club. The
  character can go in: [mcdonalds.md](mcdonalds.md).
- The club is behind a simple blue door in a brick house. The door follows the game clock and the trainings of
  [clock.md](clock.md), also while the player watches it:

  | Time | Door | Tap |
  |---|---|---|
  | a training day, before the start | open | the character goes in, in time |
  | a training day, from the start until midnight | closed | three knocks are heard, the door opens, and the character goes in, late |
  | any other day | closed, with a crossed-out hand: [rooms.md](rooms.md), *Doors* | a notification: no training today ([notices.md](notices.md)) |

- The Gladius emblem hangs over the club door, below the clock and clear of the settings button.
  It stays whole in every window shape and in every door state. A tap passes through it to the door.
- The streets have no words apart from the letters on the Gladius emblem.
- Inside, the club has a light wall with blue pads, the Gladius emblem and blue and yellow mats, over the whole window.
  The trainer, the fighter of the intro screen, stands on the left of its training area.
  The gym extends beyond the first view. Left and right follow the character across its finite floor:
  [bjj-training.md](bjj-training.md), *Larger gym*. Its exit stays at the actual right wall, not the screen edge.
- The trainer speaks in a bubble and with a recording: [language.md](language.md). In time he says hello, come to
  training.
- After the full warm-up and final start phrase, Practice offers an ordered BJJ lesson: [bjj-training.md](bjj-training.md).
  Late players finish the push-ups first. The lesson never replaces club entry preparation or repeats the warm-up.

## Push-ups

- To a late player the trainer says "you are late" and orders a hundred push-ups. A push-up button shows beside the up
  button, and the counter "0 / 100" over it.
- Each tap is one push-up, also a fast one. The character lies on its hands and toes and goes down and up.
  The arrows only show a notification until the last push-up: [notices.md](notices.md).
- The hand on the door out is crossed out until then. The settings button works.
- After the hundredth push-up the button and the counter go, the character stands up, and the trainer says hello, come to
  training.
- The "you are late" bubble goes after the hundredth push-up, also online when the server skips the greeting step.
  It never shows during the warm-up or the training; past the warm-up the trainer says the start line instead.
- The next late entry starts from 0.

## Warm-up

- After the trainer's hello, four classmates enter one by one and walk onto the mats.
  They are a girl of 7, a boy of 12, a woman of 25 and a man of 40, in different kimonos.
- The player and the classmates run two rounds in a circle around the trainer.
  Then they line up, do two forward rolls to the right, and two back rolls to the left.
- Everyone moves by age and gender, with the rules of [character.md](character.md), *Movement*.
  Faster people wait for the others before the next exercise.
- The warm-up runs by itself. Arrows and jump do nothing, and the hand on the door is crossed out.
  Both settings buttons still work. They pause the same course and classmates, then continue it without restarting.
- After the back rolls the trainer says "Let's start the training!" in a bubble and aloud:
  [language.md](language.md). The classmates stay, and the player can walk, jump and leave again.
  Practice becomes available after that phrase finishes. It starts only when the player asks.
  The four classmates then gather beside the lesson player's area, leaving the coach clear for demonstrations.
- A late player does all hundred push-ups alone with the trainer before the hello starts the warm-up.
  Every new visit starts the warm-up again.

## Place of the clock

The top of the window keeps the wall, ceiling or sky behind the clock and school reminder.
The station sign sits below their reserved strip, clear of both corner settings buttons; notices sit below the sign.
The sign's words never exceed the clock's font size. The red M on each metro entrance stays clear of the settings button.
