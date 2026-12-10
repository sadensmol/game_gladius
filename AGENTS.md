# Gladius — project memory

Lasting rules of the owner. Every change follows them. A change that breaks one updates its line on purpose.

## Product

- Gladius is a browser game for learning Brazilian jiu-jitsu, training and teaching: one page with sprites, text, sound and music.
- The player makes a character first: girl or boy, name, age 3–50, belt, floor 1–5, pet and its name, kimono color. Rules: [docs/character.md](docs/character.md).
- The game remembers every answer of the character setup screen on this device, in the browser. On a later launch the setup screen opens with the saved answers filled in.
- The picture of the chosen character on the setup screen follows the answers: it wears the chosen kimono color and belt and shows the age — a beard and grey hair for a man, no braids and grey hair for a woman, a smaller body for a younger child. Rules: [docs/character.md](docs/character.md).

## Platform

- The game works in Safari on iPad, and its sounds play there on the first tap.

## Flow

- The game opens on the intro screen with the language buttons, the logo and the fighter. A tap on the fighter greets the player and opens the character setup screen. "Готово" opens the training screen.
- The intro screen is always the first screen of the game. A new screen never goes in front of it and never replaces it.
- The training screen shows the player's room over the whole window, with no white stripes at the edges: wallpaper, a wooden floor, a bedside table in the bottom-left corner and a bed next to it. The wallpaper is light blue for a boy and pink for a girl; the bed suits a boy, a girl or an adult. Rules: [docs/character.md](docs/character.md).
- The player's character stands in the room of the training screen. It wears a white T-shirt and blue trousers there, not the kimono and the belt. Rules: [docs/character.md](docs/character.md).
- The training screen has three buttons: up makes the character jump, left and right make it walk. Rules: [docs/character.md](docs/character.md).

## Style

- The game fills the whole browser window, on a white background with black text. The room of the training screen covers the whole window instead.
- Pictures are flat vector drawings in the style of the title fighter. New characters and animals use the same style.
- The title fighter wears an orange kimono.

## Language

- The player chooses the game language on the intro screen: Georgian, Russian, Ukrainian or English. Georgian is the default.
- The game remembers the chosen language on this device and uses it on every screen.
- Every text of every screen and the trainer's speech exist in all four languages; a new text comes in all four. Texts and rules: [docs/language.md](docs/language.md).
- The trainer speaks the chosen language.
