# Deploy

Every build of `main` goes live by itself. CI builds the image `ghcr.io/sadensmol/game_gladius:latest`. The updater on
the board pulls it within 5 minutes and restarts the game. A Cloudflare Tunnel publishes the board's game at
**https://gladius.sadensmol.com**. The tunnel connects out from the board to Cloudflare, so no port opens at home, and
it passes the game's WebSocket `/meet`. The tunnel keeps running when the updater replaces the game container.

## One-time owner setup

The Cloudflare account that holds `sadensmol.com` does this once. Nothing of it costs money.

1. In the Cloudflare dashboard: Networking → Tunnels → **Create a tunnel** → Cloudflared → name `game_gladius`.
2. From the install command that the dashboard shows, copy only the token: the value after `--token`.
3. On the board write it into `~/game_gladius/tunnel.env` as `TUNNEL_TOKEN=<token>`, with mode 600
   (example: `deploy/tunnel.env.example`). Never paste the token into a chat, an issue or git.
4. In the tunnel: Routes → Add route → **Published application**: subdomain `gladius`, domain `sadensmol.com`,
   service `http://game_gladius:8080`.
5. Run `make deploy-ci` once. It starts the `tunnel` service only when `tunnel.env` holds a token. Without one,
   it says so, and the game stays on the board port 18120 only.

## Check

- `curl -fsS https://gladius.sadensmol.com/version` prints `game_gladius sha-<short sha>` of the last `main` build.
- `docker ps --filter name=game_gladius-tunnel` on the board shows the tunnel running.
- `docker logs --tail 50 game_gladius-tunnel` shows its connections to Cloudflare. It never prints the token.

## Stop the public address

- On the board: `cd ~/game_gladius && docker compose --profile public stop tunnel`. The board port 18120 keeps working.
- To end it for good, delete the tunnel in the dashboard and empty `tunnel.env`.

## Paid options

None is needed today. If the board or the home internet must stop being the single server, Cloudflare Containers
can run the game image instead. That needs the Workers Paid plan ($5 a month) plus usage: about $7 a month in total
for a 256 MiB "lite" instance that always runs, about $12–14 for a 1 GiB "basic" one, and less when it sleeps
(Cloudflare price list, 2026-12-24). It also needs an amd64 image, a Worker that sends each game room to one
container, and a Cloudflare API token as a GitHub secret. The owner buys the plan; a new issue builds the rest.
