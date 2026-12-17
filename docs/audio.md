# Game audio

## Controls and playback

Music and Sound effects use independent saved switches in [settings.md](settings.md).
Both default to on. Sound effects include location ambience, trainer speech and knocking.
Turning effects off stops current effects. Turning them on restores only the current room, not an old phrase.
The intro greeting follows the saved effects choice, while its screen timing stays independent of audio.

One audio controller owns gameplay music, ambience and one-shot sounds.
The original music loop starts on first gameplay entry. It continues across rooms and settings without another overlapping copy.
Changing rooms disposes the previous ambience. Settings stop ambience and pause gameplay, but keep music for switch preview.
This pause applies to local activity and presentation; the shared world clock continues independently.
Settings pause current owned speech and resume it on return. Turning sound effects off disposes it without replaying old cues.
Room settings and a speech owner keep separate pause reasons. Room wake resumes ordinary trainer speech but cannot release a lesson's suspension.
The owning lesson releases its own speech pause when eligible; playback resumes only while the room is active and sound effects remain enabled.
Music plays at 30% and ambience at 45% of their generated levels. Trainer recordings keep their existing full level.

The existing Safari playback role and gesture wake remain in use.
Locked playback waits for permission. Missing decoded audio does not stop navigation or activity timers.
Failed one-shots do not queue for a later location. The controller retries current loops on unlock or a later room entry.
The shared wake retry observes native down and release gestures and re-arms Phaser after refusal. Only current enabled loops retry.
The game owns one cancellable recovery per audio context, shared with the title and gameplay.
Destruction removes document and native gesture listeners and cancels pending completion callbacks before they can re-arm retired audio.
Controller teardown destroys its owned voices through Phaser's idempotent sound API. This also works after manager destruction.
Real iPad Safari audibility, speech balance and subjective sound quality need device listening checks.

## Source, attribution and reuse terms

All fifty-three assets below use original mathematical synthesis for Gladius (2026).
The original fifty-one belong to TECH-138; the Isani shopping centre ambience belongs to TECH-161 and the Varketili shop ambience belongs to TECH-159.
Source: `web/scripts/generate-location-audio.mjs` in this repository.
Attribution: Gladius project, original deterministic synthesis; reuse follows this repository's [MIT license](../LICENSE).
No external samples, music library, model, recording or recognizable borrowed melody supplied these assets.
These terms cover only the new assets listed below, not the existing trainer recordings.

The generator uses Node built-ins only. It writes mono, 16-bit PCM WAV at 22,050 Hz.
Each ambience lasts eight seconds; the music lasts sixteen seconds.
The ambience seed is `138 + index`, where the catalog order below gives indices 0–51.
The recipe combines a low sine tone, seeded filtered noise and room-specific pulses.
The pulse pitch, period and duration distinguish each place. A 15 ms taper avoids boundary clicks.
The original music uses a soft pentatonic-style melody and bass envelopes, with zero-amplitude phrase boundaries.
These are stylized synthetic soundscapes, not field recordings.

