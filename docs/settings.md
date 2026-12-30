# Settings

The existing person-and-gear button at the top-left opens character settings.
The plain gear at the top-right opens game settings.
Both screens keep the clock visible and use the chosen game language.
In managed play, settings queues explicit server Pause. Returning queues valid EditProfile and Resume against the retained owner.
Only confirmed owner state changes gameplay, position, inventory and activities. Opening/recovering/refused transport never enables local mutation.
Descriptions of local activity counters below apply to independent standalone scenes; managed counters belong to the server.
An open restaurant menu or shopping catalogue captures all taps and keys. Close it before either settings screen opens.
Returning retains the shop origin, actor and inventory; a home-stop edit keeps the original street-room identity on exit.

## Backdrop

The character setup screen and game settings stand on one shared dojo backdrop over the whole window, with no white stripe.
The setup screen shows it on the first launch and when it opens from the training screen.
The upper three quarters are a navy wall that grows lighter downwards, with faint light beams.
A gold line over an orange band, the colours of the Gladius emblem and the title fighter's kimono, marks the join of wall and floor.
The floor is tatami: straw-green mats with darker seams, every other row shifted by half a mat.
All controls keep their black text and sit on one white card with rounded corners, a soft shadow and a gold rim at the top.
The card wraps the setup arrangement of the current orientation, the settings column or the open online players list, stays inside the window and never reaches the clock strip.
Every resize and rotation redraws the backdrop and moves the card. The backdrop takes no tap.
The intro screen keeps its white page; the rooms keep their own scenery.

## Character settings

Either settings screen cancels an unfinished combat exchange without replaying it on return.
Settled outcomes remain settled; chosen moves survive settings: [combat.md](combat.md).

The editor uses the existing saved answers, defaults and validation in [character.md](character.md).
Each answer still saves as the player types or selects it.
Done applies only a complete, valid character to the running game.
An invalid draft never replaces the active character.
The existing missing-answer hint explains invalid Done taps. Notices clear when the player changes screens.

On the first setup, Done starts the bedroom.
During a game, Done wakes the same room instead of starting another one.
The character keeps its reached position, carried item, worn clothes and current activity.
This includes school uniform. Editing kimono color or belt does not equip the kimono over it.
Managed wardrobe changes require confirmed owner state; settings, transport loss and a queued request never equip clothing locally.
The four inventory slots, selected slot and unfinished item use stay in the retained scene, even if browser saving fails.
An open [phone viewer](phone.md) also retains its current picture and standing train position through either settings screen.
Returning refreshes the character before restoring phone activity; hidden resizes do not enable viewer callbacks.
Open furniture, orders, passengers, seats, travel time and partial push-ups remain intact.
The club warm-up also keeps its elapsed course, classmates and completed runs or rolls across either settings screen.
The BJJ lesson also retains its demonstration time, answer count and unfinished movement.
The gym keeps its canonical world center and following view. Character edits never convert that center into a viewport-relative offset.
Classmate gathering and lesson staging keep their elapsed time across both settings screens, including a resize while hidden.
Settings pause solo clock advancement and local activity/presentation updates. Returning resumes those local updates without adding paused animation time.
Shared server time and world-calendar schedules continue; settings never pause another player's clock or remove game membership.
Inventory use and restaurant preparation/table eating remain local paused activities. Their real-time counters do not borrow shared world duration.
Club hydration checkpoints the actual world duration before settings and adopts a fresh sample on return.
Shared time spent in settings cannot advance that player's hydration interval or recovery. Bottle contents and earned sips remain intact: [hydration.md](hydration.md).
The stove follows shared calendar advancement; calendar-source corrections preserve remaining preparation through timestamp rebasing.
A sleeping solo character keeps the same sleep endpoint. A seated solo train passenger keeps the faster clock pace.
The controls release held movement fingers and touch running state. A jump keeps its elapsed time instead of restarting.
Held desktop keys and Ctrl running state also clear on entry and return, so an unobserved release cannot resume a walk or run.
Both settings screens retain the Isani shopping centre room, possessions and unfinished item use without restarting.

Valid edits update the character's appearance and movement, the bedroom, the hall pet and wardrobe colors.
The character keeps its horizontal center and floor anchor. A larger body moves inward only when an edge requires it.
The selected kimono color updates even while the character wears it. Selecting no kimono uses the existing white wardrobe fallback.
The worn kimono uses the updated selected belt, with its own color, stripes and rank details. Selecting no belt removes it.
Removing a pet ends that pet's stroke animation, without changing another activity.
Both settings screens retain the hall pet's travel phase, direction and partial petting without adding hidden time.
A hidden resize changes its layout only. Returning with the same species or a name-only edit resumes that state.
Changing species clears the old petting effects and starts the selected animal at its brief sofa rest.
Choosing no pet removes the animal, walking layers, pet hand and hearts at once, without changing the player's activity.

A floor edit does not change the endpoints or elapsed time of an active lift trip.
The corridor and later trips use the new home floor.
The server retains an occupied cabin's captured house and remaining active travel through Pause and reconnect.
A home-stop edit cannot move that ride to another house. Shared time and empty-lift pickup continue independently.
No settings visit clears training counters or sends the player home.
Changing the home stop updates the current platform's home exit and future travel without moving the character to another place.
On the retained home street, its school entrance and local dogs also follow the changed home stop.
The stove, unfinished food, washing, toilet and bath state also stay in the retained scene.
Drying and teeth brushing retain the same selected item and active-time progress through both settings screens.
They resume without counting hidden time, even when a character edit rebuilds the actor or device saving fails.
Shared calendar advancement and corrections never complete these private household activities.

Both settings screens keep an already public character visible at its confirmed position, marked busy; high fives stop.
Menus also retain public presence. Private rooms and belongings remain private; clock membership stays connected.
Resizing a hidden room updates layout only. Explicit return refreshes validated appearance and resumes controls without a new place entry.

## Game settings

Music and Sound effects have separate On/Off switches. Both start on for a new player.
Each switch changes playback at once. Back returns to the paused room.
Music continues during settings. Location ambience stops there, then returns with the room.
The sound-effects switch controls ambience, knocks, trainer recordings and lesson speech. Speech bubbles remain visible when sound is off.
Settings pause owned speech instead of disposing it. Return resumes it only while sound effects remain enabled.

The browser stores audio choices under `gladius.settings`, separately from character answers and language.
Missing or invalid fields use their own enabled default.
If storage fails, switches still control the current game and retain their choices during later settings visits.
Reloading starts a new game at the intro and Monday 8:00; settings do not add a whole-game save.

## Online players

Below the two audio switches, Online players opens a names-only list of joined games, including private/settings members.
Previous and Next page the visible rows and the twenty-entry network pages. Refresh returns to the first page.
Close returns to audio settings; Back then wakes the same training room. The clock stays visible throughout.
Names display as literal single-line text; control/format characters become spaces, and unnamed older members use a localized fallback.
All controls and connection/loading/empty feedback use the chosen game language. No roster action opens a text input or keyboard.
The open list refreshes once a second and removes cached names on disconnect. Closing it cancels its owned timers.
The list never alters clock membership, pauses another player's calendar or resets retained local activity.
