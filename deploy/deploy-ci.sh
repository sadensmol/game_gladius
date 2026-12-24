#!/usr/bin/env bash
# Point the board at the images built by CI (:latest) and start them.
# The pull uses the board user's docker login to ghcr.io (README, section Deploy).
# Never reads, prints or copies a secret.
set -euo pipefail

HOST="${GLADIUS_BOARD_HOST:?set GLADIUS_BOARD_HOST to <user>@<board-host>; make reads it from ~/.config/game_gladius/board-host when unset (README, section Deploy)}"
cd "$(dirname "$0")/.."

board() {
  local secs="$1"
  shift
  ssh -o ConnectTimeout=5 -o ServerAliveInterval=5 -o ServerAliveCountMax=2 "$HOST" "timeout ${secs} $*"
}

if ! board 10 "grep -q '\"ghcr.io\"' ~/.docker/config.json"; then
  echo "The board is not logged in to ghcr.io. See README, section Deploy." >&2
  exit 1
fi
# compose needs .env, tunnel.env and the secrets folder: create them empty and private when missing.
board 10 "sh -c 'umask 077 && mkdir -p ~/game_gladius/secrets && { test -f ~/game_gladius/.env || : > ~/game_gladius/.env; } && { test -f ~/game_gladius/tunnel.env || : > ~/game_gladius/tunnel.env; }'"
scp -o ConnectTimeout=5 -o ServerAliveInterval=5 -o ServerAliveCountMax=2 deploy/compose.yaml deploy/settings.env deploy/updater.sh "${HOST}:game_gladius/"
board 20 "sh -c 'echo latest > ~/game_gladius/image.tag'"
# The tunnel to the public address starts only when the owner put its token on the board (docs/deploy.md).
profile=""
if board 10 "grep -q '^TUNNEL_TOKEN=.' ~/game_gladius/tunnel.env"; then
  profile="--profile public"
else
  echo "No tunnel token on the board: the game stays on port 18120 only. See docs/deploy.md." >&2
fi
board 300 "sh -c 'cd ~/game_gladius && export GLADIUS_IMAGE_TAG=\$(cat image.tag 2>/dev/null || echo latest) && docker compose pull game_gladius && docker compose ${profile} up -d'"
board 20 "docker logs --tail 50 game_gladius"