| File under `web/src/assets/sounds/` | Index | Location and motif |
|---|---|---|
| `location-bedroom.wav` | 0 | Bedroom: quiet tone and ticking |
| `location-hall.wav` | 1 | Hall: indoor air and distant bird-like chirps |
| `location-kitchen.wav` | 2 | Kitchen: fridge tone and light crockery-like taps |
| `location-toilet.wav` | 3 | Toilet: pipe tone and water-like drops |
| `location-corridor.wav` | 4 | Corridor: ventilation and soft footfalls |
| `location-lift.wav` | 5 | Lift: motor hum and rattle |
| `location-ground.wav` | 6 | Ground floor: lobby tone and entrance movement |
| `location-street.wav` | 7 | Street: gentle traffic and air |
| `location-varketili.wav` | 8 | Varketili: ventilation and sparse chimes |
| `location-firstTrain.wav` | 9 | First train: low rail rhythm |
| `location-stationSquare.wav` | 10 | First Station Square platform: echo-like tone and chimes |
| `location-passage.wav` | 11 | Passage: tunnel air and footfalls |
| `location-stationSquare2.wav` | 12 | Second Station Square platform: higher hum and distinct chimes |
| `location-secondTrain.wav` | 13 | Second train: different wheel rhythm and motor pitch |
| `location-technicalUniversity.wav` | 14 | Technical University: platform air and arrival tones |
| `location-universityStreet.wav` | 15 | University street: bird-like chirps and distant traffic |
| `location-clubStreet.wav` | 16 | Club street: quiet city tone and pedestrian-like pulses |
| `location-mcdonalds.wav` | 17 | Restaurant: ventilation and tray-like taps |
| `location-club.wav` | 18 | Club: soft mat/cloth-like noise, without strikes |
| `location-samgori.wav` | 19 | Samgori platform: ventilation and a station chime |
| `location-isani.wav` | 20 | Isani platform: hum and a distinct chime |
| `location-aragveli300.wav` | 21 | 300 Aragveli platform: air and paired tones |
| `location-avlabari.wav` | 22 | Avlabari platform: ventilation and a rounded chime |
| `location-libertySquare.wav` | 23 | Liberty Square platform: air and higher tones |
| `location-rustaveli.wav` | 24 | Rustaveli platform: ventilation and paired chimes |
| `location-marjanishvili.wav` | 25 | Marjanishvili platform: hum and station tones |
| `location-tsereteli.wav` | 26 | Tsereteli platform: air and sparse high chimes |
| `location-varketiliStreet.wav` | 27 | Varketili city street: gentle traffic |
| `location-varketiliSight.wav` | 28 | Varketili playground: light outdoor tones |
| `location-samgoriStreet.wav` | 29 | Samgori city street: road noise |
| `location-samgoriSight.wav` | 30 | Samgori market: light taps and outdoor air |
| `location-isaniStreet.wav` | 31 | Isani city street: gentle traffic |
| `location-isaniSight.wav` | 32 | Isani shopping centre: light taps |
| `location-aragveli300Street.wav` | 33 | 300 Aragveli city street: quiet traffic |
| `location-aragveli300Sight.wav` | 34 | Memorial park: soft outdoor air and tones |
| `location-avlabariStreet.wav` | 35 | Avlabari city street: distant traffic |
| `location-avlabariSight.wav` | 36 | Cathedral surroundings: distant bell-like tones |
| `location-libertySquareStreet.wav` | 37 | Liberty Square street: broad city traffic |
| `location-libertySquareSight.wav` | 38 | Liberty Square sight: city air and light tones |
| `location-rustaveliStreet.wav` | 39 | Rustaveli street: road noise |
| `location-rustaveliSight.wav` | 40 | Opera surroundings: soft bell-like tones |
| `location-marjanishviliStreet.wav` | 41 | Marjanishvili street: city traffic |
| `location-marjanishviliSight.wav` | 42 | Theatre surroundings: city air and light tones |
| `location-tsereteliStreet.wav` | 43 | Tsereteli street: quiet traffic |
| `location-tsereteliSight.wav` | 44 | Garden and toy train: high whistle-like tones |
| `location-stationSquareStreet.wav` | 45 | Station Square street: road noise |
| `location-stationSquareSight.wav` | 46 | Railway station surroundings: distant chimes |
| `location-firstTrainBack.wav` | 47 | First return train: lower rail rhythm |
| `location-secondTrainBack.wav` | 48 | Second return train: distinct motor and wheel rhythm |
| `location-school98.wav` | 49 | School No. 98: quiet indoor tone and soft classroom-like taps |
| `location-isaniShopping.wav` | 50 | Isani shopping centre interior: warm indoor gallery tone and light shop-like taps |
| `location-varketiliShop.wav` | 51 | Varketili shop: quiet ventilation and sparse checkout-like chimes |
| `background-music.wav` | — | Original calm instrumental loop |

## Reproduce and verify

From the repository root, generate with:

```sh
node web/scripts/generate-location-audio.mjs
```

Compare the recipe with every delivered file without writing them:

```sh
node web/scripts/generate-location-audio.mjs --check
```

Each command prints duration, peak level, RMS level and SHA-256 for every asset.
Check nonzero RMS, peaks below clipping, fifty-three distinct hashes and exact byte matches in check mode.
Vite imports all fifty-three files through `web/src/game-audio.ts`; the existing Go build embeds the built assets.

Generate only a single room asset, without rewriting existing audio, with `node web/scripts/generate-location-audio.mjs --room=varketiliShop`.
The same selector can accompany `--check`. Default generation and verification still cover the full catalogue and music.
