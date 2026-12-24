//go:build js && wasm

// Command game_gladius_edge is the game server for the Cloudflare edge, built as WebAssembly.
// It sets globalThis.gladius: connect(send, close) admits a connection and returns its id, or 0 when refused;
// frame(id, bytes, binary) delivers one frame of it; drop(id) ends it. send and close return false when the socket is gone.
package main

import (
	"context"
	"errors"
	"os"
	"sync"
	"syscall/js"

	"github.com/coder/websocket"
	"github.com/rs/zerolog"

	"github.com/sadensmol/game_gladius/internal/app"
	"github.com/sadensmol/game_gladius/internal/config"
	"github.com/sadensmol/game_gladius/internal/edge"
)

// a frame over this size is cut here, so a huge frame costs no memory; the connection still refuses it as too big
const maxFrameCopy = 32 * 1024

var errSocketGone = errors.New("the edge socket is gone")

type bridge struct {
	mu    sync.Mutex
	conns map[int]*edge.Conn
	next  int
}

func main() {
	ctx := zerolog.New(os.Stderr).With().Timestamp().Logger().WithContext(context.Background())
	game := app.Game(config.Rooms{Size: 8, Count: 12})
	b := &bridge{conns: map[int]*edge.Conn{}}
	exports := js.Global().Get("Object").New()
	exports.Set("connect", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if len(args) != 2 { return 0 }
		release, ok := game.Admit()
		if !ok { return 0 }
		send, closeSocket := args[0], args[1]
		conn := edge.NewConn(func(data []byte) error {
			bytes := js.Global().Get("Uint8Array").New(len(data))
			js.CopyBytesToJS(bytes, data)
			if !send.Invoke(bytes).Truthy() { return errSocketGone }
			return nil
		}, func(code websocket.StatusCode, reason string) { closeSocket.Invoke(int(code), reason) })
		id := b.add(conn)
		go func() {
			defer release()
			defer b.remove(id)
			game.ServeConn(ctx, conn)
		}()
		return id
	}))
	exports.Set("frame", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if len(args) != 3 { return nil }
		conn := b.find(args[0].Int())
		if conn == nil { return nil }
		data := args[1]
		size := data.Get("length").Int()
		if size > maxFrameCopy { data, size = data.Call("subarray", 0, maxFrameCopy+1), maxFrameCopy+1 }
		bytes := make([]byte, size)
		js.CopyBytesToGo(bytes, data)
		conn.Deliver(args[2].Truthy(), bytes)
		return nil
	}))
	exports.Set("drop", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if len(args) != 1 { return nil }
		if conn := b.find(args[0].Int()); conn != nil { conn.Drop() }
		return nil
	}))
	js.Global().Set("gladius", exports)
	select {}
}

func (b *bridge) add(conn *edge.Conn) int {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.next++
	b.conns[b.next] = conn
	return b.next
}

func (b *bridge) remove(id int) {
	b.mu.Lock()
	defer b.mu.Unlock()
	delete(b.conns, id)
}

func (b *bridge) find(id int) *edge.Conn {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.conns[id]
}
