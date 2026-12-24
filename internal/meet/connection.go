package meet

import (
	"context"

	"github.com/coder/websocket"
)

// IFrameConn is one player's channel of game frames: the board's web socket or an edge connection.
type IFrameConn interface {
	Read(ctx context.Context) (websocket.MessageType, []byte, error)
	Write(ctx context.Context, kind websocket.MessageType, data []byte) error
	Close(code websocket.StatusCode, reason string) error
	CloseNow() error
	SetReadLimit(limit int64)
}

// IConnServer runs game connections that arrive outside HTTP, as on the edge.
type IConnServer interface {
	// Admit takes one of the server's connections before the transport opens; ok is false when it is refused.
	Admit() (release func(), ok bool)
	ServeConn(ctx context.Context, conn IFrameConn)
}

func (h *gameplayHandler) Admit() (func(), bool) {
	return func() {}, false
}

func (h *gameplayHandler) ServeConn(ctx context.Context, conn IFrameConn) {}
