package app

import (
	"context"
	"net/http"
	"time"

	"github.com/coder/websocket"
	"github.com/rs/zerolog/log"

	"github.com/sadensmol/game_gladius/internal/config"
	"github.com/sadensmol/game_gladius/internal/meet"
)

// Game is the online game without the web pages, for a host that serves the pages itself, as the edge does.
func Game(rooms config.Rooms) meet.IConnServer {
	return &handler{mux: http.NewServeMux(), now: time.Now, rooms: rooms}
}

func (h *handler) Admit() (func(), bool) {
	game, ok := h.connServer()
	if !ok { return func() {}, false }
	return game.Admit()
}

func (h *handler) ServeConn(ctx context.Context, conn meet.IFrameConn) {
	game, ok := h.connServer()
	if !ok {
		if err := conn.Close(websocket.StatusInternalError, "gameplay unavailable"); err != nil { log.Ctx(ctx).Debug().Msg("gameplay close acknowledgement unavailable") }
		return
	}
	game.ServeConn(ctx, conn)
}

// connServer composes the rooms on first use, as the first HTTP request does.
func (h *handler) connServer() (meet.IConnServer, bool) {
	h.mu.Lock()
	if h.closed { h.mu.Unlock(); return nil, false }
	h.started = true
	h.mu.Unlock()
	h.once.Do(h.compose)
	h.mu.Lock(); managed, err := h.managed, h.err; h.mu.Unlock()
	if err != nil { return nil, false }
	game, ok := managed.(meet.IConnServer)
	return game, ok
}
