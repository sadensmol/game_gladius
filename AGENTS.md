# Gladius — project memory

Lasting rules of the owner. Every change follows them. A change that breaks one updates its line on purpose.

## Product

- Gladius is a browser game for learning Brazilian jiu-jitsu, training and teaching: one page with sprites, text, sound and music.
- Gladius is exclusively Brazilian jiu-jitsu (BJJ). Interpret every project request in the BJJ context. Use only BJJ techniques and combat rules in every setting, including the street and the gym. Do not use strikes.
- Warm-ups and exercises support BJJ training.
- Each player selects one BJJ attack and one BJJ defense from the lists of its current position. Rules: [docs/combat.md](docs/combat.md).
- BJJ combat goes in chains by position: a won takedown keeps the partner down, and each position — standing, opponent down, guard, side control, mount — has its own attack and defense lists for the top and the bottom fighter, which switch with the position. The first move of each list is the most common one and is selected by default; the last list holds submissions. The fighter underneath can defend in every position, also against a submission. Rules: [docs/combat.md](docs/combat.md).
- Holding an attack or defense control opens its move selector; a short tap uses its selected move. Rules: [docs/combat.md](docs/combat.md).
- Worn-kimono characters can use BJJ moves in every eligible gameplay place, including streets and playable lifts; private places stay private. Rules: [docs/combat.md](docs/combat.md).
- The server resolves online BJJ exchanges, including timely defense and simultaneous attacks, and shares only visible action state. Rules: [docs/combat.md](docs/combat.md).
- The player makes a character first: girl or boy, name, age 3–50, belt, floor 1–5, the metro stop where it lives, pet and its name, kimono color. Rules: [docs/character.md](docs/character.md).
- On the character setup screen a hint at the top says what is missing, for example that no kimono is chosen. Rules: [docs/notices.md](docs/notices.md).
- The game remembers every answer of the character setup screen on this device, in the browser. On a later launch the setup screen opens with the saved answers filled in.
- On a first launch the setup screen has a white belt, a black kimono, floor 1, age 8 and the stop Varketili already chosen. A saved answer always wins. Rules: [docs/character.md](docs/character.md).
- The pictures of the girl and the boy on the setup screen follow the answers: both wear the selected kimono color and belt and show the age — a smaller body, a child's details and a smile with all teeth for a child, stubble and then a beard for a man, no braids for a grown woman. Hair turns grey only after 40, a beard only after 45. Rules: [docs/character.md](docs/character.md).
- Every option selected on the setup screen, from a saved previous run or from a default, shows on the pictures from the first moment the screen opens, on the girl and the boy alike. They change together and without a jump. Rules: [docs/character.md](docs/character.md).
- The current time and the day of the week show at the top of every screen, also of a new one. Rules: [docs/clock.md](docs/clock.md).
- When something is wrong or not allowed, a notification at the top of the screen explains it, on every screen and in the game language. It never covers the clock. A new place that refuses something shows one too. Rules: [docs/notices.md](docs/notices.md).
- The solo game starts on Monday at 8:00. Alone, sleeping without the kimono fast-forwards to 8:00 the next day; kimono rest fast-forwards one hour. With two or more joined games, all connected players use the server clock, also in private apartments; sleep and rest do not accelerate it. Rules: [docs/clock.md](docs/clock.md).
- At normal speed one game minute takes three real seconds. Shared online time advances on the server and does not pause for one player's settings. Solo intro and character setup still pause local time. Rules: [docs/clock.md](docs/clock.md).
- Trainings are on Tuesday and Thursday at 10:00 and on Saturday at 17:00. Rules: [docs/clock.md](docs/clock.md).
- On training days the top clock HUD reminds the player of that day's BJJ training time, using the existing schedule. Rules: [docs/clock.md](docs/clock.md).
- Every character with an age and a gender moves by them, on every screen: an adult walks faster and jumps higher than a child, a grandmother barely walks, a boy jumps higher than a girl, and a girl walks faster than a boy. Rules: [docs/character.md](docs/character.md).
- Players can be children. Gameplay presence sends only what peer screens need to draw; it sends no names or private text. The separate online roster shows character names. There is no chat. Rules: [docs/together.md](docs/together.md).
- TECH-142 owns selected-belt rendering whenever a character wears the kimono, including remote avatars. The shared appearance contract carries the selected belt; an absent remote value never implies a belt. Rules: [docs/multiplayer-appearance.md](docs/multiplayer-appearance.md).
- Training hydration defaults to three sips per twelve game minutes. TECH-143/144 own inventory and hydration; bottle contents remain per-player state. Shared world time stays independent of each player's paused activity and presentation. Rules: [docs/world-time.md](docs/world-time.md).
- The kitchen has a drinking-water bottle that the player can take to BJJ training in the existing private inventory. Its remaining contents persist with the player. Rules: [docs/hydration.md](docs/hydration.md).
- During BJJ training, missing the required water makes the player unwell and miss part of the training. Rules: [docs/hydration.md](docs/hydration.md).

