package app

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"time"

	"github.com/rs/zerolog/log"

	"github.com/sadensmol/game_gladius/internal/config"
	"github.com/sadensmol/game_gladius/internal/meet"
)

const shutdownTimeout = 10 * time.Second

// Handler serves the game files, the connections of the players, the version and the health endpoints. The deploy check reads /version.
func Handler(version string, static fs.FS) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /version", func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprintf(w, "game_gladius %s\n", version)
	})
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprintln(w, "ok")
	})
	mux.Handle("GET /meet", meet.Handler())
	mux.Handle("GET /", http.FileServerFS(static))
	return &handler{Handler: mux}
}

type handler struct {
	http.Handler
}

func (h *handler) WithClock(now func() time.Time) (http.Handler, error) {
	return h, nil
}

// Serve runs the HTTP server until ctx ends, then shuts it down.
func Serve(ctx context.Context, cfg config.Serve, version string, static fs.FS) error {
	listener, err := net.Listen("tcp", cfg.HTTPAddr)
	if err != nil {
		return fmt.Errorf("cannot listen on %s: %w", cfg.HTTPAddr, err)
	}
	server := &http.Server{
		Handler:           Handler(version, static),
		ReadHeaderTimeout: 5 * time.Second,
		// a shutdown leaves the connections of the players open: they end with ctx
		BaseContext: func(net.Listener) context.Context { return ctx },
	}
	done := make(chan error, 1)
	go func() {
		done <- server.Serve(listener)
	}()
	log.Ctx(ctx).Info().Msgf("game_gladius %s listens on %s", version, listener.Addr())

	select {
	case err := <-done:
		return fmt.Errorf("the HTTP server stopped: %w", err)
	case <-ctx.Done():
	}
	shutdownCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), shutdownTimeout)
	defer cancel()
	if err := server.Shutdown(shutdownCtx); err != nil {
		return fmt.Errorf("cannot stop the HTTP server: %w", err)
	}
	if err := <-done; err != nil && !errors.Is(err, http.ErrServerClosed) {
		return fmt.Errorf("the HTTP server stopped: %w", err)
	}
	log.Ctx(ctx).Info().Msgf("game_gladius %s stopped", version)
	return nil
}
