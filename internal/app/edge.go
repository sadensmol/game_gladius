package app

import (
	"context"
	"net/http"
	"time"

	"github.com/sadensmol/game_gladius/internal/config"
	"github.com/sadensmol/game_gladius/internal/meet"
)

// Game is the online game without the web pages, for a host that serves the pages itself, as the edge does.
func Game(rooms config.Rooms) meet.IConnServer {
	return &handler{mux: http.NewServeMux(), now: time.Now, rooms: rooms}
}

func (h *handler) Admit() (func(), bool) {
	return func() {}, false
}

func (h *handler) ServeConn(ctx context.Context, conn meet.IFrameConn) {}