## Platform

Autopilot may push this project and open pull requests on GitHub without another approval; follow .autopilot/config.json for automatic merge and tests.

- Every main build deploys automatically to the Cloudflare edge: a Worker serves the game at https://gladius.sadensmol.com and a Durable Object runs the online game. No tunnel and no home board serve the public game, so it works while the board is down. Rules: [docs/deploy.md](docs/deploy.md).
- The edge and the board run the same Go game server; a gameplay change is made once, in Go.
- A pull request deploys nothing to Cloudflare: no preview Worker and no test URL. Changes are tested only on the single deployment https://gladius.sadensmol.com, which every main build updates. Rules: [docs/deploy.md](docs/deploy.md).
- The Cloudflare account runs on Workers Paid ($5 a month), bought by the owner, for the edge game server. Rules: [docs/deploy.md](docs/deploy.md).
- Players share the game in rooms of at most 8–10 players, each room its own game world; more players open another room, up to the server limit, so the server does not overload. Rules: [docs/together.md](docs/together.md).
- A paid service is only proposed, with what it is, where to set it up and its price; the owner buys and sets it up.
- Opening a menu or either settings screen keeps an already public character visible at its confirmed world position; settings still pause its actions, and private rooms and belongings stay private. Rules: [docs/together.md](docs/together.md) and [docs/settings.md](docs/settings.md).
- Run needed browser checks headlessly in the remote run environment; never use a host session for browser testing.
- Use existing GitHub permissions and credentials. Never request broader scopes, refresh authorization, switch accounts or create SSH keys for delivery.
- The game works in Safari on iPad, and its sounds play there on the first tap.
- Game settings control background music and sound effects independently. Each location has its own fitting sounds. Rules: [docs/audio.md](docs/audio.md).
- New music and sounds are generated originally or come from compatible free libraries, with source attribution and reuse terms. Rules: [docs/audio.md](docs/audio.md).
- On a phone or tablet the on-screen keyboard opens only for a text field. A tap on anything else closes it.
- The browser and server use a validated, versioned binary Protobuf multiplayer contract. Running game membership stays connected independently of public-scene visibility. Rules: [docs/multiplayer-protocol.md](docs/multiplayer-protocol.md).
- The server owns connected gameplay state and resolves player intent, including private possessions and activities. Only the owner receives private state; peers receive the allowed public projection. Browsers never overwrite a running game with final client state. Rules: [docs/multiplayer-protocol.md](docs/multiplayer-protocol.md).
- On desktop, number keys 1–9 and 0 for slot 10 select available inventory slots, with each key shown below its slot. The default inventory still has four slots. Typing and blocked controls never select gameplay items. Rules: [docs/inventory.md](docs/inventory.md).
- On a phone the inventory never hangs on the screen: a round inventory button hides it, and a tap opens it as a tidy panel, beautiful and easy to use in portrait and in landscape. Rules: [docs/inventory.md](docs/inventory.md).
- On a desktop, left and right arrows walk, Ctrl with a direction runs, up jumps and space uses the nearby hand; every screen with these controls follows the same rules, and typing moves nothing. Rules: [docs/character.md](docs/character.md).
- On touch devices, one held direction walks; tap and release, then press and hold the same direction to run until release. Rules: [docs/character.md](docs/character.md).
- Running moves the local character at 7 times its age- and gender-specific walking speed with a matching faster stepping cadence; walking, jumping, NPCs, automatic warm-up and the game clock stay unchanged. Rules: [docs/character.md](docs/character.md).
- Online movement stays smooth on the Cloudflare edge: the own character moves at once by client prediction and the server's confirmations correct it gently; other characters are drawn between server samples, timed by their arrival. The server still owns every position, and display motion never authorizes an action. Rules: [docs/together.md](docs/together.md).

