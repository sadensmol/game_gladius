// Package edge carries the game frames of one edge connection between the edge runtime and the game server.
package edge

import (
	"context"

	"github.com/coder/websocket"

	"github.com/sadensmol/game_gladius/internal/meet"
)

var _ meet.IFrameConn = (*Conn)(nil)

// Conn is one player's connection on the edge: the runtime delivers its frames, and the game answers through send and closeConn.
type Conn struct{}

func NewConn(send func(data []byte) error, closeConn func(code websocket.StatusCode, reason string)) *Conn {
	return &Conn{}
}

// Deliver hands one frame from the player to the game.
func (c *Conn) Deliver(binary bool, data []byte) {}

// Drop tells the game that the player's connection is gone.
func (c *Conn) Drop() {}

func (c *Conn) Read(ctx context.Context) (websocket.MessageType, []byte, error) {
	return 0, nil, nil
}

func (c *Conn) Write(ctx context.Context, kind websocket.MessageType, data []byte) error {
	return nil
}

func (c *Conn) Close(code websocket.StatusCode, reason string) error {
	return nil
}

func (c *Conn) CloseNow() error {
	return nil
}

func (c *Conn) SetReadLimit(limit int64) {}
