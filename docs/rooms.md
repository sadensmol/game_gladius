# Rooms

The training screen shows one room at a time: the player's room, the toilet room, the hall, the kitchen, the
corridor, the lift cabin or the ground floor. Outside the house it shows the places of [metro.md](metro.md).
The first setup opens the player's room. Later settings return to the same room and activity: [settings.md](settings.md).
Its walls, furniture and character are in [character.md](character.md), *Room*.

The school is another room of this screen: [school.md](school.md). Its hall exit returns to its original Avlabari street.
Two classrooms and a kitchen/café connect through the hall, using nearby doors and small hands.
An active school question or drill uses Close-before-exit and paused-settings rules. A café seat uses Get up before walking or leaving.

The Varketili shop has shelves and a checkout: [shop.md](shop.md). Its left exit remembers its original street room.
In connected play, shop entry, checkout, purchases and returns run through the authoritative v2 server; peers meet inside the shop while inventory stays owner-private.

## Scale

- Every screen fits a big or small window, also after a resize or a turn of the device.
- In a wide window the wall, floor, doors and furniture have one scale. More wall and floor show at the sides;
  their pictures repeat, mirrored in turn, without gaps. They do not stretch to fill the width.
- Only the pattern wallpapers of the player's room, the hall and the kitchen grow with the window.
- In a tall window the kitchen cabinet, toilet mirror, shelf and towel stay on the wall, not over the floor.
  Their furniture ends as far below the wall as in a 4:3 window. The wardrobe keeps its place on the floor.
- The club emblem hangs on the light wall above the blue pads, also in a tall window.
- The club has a wider, finite floor. Its view follows ordinary walking, but its controls stay fixed to the window:
  [bjj-training.md](bjj-training.md), *Larger gym*. The club door and its hand follow their world position together.
- Connected rooms center interactive drawings on the same canonical world as the actor.
  Doors, furniture, open overlays, stored contents and hands share their reference placement and actual vertical anchors.
  Street door hands use the building aperture and wall baseline; scrolling changes only the view.

## Doors

- Doors stand at the ends of the wall, behind the furniture and the character. A left door leads one room
  back, a right door one room on:

  | Room | Left door | Right door |
  |---|---|---|
  | player's room | – | to the hall |
  | toilet room | to the player's room | – |
  | hall | to the player's room | to the kitchen |
  | kitchen | to the hall | to the corridor |
  | corridor | to the kitchen | the lift |
  | ground floor | to the street | the lift |

- The player's room has one more door, left of the right one: a smaller, light green door with a toilet sign.
  It leads to the toilet room. The emblem never hangs behind it.

- The door from the kitchen to the corridor leads out of the flat. It opens only while the character wears the
  kimono or school uniform from the wardrobe.
- A door that the character cannot enter has a crossed-out hand. A tap on the hand or on the door does not open it: a
  notification says why ([notices.md](notices.md)).
  These include the door out of the flat in home clothes, the school door without a uniform, and the club door without a kimono or on a day without
  training and, from inside, during the push-ups and warm-up: [metro.md](metro.md), *The club*, *Push-ups*, *Warm-up*.
  During active [BJJ practice](bjj-training.md), an exit tap asks the player to close practice first.
  Close returns to the ordinary controls before the player can use the exit.
- While the plain hand shows on a door, a tap on the hand or anywhere on the door opens it. Half a second
  later its room opens. More taps change nothing. On the closed door of the club the player knocks first:
  [metro.md](metro.md), *The club*.
- The character comes out beside the door it came through, not in front of it, with the look, the movement
  and the buttons of the player's room. So no hand shows on that door, and a fast tapper does not fall
  straight back.

## The hand

A round button with a hand and no text. It lies right on the thing that it uses.

Small drawings reward a closer look. At some marks, a nearby hand or Space shows a short caption.
Ordinary interactions take priority. Move away, leave the room or open settings to dismiss the caption.
Discoveries give no items and do not change play. The lift has a wordless decoration, not an extra hand.

- Size: 60 pixels wide. In a window smaller than 800x600 it shrinks with the room. It never grows with a big window.
- The button, its border and the hand are half transparent, so the thing behind them shows.
- It shows only when the character is at it: the middle of the character is less than half a door from the middle of
  the hand. At two hands, both show.