## Flow

- The game opens on the intro screen with the language buttons, the logo and the fighter. A tap on the fighter greets the player and opens the character setup screen. "Готово" opens the training screen.
- The intro screen is always the first screen of the game. A new screen never goes in front of it and never replaces it.
- The training screen shows the player's room over the whole window, with no white stripes at the edges: wallpaper, a wooden floor, a bedside table in the bottom-left corner and a bed next to it. The wallpaper is light blue for a boy and pink for a girl; the bed suits a boy, a girl or an adult. A Gladius emblem hangs on the wall, in the middle of the screen. Rules: [docs/character.md](docs/character.md).
- The player's character starts in home clothes: a white T-shirt and blue trousers, without a belt, until it changes at the wardrobe. Rules: [docs/character.md](docs/character.md).
- Whenever the player wears the kimono, it wears the selected BJJ belt in every gameplay scene and animation. Preserve the supported belt color, stripes and rank details. “No belt” stays beltless. The belt follows its actor's position and scale. Rules: [docs/rooms.md](docs/rooms.md).
- The training screen has left and right movement buttons, a jump button, the existing top-left character settings button, and a separate top-right game settings button. Character movement stays natural. Rules: [docs/character.md](docs/character.md) and [docs/settings.md](docs/settings.md).
- Attack and defense are round buttons in the design of the movement buttons, in one fixed place next to jump on every screen with combat: above jump in a tall window, left of jump in its row in a wide window where two 44 px buttons fit there, else above jump as in a tall window; they never disappear for lack of room in the row. They never move during play. Rules: [docs/combat.md](docs/combat.md).
- A character in a kimono faces a side: it keeps the side it last walked to when it stops. Its BJJ moves go to that side, and an attack reaches only a partner on that side. Moves work in both directions. Rules: [docs/combat.md](docs/combat.md).
- Combat is the core of the game. A grab is never only an animation: a partner who stands next to the attacker on the facing side, chest to chest or one short step away, is in reach, and the attacker really holds it. In a BJJ exchange both fighters act on each other: the attacker grips the partner's legs or waist, and the partner visibly defends, escapes or falls. Both animations match on every screen. Rules: [docs/combat.md](docs/combat.md).
- Characters with an age follow the age height rule on every screen. The school teacher is an adult and has adult height. Rules: [docs/character.md](docs/character.md).
- Character settings and game settings are separate. Character edits continue the same running game, location, clock and progress instead of starting again. Rules: [docs/settings.md](docs/settings.md).
- The player's room has two doors on the right: the right one to the hall and, next to it, a smaller one with a toilet sign to the toilet room. When the character comes to a door, a hand appears right on the door; a tap on the hand or on the door opens it and leads to the next room. Rules: [docs/rooms.md](docs/rooms.md).
- The toilet room looks beautiful: patterned tiles, flowers and a gold mirror. The character can use the toilet, wash its hands and take a bath there. Its door, on the left, leads back to the player's room. Rules: [docs/rooms.md](docs/rooms.md).
- The next room is the hall: blue wallpaper, a wooden floor and a big blue sofa. The selected pet can rest on the sofa and visibly walk around at home instead of staying there permanently. It has two doors: the left one leads back to the player's room, the right one to the kitchen. Rules: [docs/rooms.md](docs/rooms.md).
- Household pet movement stays within private home scenes and preserves apartment privacy. It never adds pet names or pet movement to multiplayer presence. Rules: [docs/rooms.md](docs/rooms.md).
- Behind the hall is the kitchen. It has a table with three chairs and a stove that cooks pasta and bakes a pie. Its left door leads back to the hall, its right door leads out of the flat, to the corridor. Rules: [docs/rooms.md](docs/rooms.md).
- Preserve the separate playable elevator cabin, its complete entry, timed ride, automatic exit and return between the chosen floor and ground floor 0; never skip, weaken or delete the last lift-flow behavior regression. Rules: [docs/rooms.md](docs/rooms.md).
- The ground floor of the house has a door to the street, at its left end. On the street the character walks to the metro and goes down to the platform of the metro stop where it lives. Rules: [docs/metro.md](docs/metro.md).
- On the streets over Samgori, ginger Bukhanka and black Chernops run; over 300 Aragveli, white Bellops runs; over Liberty Square, brown Tatushka runs. Rules: [docs/metro.md](docs/metro.md).
- A train comes every 10 minutes of the game clock. The first one goes 8 stops to Station Square; there a passage leads to the second one, which goes 2 stops to Technical University. Trains go both ways. Rules: [docs/metro.md](docs/metro.md).
- At every stop the train opens its doors: the player can get off, walk around the city there, come back and ride on with the next train. Rules: [docs/metro.md](docs/metro.md).
- Street routes keep spatial direction: the way back uses the opposite direction, never another same-direction passage that immediately returns to the same metro station. A genuine square loop needs three or four consistent turns. Preserve existing destinations. Rules: [docs/metro.md](docs/metro.md).
- People sit in the metro train. The player can take a free seat with the hand. Alone, sitting accelerates time and the ride; shared online time and rides do not accelerate because one player sits. Rules: [docs/metro.md](docs/metro.md).
- At metro stops, new passengers enter through the open train doors and walk to free seats. The carriage gives the player enough room and time to reach a free seat. Rules: [docs/metro.md](docs/metro.md).
- From the Technical University platform stairs lead up to a street. The way to the jiu-jitsu club goes straight along it, then to the left along another street past a McDonald's. Rules: [docs/metro.md](docs/metro.md).
- On the second street to the club the character can go into the McDonald's. At the counter the player chooses dishes from a menu and orders them, waits, and the character eats them at the table. Rules: [docs/mcdonalds.md](docs/mcdonalds.md).
- At Varketili, the player can enter a large shop and buy water and everyday items into the normal inventory. Rules: [docs/shop.md](docs/shop.md).
- A retained shopping centre has a nearby usable entrance and lets the character go inside, choose goods and leave with them. Rules: [docs/metro.md](docs/metro.md).
- On a training day the club door is open before the training. The trainer, the fighter in the orange kimono, meets the player inside and says hello, come to training. Rules: [docs/metro.md](docs/metro.md).
- After the start of the training the club door is closed and the player must knock. The trainer says that the player is late, and the player does 100 push-ups with a push-up button. Rules: [docs/metro.md](docs/metro.md).
- The Gladius emblem hangs outside the club, over its door. Rules: [docs/metro.md](docs/metro.md).
- In the club, after the trainer's hello, the other people come in. All run in a circle, do forward rolls and back rolls together, and then the trainer starts the training. Rules: [docs/metro.md](docs/metro.md).
- In BJJ training, the orange-kimono coach visibly demonstrates three movements. The player repeats them in the same order using five choices at the bottom, each with a recognizable BJJ movement picture and its name. Rules: [docs/bjj-training.md](docs/bjj-training.md).
- For BJJ demonstrations, the classmates move aside and gather beside the player, leaving the coach and the lesson clear. Rules: [docs/bjj-training.md](docs/bjj-training.md).
- The gym is wider than the usual view. Left and right walk through it while the view follows; the movement and lesson controls stay within reach on phones and tablets. Rules: [docs/bjj-training.md](docs/bjj-training.md).
- The hand also appears right on the bed, the bedside table, the sofa, the pet and everything in the kitchen and in the toilet room — the fridge, the stove, the sink, the cabinets, the chairs, the toilet, the washbasin and the bath — when the character comes to them. A tap on it: the character lies down in the bed or gets up, the bedside table, the fridge or the cabinet opens or closes, the character sits down on the sofa or a chair or gets up, the pet is stroked. Rules: [docs/rooms.md](docs/rooms.md).
- The hand is small and half transparent on every device, also on an iPad. It shows only when the character has come right up to the thing. Rules: [docs/rooms.md](docs/rooms.md).
- Interaction labels stay on or directly above their own doors or target objects, never anchored to the character. Rules: [docs/rooms.md](docs/rooms.md).
- On a door that the character cannot enter, the hand is crossed out. A tap does not open it: a notification says why. Rules: [docs/rooms.md](docs/rooms.md).
- A wardrobe in the toilet room holds the chosen kimono and a school uniform; wearing one replaces the other, never uses inventory slots, and either outfit permits leaving the flat and outdoor travel. Rules: [docs/rooms.md](docs/rooms.md).
- The player keeps takeable things and food from furniture, bedside storage, outdoor finds and McDonald's takeaway in a default four-slot inventory. Rules: [docs/inventory.md](docs/inventory.md).
- The selected inventory item is the thing the character carries. Tapping its selected slot again frees the hands without removing belongings, even with all four slots occupied. Food can be eaten wherever the current activity permits. Rules: [docs/inventory.md](docs/inventory.md).
- Nearby storage items remain identifiable before the character covers them, with a clear source-linked target that does not hide other items or controls. Rules: [docs/rooms.md](docs/rooms.md).
- A selected inventory item offers its supported contextual action when the place and activity permit it. Inert items never offer a false use action. Rules: [docs/inventory.md](docs/inventory.md).
- Inventory belongs to the individual player. Its items, amounts, unfinished use and selected slot survive rooms, gameplay pauses and both settings screens. Valid saved inventory returns on this device. Rules: [docs/inventory.md](docs/inventory.md).
- A full inventory refuses another item with a notification in the chosen language. It never silently replaces, duplicates or loses an item. Rules: [docs/inventory.md](docs/inventory.md).
- Worn kimono, its selected BJJ belt and the school uniform remain clothing, not inventory items. Rules: [docs/inventory.md](docs/inventory.md).
- School entry requires the school uniform; kimono and home clothes are refused with a clear explanation in the chosen language. Rules: [docs/school.md](docs/school.md).
- School uniform does not permit BJJ club training or fighting; kimono permits those activities subject to their existing rules. Rules: [docs/rooms.md](docs/rooms.md).
- A small phone lies in the player's bedside table. The player carries it in the four-slot inventory and can use it while standing in a metro train. Rules: [docs/phone.md](docs/phone.md).
- The fridge holds raw pasta and cake. The player takes both through the existing nearby item hands into the four-slot inventory. Rules: [docs/inventory.md](docs/inventory.md).
- Raw pasta cooks on the existing stove. The player takes the cooked pasta and eats it; fridge cake is ready to eat. Rules: [docs/inventory.md](docs/inventory.md).
- The player can take the bathroom towel, dry themselves with it and put it back through the nearby item interactions. Rules: [docs/rooms.md](docs/rooms.md).
- Bathroom storage holds a toothbrush that the player can take, use to brush their teeth and put back. Rules: [docs/rooms.md](docs/rooms.md).
- TECH-148 owns the small phone in the bedroom bedside table, for use while standing in the metro without a seat. Rules: [docs/inventory.md](docs/inventory.md).
- Two people who play at the same time meet in the metro, on the streets and in the club. They see each other move and can give a high five. Rules: [docs/together.md](docs/together.md).
- During a running game, game settings offers a named list of joined players, including players in private apartments and settings. Players meet in station-qualified house common areas and lifts, home/metro streets, trains, platforms, McDonald's and the gym. House landings also match the floor. Apartments stay private per player, even with the same home station and floor. Rules: [docs/together.md](docs/together.md).
- In the gym, players and interaction targets use the same world positions on all devices. Scrolling changes only the view. Rules: [docs/together.md](docs/together.md).
- At Avlabari the character can enter fictional School No. 98, with an after-lunch arrival goal of 14:20 game time and five playable BJJ lessons. Rules: [docs/school.md](docs/school.md).
- School timing reads the common game clock, including authoritative online time. A school lesson never jumps, speeds up or pauses other players' clocks. Rules: [docs/school.md](docs/school.md).
- The school is a public school-place type for shared presence. Private apartments stay private. Rules: [docs/school.md](docs/school.md).
- The ordinary school arrival reminder appears at the top with the clock, in its own HUD layer, separate from room and metro signs, consistently across rooms. Rules: [docs/school.md](docs/school.md).
- School play includes walkable classrooms, short BJJ questions and answers, breaks and a kitchen/café. Rules: [docs/school.md](docs/school.md).
- School status, lesson controls and interactions stay readable within the normal game interface, without an opaque dark overlay across the play area. Rules: [docs/school.md](docs/school.md).

