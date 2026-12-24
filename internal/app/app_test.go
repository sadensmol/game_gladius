package app_test

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"testing/fstest"
	"time"

	"github.com/coder/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/sadensmol/game_gladius/internal/app"
	"github.com/sadensmol/game_gladius/internal/config"
)

const indexHTML = "<html>game</html>"

var rooms = config.Rooms{Size: 8, Count: 12}

func TestHandler(t *testing.T) {
	static := fstest.MapFS{"index.html": {Data: []byte(indexHTML)}}
	server := httptest.NewServer(app.Handler("sha-abc1234", static, rooms))
	defer server.Close()

	cases := map[string]struct {
		path     string
		wantCode int
		wantBody string
	}{
		"version names the build": {path: "/version", wantCode: http.StatusOK, wantBody: "game_gladius sha-abc1234\n"},
		"health answers ok":       {path: "/healthz", wantCode: http.StatusOK, wantBody: "ok\n"},
		"root serves the game":    {path: "/", wantCode: http.StatusOK, wantBody: indexHTML},
		"unknown path":            {path: "/nope", wantCode: http.StatusNotFound},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			resp, err := http.Get(server.URL + tc.path)
			require.NoError(t, err)
			defer resp.Body.Close()
			body, err := io.ReadAll(resp.Body)
			require.NoError(t, err)

			assert.Equal(t, tc.wantCode, resp.StatusCode)
			if tc.wantBody != "" {
				assert.Equal(t, tc.wantBody, string(body))
			}
		})
	}
}

func TestServeStopsWhenTheContextEnds(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() {
		done <- app.Serve(ctx, config.Serve{HTTPAddr: "127.0.0.1:0", Rooms: rooms}, "dev", fstest.MapFS{})
	}()
	cancel()

	select {
	case err := <-done:
		assert.NoError(t, err)
	case <-time.After(5 * time.Second):
		t.Fatal("Serve did not stop after the context ended")
	}
}

func TestServeEndsTheConnectionsOfThePlayers(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	free, err := net.Listen("tcp", "127.0.0.1:0")
	require.NoError(t, err)
	addr := free.Addr().String()
	require.NoError(t, free.Close())
	done := make(chan error, 1)
	go func() {
		done <- app.Serve(ctx, config.Serve{HTTPAddr: addr, Rooms: rooms}, "dev", fstest.MapFS{})
	}()
	var player *websocket.Conn
	require.Eventually(t, func() bool {
		player, _, err = websocket.Dial(ctx, fmt.Sprintf("ws://%s/meet", addr), nil)
		return err == nil
	}, 5*time.Second, 50*time.Millisecond)
	defer player.CloseNow()

	cancel()

	select {
	case err := <-done:
		assert.NoError(t, err)
	case <-time.After(5 * time.Second):
		t.Fatal("Serve did not stop after the context ended")
	}
	readCtx, stopReading := context.WithTimeout(context.Background(), 5*time.Second)
	defer stopReading()
	_, _, err = player.Read(readCtx)
	assert.Error(t, err)
	assert.NoError(t, readCtx.Err())
}

func TestServeFailsOnABusyAddress(t *testing.T) {
	busy := httptest.NewServer(http.NotFoundHandler())
	defer busy.Close()

	err := app.Serve(context.Background(), config.Serve{HTTPAddr: busy.Listener.Addr().String(), Rooms: rooms}, "dev", fstest.MapFS{})

	assert.ErrorContains(t, err, "cannot listen on")
}
