// Package edge carries the game frames of one edge connection between the edge runtime and the game server.
package edge

import (
	"context"
	"errors"
	"fmt"
	"sync"

	"github.com/coder/websocket"

	"github.com/sadensmol/game_gladius/internal/meet"
)

var _ meet.IFrameConn = (*Conn)(nil)

// the browser sends at most 20 frames a second, so a full queue means a stalled or hostile connection
const queueSize = 64

// defaultReadLimit is the default of coder/websocket, so both transports refuse the same frames before SetReadLimit.
const defaultReadLimit = 32768

// The edge runtime never blocks a send, so a client that stops reading would make output pile up in memory.
// A browser acknowledges its state about once a second while an idle game sends about 12 KB a second, so 512 KiB
// without any frame from the client means it is gone; 100 connections stay far below the 128 MB of the runtime.
const maxUnanswered = 512 * 1024

var (
	errClosed    = errors.New("edge connection closed")
	errTooBig    = errors.New("edge frame over the read limit")
	errNotBinary = errors.New("edge connection sends binary frames only")
	errTooSlow   = errors.New("edge client answers no frames")
)

type frame struct {
	binary bool
	data   []byte
}

// Conn is one player's connection on the edge: the runtime delivers its frames, and the game answers through send and closeConn.
type Conn struct {
	send      func(data []byte) error
	closeConn func(code websocket.StatusCode, reason string)
	inbound   chan frame
	gone      chan struct{}
	goneOnce  sync.Once
	mu        sync.Mutex
	limit     int64
	unanswered int
	closed    bool
	dropped   bool
}

func NewConn(send func(data []byte) error, closeConn func(code websocket.StatusCode, reason string)) *Conn {
	return &Conn{send: send, closeConn: closeConn, inbound: make(chan frame, queueSize), gone: make(chan struct{}), limit: defaultReadLimit}
}

// Deliver hands one frame from the player to the game. It never blocks the edge runtime.
func (c *Conn) Deliver(binary bool, data []byte) {
	c.mu.Lock()
	c.unanswered = 0
	c.mu.Unlock()
	select {
	case <-c.gone:
	case c.inbound <- frame{binary: binary, data: data}:
	default:
		c.end(websocket.StatusPolicyViolation, "too many frames")
	}
}

// Drop tells the game that the player's connection is gone.
func (c *Conn) Drop() {
	c.mu.Lock()
	c.dropped = true
	c.mu.Unlock()
	c.goneOnce.Do(func() { close(c.gone) })
}

func (c *Conn) Read(ctx context.Context) (websocket.MessageType, []byte, error) {
	select {
	case <-ctx.Done():
		return 0, nil, fmt.Errorf("cannot read an edge frame: %w", ctx.Err())
	case <-c.gone:
		return 0, nil, errClosed
	case received := <-c.inbound:
		c.mu.Lock()
		limit := c.limit
		c.mu.Unlock()
		if int64(len(received.data)) > limit {
			c.end(websocket.StatusMessageTooBig, fmt.Sprintf("read limited at %d bytes", limit))
			return 0, nil, errTooBig
		}
		if received.binary {
			return websocket.MessageBinary, received.data, nil
		}
		return websocket.MessageText, received.data, nil
	}
}

func (c *Conn) Write(ctx context.Context, kind websocket.MessageType, data []byte) error {
	if kind != websocket.MessageBinary {
		return errNotBinary
	}
	if err := ctx.Err(); err != nil {
		return fmt.Errorf("cannot write an edge frame: %w", err)
	}
	c.mu.Lock()
	ended := c.closed || c.dropped
	tooSlow := c.unanswered+len(data) > maxUnanswered
	if !ended && !tooSlow {
		c.unanswered += len(data)
	}
	c.mu.Unlock()
	if ended {
		return errClosed
	}
	if tooSlow {
		c.end(websocket.StatusPolicyViolation, "client too slow")
		return errTooSlow
	}
	if err := c.send(data); err != nil {
		return fmt.Errorf("cannot send an edge frame: %w", err)
	}
	return nil
}

func (c *Conn) Close(code websocket.StatusCode, reason string) error {
	c.end(code, reason)
	return nil
}

func (c *Conn) CloseNow() error {
	c.end(websocket.StatusGoingAway, "")
	return nil
}

func (c *Conn) SetReadLimit(limit int64) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.limit = limit
}

// end closes the player's socket once; a dropped socket is already gone and gets no close.
func (c *Conn) end(code websocket.StatusCode, reason string) {
	c.mu.Lock()
	notify := !c.closed && !c.dropped
	c.closed = true
	c.mu.Unlock()
	if notify {
		c.closeConn(code, reason)
	}
	c.goneOnce.Do(func() { close(c.gone) })
}