- On a desktop one press of space uses it. Of two hands, space uses the one nearest to the character; at the same place,
  the thing in the open furniture.
- In the scrolling gym, Space compares the projected on-screen hands with the player's projected world center.
  It cannot select an offscreen hand. The same blocked-action rules still apply.
- On a door that the character cannot enter, a red line crosses the hand out: *Doors*.
- Interaction labels (such as school door and object captions) stay on or directly above the upper edge of their own doors or target objects, with matching tap areas, never anchored to the character.
- Connected hands require both authoritative reach and displayed proximity. Interpolation never increases reach or enables an offscreen target.

| Thing | Tap | Next tap |
|---|---|---|
| door, also of the toilet, the lift and the McDonald's | opens, and leads to its room; a crossed-out hand opens nothing, and a notification says why | – |
| bed | the character lies under the blanket; solo sleep fast-forwards until 8:00 next day, or rests one hour in the kimono; shared time stays normal: [clock.md](clock.md), *Bed* | the character stands where it stood before |
| bedside table | opens, and stays open until the player leaves the room | closes |
| fridge, kitchen cabinet on the wall or under the sink, cabinet under the washbasin | opens, and stays open until the player leaves the room | closes |
| wardrobe | opens, and stays open until the player leaves the room | closes |
| thing in open furniture | the character takes it | goes back to its place |
| kimono or school uniform in the open wardrobe | the character wears it instead of the other outfit | returns it and wears home clothes |
| sofa | the character sits on its left seat; a walking pet continues its patrol | the character stands where it stood before |
| free seat in a train | the character sits on it; time accelerates only alone: [metro.md](metro.md), *Seats* | the character stands where it stood before |
| chair | the character sits on it, behind the table | the character stands where it stood before |
| stove | cooks: *Cooking* | nothing while it cooks; a ready dish has its own hand, and the character takes it |
| sink, washbasin | water runs and foam rises for two seconds | washes again |
| toilet | opens | the character sits on it, in its clothes; one more tap makes it stand and closes the toilet |
| bath | the character lies in the foam, with only its head out | the character stands where it stood before |
| pet | stops its travel at its current place for about a second: the pet snuggles and hearts rise, then travel resumes | strokes it again |

While the character lies or sits, only the hand of that bed, sofa, seat, chair, toilet or bath shows. Only that
hand makes it get up: the arrows and the doors only show a notification ([notices.md](notices.md)). The settings button works.

## Things to take

| Furniture | Thing |
|---|---|
| fridge | raw pasta, an apple, milk, a ready-to-eat cake, drinking-water bottle |
| kitchen cabinet on the wall | a plate, cookies |
| kitchen cabinet under the sink | a mug, jam |
| cabinet under the washbasin | soap, shampoo, toothbrush |
| wardrobe, beside the kimono | a towel |

- The thing shows only in open furniture, with its own hand on it. The hand stays on its place while the
  character carries the thing.
- Open-storage items also offer an early foreground icon, localized action/name and linked source outline before body overlap.
  The original source remains usable. Space uses the highlighted displayed cue; exact ties favor an item over its holder.
  A decorative pet loses an exact tie to every eligible non-pet target. Ordinary door reach does not expand.
- The character carries the thing in its hand, on a walk, in a jump and to the other rooms. On the sofa, a
  chair, the toilet or a seat in a train the thing lies on its lap; in the bed and in the bath it does not show.
- Four inventory slots retain the things the player takes. Selecting one supplies the carried thing: [inventory.md](inventory.md).
- Taking another item never returns a possession automatically. Tap its original source hand for an explicit return.
- The bedside table opens and closes, and holds cookies and a small phone with separate nearby hands.
  The phone uses the same inventory and original-source return: [phone.md](phone.md). The kimono remains only in the wardrobe.
- Room transitions preserve slots, selection and unfinished use. Both settings screens retain the same scene and open furniture through sleep/wake.
- Combined inventory/settings verification remains required; the presence of those hooks alone does not complete acceptance.

### Cooking

