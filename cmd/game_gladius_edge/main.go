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
	"time"

	"github.com/coder/websocket"
	"github.com/rs/zerolog"

	"github.com/sadensmol/game_gladius/internal/app"
	"github.com/sadensmol/game_gladius/internal/config"
	"github.com/sadensmol/game_gladius/internal/edge"
)

// a frame over this size is cut here, so a huge frame costs no memory; the connection still refuses it as too big
const maxFrameCopy = 32 * 1024

// a closed connection keeps its admission until its socket reports the close, so a socket that still holds queued
// output never frees a place for a new one; a client that never answers the close frees it after this time
const closeGrace = 10 * time.Second

var errSocketGone = errors.New("the edge socket is gone")

type link struct {
	conn    *edge.Conn
	release func()
	served  bool
	dropped bool
}

type bridge struct {
	mu    sync.Mutex
	links map[int]*link
	next  int
}

func main() {
	ctx := zerolog.New(os.Stderr).With().Timestamp().Logger().WithContext(context.Background())
	game := app.Game(config.Rooms{Size: 8, Count: 12})
	b := &bridge{links: map[int]*link{}}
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
		id := b.add(conn, release)
		go func() {
			game.ServeConn(ctx, conn)
			b.served(id)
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
		b.drop(args[0].Int())
		return nil
	}))
	js.Global().Set("gladius", exports)
	select {}
}

func (b *bridge) add(conn *edge.Conn, release func()) int {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.next++
	b.links[b.next] = &link{conn: conn, release: release}
	return b.next
}

// find gives the connection that still takes frames; an ended one gets none.
func (b *bridge) find(id int) *edge.Conn {
	b.mu.Lock()
	defer b.mu.Unlock()
	if l := b.links[id]; l != nil && !l.served && !l.dropped { return l.conn }
	return nil
}

// served frees the admission once the socket is gone too, or after closeGrace.
func (b *bridge) served(id int) {
	b.mu.Lock()
	l := b.links[id]
	if l != nil { l.served = true }
	dropped := l != nil && l.dropped
	b.mu.Unlock()
	if dropped { b.forget(id); return }
	time.AfterFunc(closeGrace, func() { b.forget(id) })
}

// drop ends the connection of a closed socket and frees its admission once the game has let it go.
func (b *bridge) drop(id int) {
	b.mu.Lock()
	l := b.links[id]
	if l != nil { l.dropped = true }
	served := l != nil && l.served
	b.mu.Unlock()
	if l == nil { return }
	l.conn.Drop()
	if served { b.forget(id) }
}

func (b *bridge) forget(id int) {
	b.mu.Lock()
	l := b.links[id]
	delete(b.links, id)
	b.mu.Unlock()
	if l != nil { l.release() }
}
