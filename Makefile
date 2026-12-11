TAG ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo dev)

# The deploy script reaches the board as GLADIUS_BOARD_HOST (<user>@<board-host>).
# Unset, it comes from a file outside the repo.
GLADIUS_BOARD_HOST ?= $(shell cat "$(HOME)/.config/game_gladius/board-host" 2>/dev/null)
export GLADIUS_BOARD_HOST

# The autopilot Test button runs test-start and test-stop in a checkout of the PR head.
TEST_ADDR ?= 127.0.0.1:8120
TEST_PID := .test.pid

.PHONY: web-deps web web-test build test lint image run-local run-web test-start test-stop deploy-ci secret-scan proto proto-lint

proto:
	web/node_modules/.bin/buf generate

proto-lint:
	web/node_modules/.bin/buf lint

web-deps:
	cd web && npm ci

web: web-deps
	cd web && npm run build

web-test: web-deps
	cd web && npm run typecheck && npm test

build: web
	go build -ldflags "-X main.version=$(TAG)" -o bin/game_gladius ./cmd/game_gladius

test: web-test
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

deploy-ci:
	deploy/deploy-ci.sh

secret-scan:
	docker run --rm -v "$(CURDIR)":/repo ghcr.io/gitleaks/gitleaks:v8.30.1 git -v /repo
