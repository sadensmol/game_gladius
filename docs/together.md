# Together

Two or more people who play at the same time, each on an own device, see each other's characters.

## Where players meet

- Players meet in the metro, in its trains, on all streets and in the club. They do not meet in the street of the house:
  two homes can be at two stops. They do not meet inside the house and the McDonald's.
- Players meet by the place only. Each player keeps the own game clock, trains and club door. In the same train two
  players see each other at any station of their rides.
- A place shows at most 7 other characters.

## What shows

- Another character has its own sex, age and kimono color, and always wears the kimono. It stands behind the own
  character. A character that sits in a train stands on the other screens.
- A walk, a jump and push-ups of one player show to the other one within half a second.
- A character that goes away is gone at once.

## High five

- Come right up to another character: a hand appears on its chest. Where a button is in the way, the hand is on the head
  or on the belt.
- A tap on the hand gives a high five. On both screens both characters jump, with stars between them. More taps within
  a second change nothing.
- Push-ups come first: there is no hand then, and the character that does them does not jump.

## Without a connection

- The game works alone, with no message. The other characters go away, and the game tries again by itself: after 1, 2,
  4 and up to 30 seconds.

## Safety

Players can be children, and anybody can send a message to the server.

- The game sends only the place, the position, the movement, the sex, the age and the kimono color. It never sends a
  name or a text. There is no chat.
- The server and the game check each message and drop a wrong one. Right and wrong examples for both:
  `web/src/meet/wire-samples.json`.
- The server passes a message only to players in the same place. It takes 100 players, 20 messages a second from each
  one, and only pages of the game. It stores nothing, and its log only counts the players.
