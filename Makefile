TAG ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo dev)

# The deploy script reaches the board as GLADIUS_BOARD_HOST (<user>@<board-host>).
# Unset, it comes from a file outside the repo.
GLADIUS_BOARD_HOST ?= $(shell cat "$(HOME)/.config/game_gladius/board-host" 2>/dev/null)
export GLADIUS_BOARD_HOST

# The autopilot Test button runs test-start and test-stop in a checkout of the PR head.
TEST_ADDR ?= 127.0.0.1:8120
TEST_PID := .test.pid

.PHONY: web-deps web web-test build test lint image run-local run-web test-start test-stop deploy-ci secret-scan proto proto-lint proto-check acceptance edge-build edge-dev edge-test

proto_base_default := $(if $(filter undefined,$(origin PROTO_BASE)),yes,no)
PROTO_BASE ?= origin/main

proto:
	web/node_modules/.bin/buf generate

proto-lint:
	web/node_modules/.bin/buf lint

proto-check: proto-lint
	@set -eu; \
	if test "$(proto_base_default)" = yes && test "$(PROTO_BASE)" = origin/main && \
		test "$$(git rev-parse --is-shallow-repository)" = true; then \
		git fetch --no-tags --depth=1 origin refs/heads/main:refs/remotes/origin/main; \
	fi; \
	base=$$(git rev-parse --verify --end-of-options "$(PROTO_BASE)^{commit}") || \
		{ printf '%s\n' 'PROTO_BASE must resolve to an existing commit.' >&2; exit 1; }; \
	mkdir -p .scratch; tmp=$$(mktemp -d .scratch/proto-check.XXXXXX); \
	trap 'rm -rf "$$tmp"' EXIT; \
	web/node_modules/.bin/buf generate --output "$$tmp"; \
	diff -u internal/meet/meetv1/meet.pb.go "$$tmp/internal/meet/meetv1/meet.pb.go"; \
	diff -u web/src/meet/gen/gladius/meet/v1/meet_pb.ts "$$tmp/web/src/meet/gen/gladius/meet/v1/meet_pb.ts"; \
	if git cat-file -e "$$base:proto/gladius/meet/v1/meet.proto" 2>/dev/null; then \
		web/node_modules/.bin/buf breaking --against ".git#ref=$$base"; \
	else printf '%s\n' 'No schema in $(PROTO_BASE): initial Protobuf adoption; breaking comparison not applicable.'; fi

acceptance:
	npm --prefix web test -- src/meet/shared-time.test.ts --maxWorkers=4

web-deps:
	cd web && npm ci

web: web-deps
	cd web && npm run build

web-test: web-deps
	$(MAKE) proto-check
	cd web && npm run typecheck && npm test

build: web
	go build -ldflags "-X main.version=$(TAG)" -o bin/game_gladius ./cmd/game_gladius

test: web-test edge-test
	go test ./... -race -count=1

lint:
	go vet ./...

image:
	docker build --platform linux/arm64 --build-arg TAG=$(TAG) -t ghcr.io/sadensmol/game_gladius:local-$(TAG) .

run-local: web
	go run ./cmd/game_gladius serve

run-web:
	cd web && npm run dev

test-start: build
	GLADIUS_HTTP_ADDR=$(TEST_ADDR) setsid bin/game_gladius serve </dev/null >.test.log 2>&1 & echo $$! > $(TEST_PID)
	sleep 2 && kill -0 $$(cat $(TEST_PID))

test-stop:
	if [ -f $(TEST_PID) ]; then kill -TERM $$(cat $(TEST_PID)) 2>/dev/null; rm -f $(TEST_PID); fi

# The edge Worker (edge/) runs the Go game server as WebAssembly in a Durable Object: docs/deploy.md.
edge-build: web
	mkdir -p edge/build
	GOOS=js GOARCH=wasm go build -trimpath -ldflags "-s -w" -o edge/build/game.wasm ./cmd/game_gladius_edge
	cp "$$(go env GOROOT)/lib/wasm/wasm_exec.js" edge/build/wasm_exec.js
	cd edge && npm ci

edge-dev: edge-build
	cd edge && WRANGLER_SEND_METRICS=false npx wrangler dev --ip 127.0.0.1 --port 8787

# edge-test also runs the built edge in Cloudflare's local runtime (edge/src/worker.test.ts), so it builds it first.
edge-test: edge-build
	cd edge && npm run typecheck && npm test

deploy-ci:
	deploy/deploy-ci.sh

secret-scan:
	docker run --rm -v "$(CURDIR)":/repo ghcr.io/gitleaks/gitleaks:v8.30.1 git --redact --gitleaks-ignore-path=/repo/.gitleaksignore -v /repo