- A tap on the stove with raw pasta in the hand cooks pasta: the raw pasta goes into the pot. Any other tap bakes a pie.
- It takes three minutes of the game clock, also while the character is in another room. A number over the stove
   counts the minutes down. While it cooks, a tap on the stove changes nothing.
- Joining or reconnecting on another calendar preserves the remaining cooking wait, also across rooms and paused settings.
- The ready pie or pasta stands on the stove with its own hand. Its place is there until the character has eaten it.
  Then the stove cooks again.
- Food never runs out. The stove follows its current game-clock preparation time across rooms.
- Both settings screens preserve the current stove, cooking time, carried item and worn kimono.
- Shared calendar advancement can complete stove preparation during local settings. A source correction rebases its timestamp without changing remaining duration.

### Eating

Drinking water uses its own contextual action, including during club practice: [hydration.md](hydration.md).
At the kitchen sink, a selected partial or empty bottle offers explicit Refill while the player stands free of other use.
The normal sink hand still washes hands and never refills water automatically.

- Food is an apple, milk, cookies, jam, a pie, fridge cake and cooked pasta. Raw pasta is no food.
- While the character has food in its hand, a round button with a drawing of that food shows left of the up button, in
  every room and place. A tap on it: the food goes to the mouth, gets smaller for a second and a half, and is gone. It is
  in its furniture again.
- The button does not show in the bed, in the bath and during push-ups. In the McDonald's it does not show while the menu
  is open or food is on the tray: the hand at the table is there.
- In the club the button also hides during automatic warm-up and active BJJ practice. It returns when the activity ends or practice closes.
- Takeaway dishes use this same selected-food path. Unfinished use locks its slot until completion: [inventory.md](inventory.md).

### Drying and brushing

- The existing wardrobe towel offers Dry when selected. It moves across the face and upper body for two active seconds.
- The toothbrush in the open washbasin cabinet has its own nearby pickup and explicit return hand. When selected, it offers Brush teeth.
- Brushing moves the toothbrush at the mouth for three active seconds. Its picture and inventory icon show a turquoise handle and white bristles.
- Both actions keep the same selected item and source ownership. Neither item is food, shrinks with use or needs a replacement.
- The player can walk, jump and change rooms during household use. The item follows the character's position, facing and room scale.
- Seated or covered rest, hand washing, menus and table meals, push-ups, warm-up, active lessons, settings and opening a door pause household use.
- The activity resumes its remaining active time afterward. The ordinary hand or lap pose shows while another activity pauses it.
- Return either item through its original nearby source hand after use. A busy item notice explains refused pickup, selection or return during unfinished use.
- No washing prerequisite, wetness meter, toothpaste, hygiene score or health effect applies. Use is available in ordinary play in any room.
- The washbasin cabinet's opening hand sits at its upper-left edge, clear of the toothbrush hand below it and soap and shampoo to its right.

## Wardrobe

- The wardrobe also holds a school uniform: navy jacket, white shirt and dark trousers, for every age and gender.
  Its separate nearby hand and localized Wear/Remove cue stay clear of the kimono, towel and wardrobe-opening hand.
- Wearing either outfit replaces the other. Removing the worn outfit restores home clothes. Neither outfit uses inventory slots.
  A full bag does not prevent dressing; unfinished item use, settings, distance and a closed wardrobe still prevent it.
- Both outfits permit leaving home, using the complete lift cabin and outdoor travel.
  School requires the uniform and refuses kimono or home clothes with a clear notice.
  The club requires kimono before entry, late penalties, warm-up or practice. Uniform never grants fighting eligibility.
  The existing school questions and educational solo movements remain available in uniform.
- Uniform has no BJJ belt. Its jacket, trousers and sleeves follow the same body, movement, sitting and school poses as the actor.
  Walking and running show the same navy jacket as standing: it fully covers the home T-shirt, in side and front view.
  The kimono retains its selected color and belt. Editing these selections does not replace the worn uniform.
- The running game retains its outfit across rooms, both settings screens and server reconnect.
  Fresh games still start in home clothes; clothing adds no device-save record.

- It stands in the toilet room, at the right end. The kimono that the player chose hangs in it, white for
  "no kimono". It is the only kimono of the flat, and the character never carries it in its hand.
