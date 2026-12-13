package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"strconv"
	"sync"
	"time"

	"github.com/coder/websocket"
	"github.com/sadensmol/game_gladius/internal/meet"
)

type clock struct {
	mu sync.Mutex
	now time.Time
}

func main() {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		log.Fatalf("cannot listen: %s", err)
	}
	var mu sync.Mutex
	var handler http.Handler
	var current *clock
	mux := http.NewServeMux()
	mux.HandleFunc("/reset", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		current = &clock{now: time.Unix(1_800_000_000, 0)}
		local := current
		handler = meet.HandlerWithClock(func() time.Time {
			local.mu.Lock()
			defer local.mu.Unlock()
			return local.now
		})
		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc("/advance", func(w http.ResponseWriter, r *http.Request) {
		ms, parseErr := strconv.ParseInt(r.URL.Query().Get("ms"), 10, 64)
		if parseErr != nil || ms < 0 || ms > 60_000 {
			http.Error(w, "invalid advance", http.StatusBadRequest)
			return
		}
		mu.Lock()
		local := current
		mu.Unlock()
		if local == nil {
			http.Error(w, "reset first", http.StatusConflict)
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
	mux.HandleFunc("/probe", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		headers := http.Header{}
		if r.URL.Query().Get("foreign") == "true" {
			headers.Set("Origin", "https://foreign.invalid")
		}
		conn, response, dialErr := websocket.Dial(ctx, fmt.Sprintf("ws://%s/meet", listener.Addr()), &websocket.DialOptions{HTTPHeader: headers})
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
	server := &http.Server{Handler: mux, ReadHeaderTimeout: 2 * time.Second}
	go func() {
		if _, readErr := io.Copy(io.Discard, os.Stdin); readErr != nil {
			log.Printf("cannot read fixture input: %s", readErr)
		}
		if closeErr := server.Close(); closeErr != nil {
			log.Printf("cannot close fixture: %s", closeErr)
		}
	}()
	if _, err := fmt.Printf("http://%s\n", listener.Addr()); err != nil {
		log.Fatalf("cannot report address: %s", err)
	}
	if err := server.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("cannot serve fixture: %s", err)
	}
}
