package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"strconv"
	"sync"
	"testing/fstest"
	"time"

	"github.com/sadensmol/game_gladius/internal/app"
)

type clock struct {
	mu sync.Mutex
	now time.Time
}

func closeHandler(handler http.Handler) {
	if closer, ok := handler.(io.Closer); ok {
		if err := closer.Close(); err != nil {
			log.Printf("cannot close production handler: %s", err)
		}
	}
}

func main() {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil { log.Fatalf("cannot listen: %s", err) }
	var mu sync.Mutex
	var handler http.Handler
	var current *clock
	bound := false
	mux := http.NewServeMux()
	mux.HandleFunc("/reset", func(w http.ResponseWriter, r *http.Request) {
		local := &clock{now: time.Unix(1_800_000_000, 0)}
		next := app.Handler("authority-qa", fstest.MapFS{})
		clockBound, configurationError := false, false
		if configurable, ok := next.(interface {
			WithClock(func() time.Time) (http.Handler, error)
		}); ok {
			configured, configureErr := configurable.WithClock(func() time.Time {
				local.mu.Lock()
				defer local.mu.Unlock()
				return local.now
			})
			if configureErr != nil || configured == nil {
				configurationError = true
			} else {
				next, clockBound = configured, true
			}
		}
		mu.Lock()
		previous := handler
		handler, current, bound = next, local, clockBound
		mu.Unlock()
		closeHandler(previous)
		w.Header().Set("Content-Type", "application/json")
		if err := json.NewEncoder(w).Encode(struct {
			ClockBound bool `json:"clockBound"`
			ConfigurationError bool `json:"configurationError"`
		}{ClockBound: clockBound, ConfigurationError: configurationError}); err != nil {
			log.Printf("cannot report clock binding: %s", err)
		}
	})
	mux.HandleFunc("/advance", func(w http.ResponseWriter, r *http.Request) {
		ms, parseErr := strconv.ParseInt(r.URL.Query().Get("ms"), 10, 64)
		if parseErr != nil || ms < 0 || ms > 60_000 {
			http.Error(w, "invalid advance", http.StatusBadRequest)
			return
		}
		mu.Lock()
		local, clockBound := current, bound
		mu.Unlock()
		if local == nil || !clockBound {
			http.Error(w, "production clock is not bound", http.StatusConflict)
			return
		}
		local.mu.Lock()
		local.now = local.now.Add(time.Duration(ms) * time.Millisecond)
		local.mu.Unlock()
		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc("/meet", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		active := handler
		mu.Unlock()
		if active == nil {
			http.Error(w, "reset first", http.StatusConflict)
			return
		}
		active.ServeHTTP(w, r)
	})
	server := &http.Server{Handler: mux, ReadHeaderTimeout: 2 * time.Second}
	go func() {
		if _, err := io.Copy(io.Discard, os.Stdin); err != nil { log.Printf("cannot read fixture input: %s", err) }
		mu.Lock()
		active := handler
		mu.Unlock()
		closeHandler(active)
		if err := server.Close(); err != nil { log.Printf("cannot close fixture: %s", err) }
	}()
	if _, err := fmt.Printf("http://%s\n", listener.Addr()); err != nil { log.Fatalf("cannot report address: %s", err) }
	if err := server.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) { log.Fatalf("cannot serve fixture: %s", err) }
}
