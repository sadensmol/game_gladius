package main

import (
	"context"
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

	"github.com/coder/websocket"
	"github.com/sadensmol/game_gladius/internal/app"
	"github.com/sadensmol/game_gladius/internal/config"
	"github.com/sadensmol/game_gladius/internal/meet"
)

type clock struct {
	mu  sync.Mutex
	now time.Time
}

func (c *clock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *clock) Advance(ms int64) {
	c.mu.Lock()
	c.now = c.now.Add(time.Duration(ms) * time.Millisecond)
	c.mu.Unlock()
}

func closeHandler(handler http.Handler) {
	if closer, ok := handler.(io.Closer); ok {
		if err := closer.Close(); err != nil {
			log.Printf("cannot close handler: %s", err)
		}
	}
}

func newHandler(dialAddr func() string) (http.Handler, func()) {
	var mu sync.Mutex
	var active http.Handler
	var current *clock
	bound := false

	mux := http.NewServeMux()
	mux.HandleFunc("/reset", func(w http.ResponseWriter, r *http.Request) {
		local := &clock{now: time.Unix(1_800_000_000, 0)}
		var next http.Handler
		clockBound, configErr := true, false
		if r.URL.Query().Get("mode") == "app" {
			clockBound = false
			next = app.Handler("authority-qa", fstest.MapFS{}, config.Rooms{Size: 100, Count: 1})
			if configurable, ok := next.(interface {
				WithClock(func() time.Time) (http.Handler, error)
			}); ok {
				configured, err := configurable.WithClock(local.Now)
				if err != nil || configured == nil {
					configErr = true
				} else {
					next, clockBound = configured, true
				}
			}
		} else {
			next = meet.HandlerWithClock(local.Now)
		}
		mu.Lock()
		previous := active
		active, current, bound = next, local, clockBound
		mu.Unlock()
		closeHandler(previous)
		if r.URL.Query().Get("mode") == "app" {
			w.Header().Set("Content-Type", "application/json")
			if err := json.NewEncoder(w).Encode(struct {
				ClockBound         bool `json:"clockBound"`
				ConfigurationError bool `json:"configurationError"`
			}{ClockBound: clockBound, ConfigurationError: configErr}); err != nil {
				log.Printf("cannot encode reset payload: %s", err)
			}
			return
		}
		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc("/advance", func(w http.ResponseWriter, r *http.Request) {
		ms, err := strconv.ParseInt(r.URL.Query().Get("ms"), 10, 64)
		if err != nil || ms < 0 || ms > 60_000 {
			http.Error(w, "invalid advance", http.StatusBadRequest)
			return
		}
		mu.Lock()
		local, clockBound := current, bound
		mu.Unlock()
		if local == nil || !clockBound {
			http.Error(w, "reset first", http.StatusConflict)
			return
		}
		local.Advance(ms)
		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc("/meet", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		handler := active
		mu.Unlock()
		if handler == nil {
			http.Error(w, "reset first", http.StatusConflict)
			return
		}
		handler.ServeHTTP(w, r)
	})
	mux.HandleFunc("/probe", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		headers := http.Header{}
		if r.URL.Query().Get("foreign") == "true" {
			headers.Set("Origin", "https://foreign.invalid")
		}
		conn, response, dialErr := websocket.Dial(ctx, fmt.Sprintf("ws://%s/meet", dialAddr()), &websocket.DialOptions{HTTPHeader: headers})
		status := http.StatusSwitchingProtocols
		if dialErr != nil {
			status = http.StatusBadGateway
			if response != nil {
				status = response.StatusCode
			}
		} else if closeErr := conn.CloseNow(); closeErr != nil {
			log.Printf("cannot close probe: %s", closeErr)
		}
		if _, writeErr := fmt.Fprintf(w, "%d", status); writeErr != nil {
			log.Printf("cannot report probe: %s", writeErr)
		}
	})

	cleanup := func() {
		mu.Lock()
		handler := active
		active = nil
		mu.Unlock()
		closeHandler(handler)
	}
	return mux, cleanup
}

func run(addr string, stdin io.Reader, stdout io.Writer) error {
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		return fmt.Errorf("cannot listen: %w", err)
	}
	mux, cleanup := newHandler(func() string { return listener.Addr().String() })
	server := &http.Server{Handler: mux, ReadHeaderTimeout: 2 * time.Second}
	go func() {
		if _, readErr := io.Copy(io.Discard, stdin); readErr != nil {
			log.Printf("cannot read fixture input: %s", readErr)
		}
		cleanup()
		if closeErr := server.Close(); closeErr != nil {
			log.Printf("cannot close fixture: %s", closeErr)
		}
	}()
	if _, err := fmt.Fprintf(stdout, "http://%s\n", listener.Addr()); err != nil {
		return fmt.Errorf("cannot report address: %w", err)
	}
	if err := server.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return fmt.Errorf("cannot serve fixture: %w", err)
	}
	return nil
}

func main() {
	if err := run("127.0.0.1:0", os.Stdin, os.Stdout); err != nil {
		log.Fatal(err)
	}
}