- The character wears the kimono in place of the T-shirt and the trousers, with the selected white or grey-white belt.
  "No belt" stays beltless. The kimono's hand stays in its place in the open wardrobe.
- The belt keeps its own color, stripe and black rank details, without the kimono's tint.
  It follows the character's position, size, facing and rotation in every gameplay scene and animation.
  A blanket or bath foam covers the belt with the body. Getting up restores it; returning the kimono removes it.
- The kimono stays on in every room and through character settings. Its color follows a valid character edit.
  Its belt follows the updated belt choice: [settings.md](settings.md).
- The character can carry a thing while it wears the kimono.
- A towel lies on a shelf under the kimono. The character takes it like any other thing: *Things to take*.

## Hall

- Walls and floor: blue wallpaper, stronger than the light blue of a boy's room, and the wooden floor of
  the player's room, over the whole window.
- Sofa: big and blue, in the middle of the window.
- Pet: the chosen cat, dog or rabbit briefly rests on the sofa, steps down and walks back and forth on the hall floor.
- Cats and dogs step; rabbits hop. The animal faces its travel direction and turns before either doorway.
- Its nearby hand follows its current position. Pointer taps and Space use the same live target, not the old sofa position.
- Petting stops travel without returning the pet to the sofa. Repeated taps do not restart the stroke or add hearts.
- The pet stays inside the private hall. Leaving destroys its local drawings and effects; returning starts one fresh pet.
- With "no pet", the hall shows no household animal, pet hand or hearts. The sofa remains usable.
- This movement adds presentation only. It changes no gameplay authority, inventory, rewards, purchases, shared time or multiplayer fields.

## Kitchen

- Walls and floor: yellow wallpaper and grey-blue tiles, over the whole window.
- Furniture: one row with a fridge, a stove and a sink, in the middle of the window. A wooden cabinet is on
  the wall above the sink, and one is under it.
- Table: with a checked cloth and three chairs, at the right end, in front of the foot of the right door. A character on a
  chair sits behind the table.
- The furniture, table and chairs share one wall-relative baseline, including in portrait windows. Their reference-layout spacing stays unchanged.
- The right door leads out of the flat.

## Toilet room

- Walls and floor: light green tiles with a row of flowers, and white and turquoise tiles with a pattern, over
  the whole window.
- Furniture: in the middle of the window, a toilet, a shelf with a plant, a washbasin under a gold mirror with two
  lamps, and a bath under a pot with flowers and a towel. At the right end, the wooden wardrobe: *Wardrobe*.

## Corridor and lift

Eligible kimono-wearing riders can demonstrate BJJ moves inside the cabin.
Automatic arrival cancels unfinished combat without delaying travel: [combat.md](combat.md).

- Corridor: cream walls with green panels and the tiles of the kitchen, over the whole window. It is on the floor
  that the player chose in the character settings.
- Lift: metal doors with two windows. A sign over the doors shows the number of the floor, the same in every
  language.
- Cabin: metal walls and a dark floor. The character walks and jumps there, and no hand shows.
- Ride: from the corridor down to the ground floor, 0, and from there back up to the chosen floor, one floor per
  second. The sign counts, and the floors pass behind the windows: upward on the way down. At the end the doors
  open by themselves, and the character comes out beside the lift.
- Connected boarding confirms the separate cabin after half a second. Travel then takes one real second per floor,
  followed by half a second with open doors before automatic exit. The server owns every phase.
- A boarded trip captures its house, departure floor and destination. Settings edits affect later trips, not that ride.
  Settings and connection loss retain its remaining active travel time, position and private possessions.
  Shared calendar time and empty-lift pickup remain independent; recovery never adds hidden browser frame time.
- The occupied cabin has no usable door target. Walking and jumping remain available during travel, but boarding and exit
  pause actions. Arrival places the character outside the landing door's reach, so repeated taps cannot board again.
- Ground floor: the same corridor with the sign 0. In place of the door to the kitchen it has the green door of the
  house, which leads out to the street.

## Place of the clock

In the toilet room, corridor, lift cabin and ground floor, reserve the shared [clock and school reminder strip](clock.md).
Keep only the wall behind its two HUD rows, with both settings buttons clear at opposite corners.