## Style

- Every represented Tbilisi metro station and street entrance has distinct, recognizable architecture and local setting based on public references, in the existing flat-vector style. Keep source URLs and distinguish verified features from artistic choices. Rules: [docs/metro-visuals.md](docs/metro-visuals.md).
- Every station street extends left and right with real player travel, a following view, sensible world boundaries and room for local buildings, shops and cafes. Existing routes, shared world positions, HUD and mobile controls keep working. Rules: [docs/metro-visuals.md](docs/metro-visuals.md).
- Varketili keeps substantial multi-storey residential buildings and its playground, not shed-like substitutes. Rules: [docs/metro-visuals.md](docs/metro-visuals.md).
- Every location keeps coherent, varied scenery; street buildings reduce excessive empty sky, and internal scenery joins never cut neighboring buildings. Rules: [docs/metro-visuals.md](docs/metro-visuals.md).
- Every screen looks right in every window, big or small: the walls, the floor, the doors and the things of a room have one scale and stand in their place. The door of a metro train never covers a window. Rules: [docs/rooms.md](docs/rooms.md).
- Every screen has its own layout for portrait and for landscape windows. Its elements rearrange for each orientation, for example two columns in landscape, instead of one layout that only gets smaller. Texts stay readable and all controls stay inside the window. Rules: [docs/layout.md](docs/layout.md).
- The game fills the whole browser window, on a white background with black text. The room of the training screen covers the whole window instead.
- The character setup and game settings screens show the Gladius dojo backdrop over the whole window, with their black-text controls on a light card. Rules: [docs/settings.md](docs/settings.md).
- Pictures are flat vector drawings in the style of the title fighter. New characters and animals use the same style.
- Metro landmarks form coherent flat vector scenery with their surrounding terrain and houses, using consistent scale, perspective and depth. Never paste rectangular landmark pictures over unrelated buildings. Rules: [docs/metro.md](docs/metro.md).
- The title fighter wears an orange kimono.
- Combat animations show the real BJJ technique of every move and its outcome, smooth and natural, in the flat-vector style. Rules: [docs/combat.md](docs/combat.md).

## Language

- The player chooses the game language on the intro screen: Georgian, Russian, Ukrainian or English. Georgian is the default.
- The game remembers the chosen language on this device and uses it on every screen.
- Every text of every screen and the trainer's speech exist in all four languages; a new text comes in all four. Texts and rules: [docs/language.md](docs/language.md).
- The trainer speaks the chosen language.
