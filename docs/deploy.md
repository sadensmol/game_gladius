# Deploy

The public game runs on the Cloudflare edge. No tunnel and no home board serve it, so it keeps working while the
board or the home internet is down.

- A Cloudflare Worker (`edge/`) answers **https://gladius.sadensmol.com**. It serves the built game (`web/dist`) from
  Cloudflare's asset store, answers `/version` and `/healthz`, and passes each game connection `/meet` to one
  Durable Object.
- The Durable Object `GameServer` runs the same Go game server as the board, compiled to WebAssembly
  (`cmd/game_gladius_edge`). It holds every game room in memory, with the room rules of [together.md](together.md).
  It starts with the first game connection, because Workers allow no timers and no random values while a script loads.
- The Worker refuses a game connection from a page of another site (HTTP 403) and a plain request (HTTP 426), like the
  board server. A full game answers HTTP 503.
- Every build of `main` deploys the edge by itself: the CI job `edge` runs `make edge-build` and `wrangler deploy` with
  the version `sha-<short sha>`. A new version restarts the game server and ends every room, like a board restart.
- If the Go game server stops, for example after a panic, the Durable Object resets and the next game connection
  starts a fresh game server, as the board's container restarts. Every room of the stopped server ends.
- Only `main` deploys to https://gladius.sadensmol.com. A pull request gets a preview: see below.

## Plan and price

The edge runs on **Workers Paid**, $5 a month, which the owner buys. The Go game server needs it: its start takes about
230 ms, while Workers Free allows 10 ms of CPU for each event and Paid 30 s. Paid includes 1 million Durable Object
requests and 400,000 GB-s a month, then $0.15 a million requests and $12.50 a million GB-s; 20 incoming WebSocket
messages count as one request (Cloudflare Workers limits and Durable Objects pricing pages, 2026-12-24).

## One-time owner setup

1. In the Cloudflare dashboard of the account that holds `sadensmol.com`: make sure **Workers Paid** is active.
2. My Profile → API Tokens → Create Token → template **Edit Cloudflare Workers**. Limit it to this account and to the
   zone `sadensmol.com`. Copy the token once; never paste it into a chat, an issue or git.
3. In GitHub, repository `sadensmol/game_gladius` → Settings → Secrets and variables → Actions: add
   `CLOUDFLARE_API_TOKEN` (the token) and `CLOUDFLARE_ACCOUNT_ID` (the account id from the dashboard overview).
4. Only if `gladius.sadensmol.com` already has a route: a tunnel `game_gladius` under Networking → Tunnels with that
   public hostname, or a DNS record `gladius` in the zone `sadensmol.com`. Delete that hostname and the tunnel, or
   the record, because Cloudflare refuses the Worker's domain while one exists. If the board still has
   `~/game_gladius/tunnel.env`, delete it. On 2026-12-24 neither the tunnel nor the record existed, so skip this
   step unless one has been made since.
5. Re-run the latest CI run of `main`. Its `edge` job deploys the Worker and takes `gladius.sadensmol.com`.

Until steps 2–3 are done, the `edge` job ends green with a notice that names the missing secrets.

## Pull request preview

A pull request from a branch of this repository deploys a preview, so the owner can play the change before the merge:

- The CI job `preview` runs after the tests. It builds the edge and runs `wrangler deploy --env preview`, which
  deploys the separate Worker `gladius-preview` (`env.preview` in `edge/wrangler.jsonc`) to its `workers.dev` address
  only. It never takes the route `gladius.sadensmol.com`; only the `edge` job of `main` deploys there.
- The job log and the run summary print the preview address as `Preview URL: https://gladius-preview.<account
  subdomain>.workers.dev`. `/version` there prints `game_gladius sha-<short sha>` of the pull request's last commit.
- Every pull request deploys to the same preview Worker, so the last deployed pull request is the one shown. The
  preview has its own Durable Object and its own game rooms, apart from the public game.
- The Cloudflare secrets reach only the secret check and the deploy step. A pull request from a fork gets no preview.
  Without the secrets the job ends green with a notice, as the `edge` job does.

## Check

- `curl -fsS https://gladius.sadensmol.com/version` prints `game_gladius sha-<short sha>` of the last `main` build.
- `curl -fsS https://gladius.sadensmol.com/healthz` prints `ok`.
- Stop the board game (`cd ~/game_gladius && docker compose stop game_gladius`) and play on two devices: they meet.
- Locally: `make edge-dev` starts the Worker on http://127.0.0.1:8787 in Cloudflare's local runtime, with no login.
  `/version` prints `game_gladius dev`.
- `make edge-test` builds the edge and runs it in Cloudflare's local runtime (`edge/src/worker.test.ts`): two games
  open, a text frame closes with 1008, a frame over 512 bytes with 1009, a foreign page gets 403 and a plain request
  426. `make test` runs it too.

## The board

The board keeps a private copy of the game on port 18120 for local checks; nothing public depends on it. CI builds
the image `ghcr.io/sadensmol/game_gladius:latest`, and the updater on the board pulls it within 5 minutes.
`make deploy-ci` removes the old tunnel container of earlier deploys.
