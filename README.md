# Gladius

Gladius is a browser game for learning Brazilian jiu-jitsu: training and teaching. It is
a single page with sprites, text, sound and music.

- `web/`: the game, TypeScript on [Phaser](https://phaser.io), built with Vite. Images live
  in `web/src/assets/images/` and sounds in `web/src/assets/sounds/`; screens load them by
  their shared key from `web/src/assets.ts`. The build puts every SVG drawing into the game
  code, so a lost connection never leaves a later screen without its pictures.
- `cmd/`, `internal/`: a Go server. It serves the built game and answers `/version`
  and `/healthz`. The game files are embedded in the binary.
- `edge/`: the public game on the Cloudflare edge. A Worker serves the built game and passes `/meet` to a Durable
  Object that runs the same Go game server as WebAssembly (`cmd/game_gladius_edge`): [docs/deploy.md](docs/deploy.md).
- `/meet` on the same port is a WebSocket. It runs the server-authoritative multiplayer gameplay runtime and connects players in shared places:
  [docs/together.md](docs/together.md). The server stores nothing persistently. A proxy in front of the
  server must pass WebSockets and keep the `Host`; without `/meet`, connected gameplay pauses writes and retries instead of falling back to client-owned state.
- The socket uses versioned binary Protobuf and keeps game-clock membership alive even in invisible/private scenes.
  Contract, guards and dependent-task handoffs: [docs/multiplayer-protocol.md](docs/multiplayer-protocol.md).

This is the project skeleton. It runs, opens on the intro screen with the logo and the fighter,
then the character setup screen, and deploys. The game itself comes as issues in the Linear
project `game_gladius`.

## Run and test

Character settings preserve the running room, clock and activity. Game settings save independent music and sound-effects choices.
See [settings](docs/settings.md) and [audio sources and reproduction](docs/audio.md).
Regenerate the original location audio with `node web/scripts/generate-location-audio.mjs`.
Verify every delivered audio file without rewriting it with `node web/scripts/generate-location-audio.mjs --check`.

Needs Go and Node.js.

- `make test` runs the frontend type check and tests, then the Go tests. `make lint` runs
   `go vet`.
- After `npm ci --prefix web`, `make proto` regenerates Go/TypeScript Protobuf types, and `make proto-check` checks schema/output consistency.
  `make acceptance` runs the shared-time cross-language acceptance tests (`web/src/meet/shared-time.test.ts`).
- `make run-local` builds the game and starts the server on `:8080`. Open
  `http://localhost:8080`. `curl localhost:8080/version` prints `game_gladius <version>`.
- `make run-web` starts the Vite dev server with hot reload. It sends `/version` and `/meet` to the
  Go server on `:8080`.
- `make test-start` builds and starts the server on `127.0.0.1:8120` in the background;
  `make test-stop` stops it. The autopilot **Test** button runs them and opens the game
  through a cloudflared tunnel.
- `make build` builds `bin/game_gladius`. `make image` builds the `linux/arm64` image.
- `make edge-build` builds the game, the WebAssembly game server and the edge Worker's packages. `make edge-dev` then
  runs the edge in Cloudflare's local runtime on http://127.0.0.1:8787, with no login. `make edge-test` checks and tests
  the Worker; `make test` runs it too.

Settings come from the environment:

| Key | Default | Meaning |
|---|---|---|
| `GLADIUS_HTTP_ADDR` | `:8080` | Address of the game, version and health endpoints |
| `GLADIUS_ROOM_SIZE` | `8` | Games in one game room, 1–100: [docs/together.md](docs/together.md), *Game rooms* |
| `GLADIUS_ROOMS` | `12` | Game rooms in one server, 1–100 |

## Deploy

1. CI (`.github/workflows/ci.yml`) tests every push. On `main` its `edge` job deploys the game to the Cloudflare edge,
   public at https://gladius.sadensmol.com, with no tunnel and no board. A merge is live when
   `curl https://gladius.sadensmol.com/version` prints `game_gladius sha-<short sha>`. Owner setup, plan and check:
   [docs/deploy.md](docs/deploy.md).
2. CI also builds the image `ghcr.io/sadensmol/game_gladius:latest` and `:sha-<short sha>` for the board's private copy.
   The board runs `deploy/compose.yaml` from `~/game_gladius`. Its `updater` container pulls `:latest` every 5 minutes
   and restarts `game_gladius` when the image changes. Write a tag into `~/game_gladius/image.tag` to pin the board to it.
3. `make deploy-ci` copies the deploy files to the board and starts the stack. It reads
   the board as `<user>@<host>` from `~/.config/game_gladius/board-host`. The board must
   be logged in to `ghcr.io` with a token that has `read:packages`.
4. The board publishes its copy on port `18120`: `curl http://<board>:18120/version` prints `game_gladius sha-<short sha>`.

## Secrets

The scanner excludes one confirmed historical SVG texture-key fingerprint through `.gitleaksignore`.
Default rules and the full-history scan stay active.

Secrets never go into git. The edge deploy reads `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from the GitHub
repository secrets ([docs/deploy.md](docs/deploy.md)). The board's secrets stay on the board only:

- `~/game_gladius/.env` (mode 600), read by compose. See `deploy/.env.example` for the keys.
- `~/game_gladius/secrets/` (mode 700, files mode 600), mounted read-only at `/secrets`.

Check key names only, never values: `cut -d= -f1 ~/game_gladius/.env`.
