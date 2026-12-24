package edge_test

import (
	"context"
	"crypto/rand"
	"io"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/encoding/protowire"
	"google.golang.org/protobuf/proto"

	"github.com/sadensmol/game_gladius/internal/app"
	"github.com/sadensmol/game_gladius/internal/config"
	"github.com/sadensmol/game_gladius/internal/edge"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
)

const SOON = 5 * time.Second

var rooms = config.Rooms{Size: 8, Count: 12}

type player struct {
	t      *testing.T
	conn   *edge.Conn
	done   chan struct{}
	mu     sync.Mutex
	seen   []*meetv2.ServerFrame
	closed bool
	code   websocket.StatusCode
}

func newGame(t *testing.T) meet.IConnServer {
	t.Helper()
	game := app.Game(rooms)
	t.Cleanup(func() {
		if closer, ok := game.(io.Closer); ok {
			assert.NoError(t, closer.Close())
		}
	})
	return game
}

func join(t *testing.T, game meet.IConnServer) *player {
	t.Helper()
	release, ok := game.Admit()
	require.True(t, ok, "the game admits an edge connection")
	p := &player{t: t, done: make(chan struct{})}
	p.conn = edge.NewConn(p.receive, p.close)
	ctx, cancel := context.WithCancel(context.Background())
	go func() {
		defer close(p.done)
		defer release()
		game.ServeConn(ctx, p.conn)
	}()
	t.Cleanup(func() {
		p.conn.Drop()
		cancel()
		select {
		case <-p.done:
		case <-time.After(SOON):
			assert.Fail(t, "the edge connection did not end")
		}
	})
	return p
}

func (p *player) receive(data []byte) error {
	frame := &meetv2.ServerFrame{}
	if err := proto.Unmarshal(data, frame); err != nil {
		p.t.Errorf("the game sent a frame that is no server frame: %v", err)
		return nil
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.seen = append(p.seen, frame)
	return nil
}

func (p *player) close(code websocket.StatusCode, _ string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if !p.closed {
		p.closed, p.code = true, code
	}
}

func (p *player) send(frame *meetv2.ClientFrame) {
	p.t.Helper()
	bytes, err := proto.Marshal(frame)
	require.NoError(p.t, err)
	p.conn.Deliver(true, bytes)
}

func createFrame(t *testing.T, age uint32) *meetv2.ClientFrame {
	t.Helper()
	nonce := make([]byte, 32)
	_, err := rand.Read(nonce)
	require.NoError(t, err)
	belt := meetv2.Belt_BELT_WHITE
	return &meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_OpenGame{OpenGame: &meetv2.OpenGame{
		Request: &meetv2.OpenGame_Create{Create: &meetv2.CreateGame{
			SoloTimeMs: 480000,
			Profile:    &meetv2.GameplayProfile{Gender: meetv2.Gender_GENDER_GIRL, Age: age, Kimono: "black", Belt: &belt, HomeStop: "varketili", Floor: 1},
			Inventory:  &meetv2.InventorySeed{},
			StartNonce: nonce,
		}},
	}}}
}

func (p *player) openStatus() meetv2.OpenStatus {
	p.t.Helper()
	var status meetv2.OpenStatus
	require.Eventually(p.t, func() bool {
		p.mu.Lock()
		defer p.mu.Unlock()
		for _, frame := range p.seen {
			if result := frame.GetOpenResult(); result != nil {
				status = result.Status
				return true
			}
		}
		return false
	}, SOON, 5*time.Millisecond, "the open of the game must be answered")
	return status
}

func (p *player) owner() *meetv2.OwnerSnapshot {
	p.mu.Lock()
	defer p.mu.Unlock()
	var owner *meetv2.OwnerSnapshot
	for _, frame := range p.seen {
		if snapshot := frame.GetOwnerSnapshot(); snapshot != nil {
			owner = snapshot
		}
	}
	return owner
}

func open(t *testing.T, game meet.IConnServer, age uint32) *player {
	t.Helper()
	p := join(t, game)
	p.send(createFrame(t, age))
	require.Equal(t, meetv2.OpenStatus_OPEN_STATUS_CREATED, p.openStatus())
	require.NotNil(t, p.owner(), "an opened game has its own state")
	return p
}

func (p *player) selectSlot() meetv2.IntentStatus {
	p.t.Helper()
	before := p.owner()
	request := before.AppliedRequest + 1
	p.send(&meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_Intent{Intent: &meetv2.GameplayIntent{
		Generation: before.Generation,
		Request:    request,
		Entry:      before.Entry,
		Body:       &meetv2.GameplayIntent_SelectSlot{SelectSlot: &meetv2.SelectSlot{}},
	}}})
	var status meetv2.IntentStatus
	require.Eventually(p.t, func() bool {
		p.mu.Lock()
		defer p.mu.Unlock()
		for _, frame := range p.seen {
			if result := frame.GetIntentResult(); result != nil && result.Request == request {
				status = result.Status
				return true
			}
		}
		return false
	}, SOON, 5*time.Millisecond, "the intent must be answered")
	return status
}

func (p *player) roster(requestID uint64) []string {
	p.t.Helper()
	p.send(&meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_RosterRequest{RosterRequest: &meetv2.RosterRequest{RequestId: requestID, Generation: p.owner().Generation}}})
	var names []string
	require.Eventually(p.t, func() bool {
		p.mu.Lock()
		defer p.mu.Unlock()
		for _, frame := range p.seen {
			if roster := frame.GetRoster(); roster != nil && roster.RequestId == requestID {
				names = nil
				for _, member := range roster.Players {
					names = append(names, member.Name)
				}
				return true
			}
		}
		return false
	}, SOON, 5*time.Millisecond, "the roster request must be answered")
	return names
}

func (p *player) closeCode() websocket.StatusCode {
	p.t.Helper()
	var code websocket.StatusCode
	require.Eventually(p.t, func() bool {
		p.mu.Lock()
		defer p.mu.Unlock()
		code = p.code
		return p.closed
	}, SOON, 5*time.Millisecond, "the game must close the edge connection")
	return code
}

func (p *player) ended() bool {
	select {
	case <-p.done:
		return true
	case <-time.After(SOON):
		return false
	}
}

func TestAGameOpensThroughAnEdgeConnection(t *testing.T) {
	t.Parallel()
	p := join(t, newGame(t))

	p.send(createFrame(t, 8))

	assert.Equal(t, meetv2.OpenStatus_OPEN_STATUS_CREATED, p.openStatus())
	require.Eventually(t, func() bool { return p.owner() != nil }, SOON, 5*time.Millisecond, "an opened game has its own state")
	assert.Equal(t, uint32(8), p.owner().Profile.Age)
	p.mu.Lock()
	defer p.mu.Unlock()
	var credential []byte
	for _, frame := range p.seen {
		if snapshot := frame.GetOwnerSnapshot(); snapshot != nil && credential == nil {
			credential = snapshot.ResumeCredential
		}
	}
	assert.Len(t, credential, 32, "the first own state carries the resume credential")
}

func TestTwoEdgePlayersShareOneRoom(t *testing.T) {
	t.Parallel()
	game := newGame(t)
	nika := open(t, game, 8)
	dato := open(t, game, 9)

	nika.send(&meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_Profile{Profile: &meetv2.Profile{Name: "Nika", Generation: nika.owner().Generation}}})
	nika.roster(1)
	dato.send(&meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_Profile{Profile: &meetv2.Profile{Name: "Dato", Generation: dato.owner().Generation}}})

	assert.ElementsMatch(t, []string{"Nika", "Dato"}, dato.roster(2))
}

func TestTheEdgeTakesOneHundredConnections(t *testing.T) {
	t.Parallel()
	game := newGame(t)
	releases := make([]func(), 0, 100)
	for range 100 {
		release, ok := game.Admit()
		require.True(t, ok, "the game admits %d connections", len(releases)+1)
		releases = append(releases, release)
	}

	_, ok := game.Admit()
	assert.False(t, ok, "the 101st connection is refused")

	releases[0]()
	release, ok := game.Admit()
	assert.True(t, ok, "a released place admits the next connection")
	if ok {
		release()
	}
	for _, release := range releases[1:] {
		release()
	}
}

func TestADroppedEdgePlayerLeavesTheGame(t *testing.T) {
	t.Parallel()
	p := open(t, newGame(t), 8)

	p.conn.Drop()

	assert.True(t, p.ended(), "a dropped edge connection ends its game connection")
}

func TestAnEdgeConnectionThatSendsTextIsRefused(t *testing.T) {
	t.Parallel()
	p := join(t, newGame(t))
	bytes, err := proto.Marshal(createFrame(t, 8))
	require.NoError(t, err)

	p.conn.Deliver(false, bytes)

	assert.Equal(t, websocket.StatusPolicyViolation, p.closeCode())
	assert.True(t, p.ended(), "a refused edge connection ends")
}

func paddedAck(t *testing.T, owner *meetv2.OwnerSnapshot, size int) []byte {
	t.Helper()
	ack, err := proto.Marshal(&meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_OwnerAck{OwnerAck: &meetv2.OwnerAck{Generation: owner.Generation, Sequence: owner.Sequence}}})
	require.NoError(t, err)
	padded := protowire.AppendTag(ack, 100, protowire.BytesType)
	padded = protowire.AppendBytes(padded, make([]byte, size-len(padded)-2))
	require.Len(t, padded, size)
	return padded
}

func TestAnEdgeFrameOfFiveHundredTwelveBytesIsAccepted(t *testing.T) {
	t.Parallel()
	p := open(t, newGame(t), 8)

	p.conn.Deliver(true, paddedAck(t, p.owner(), 512))

	assert.Equal(t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, p.selectSlot())
}

func TestAnEdgeFrameOverFiveHundredTwelveBytesIsRefused(t *testing.T) {
	t.Parallel()
	p := open(t, newGame(t), 8)

	p.conn.Deliver(true, make([]byte, 513))

	assert.Equal(t, websocket.StatusMessageTooBig, p.closeCode())
	assert.True(t, p.ended(), "a refused edge connection ends")
}

// regression: a hidden Safari tab acknowledges only when its throttled timer fires, about once a minute, and the edge cut it off while the board keeps it.
func TestAnEdgeClientInAHiddenTabStaysConnected(t *testing.T) {
	t.Parallel()
	const crowdedOutputPerSecond = 12300
	const hiddenAckEvery = 60
	closed := false
	conn := edge.NewConn(func([]byte) error { return nil }, func(websocket.StatusCode, string) { closed = true })
	frame := make([]byte, 500)

	for range 3 {
		for written := 0; written < crowdedOutputPerSecond*hiddenAckEvery; written += len(frame) {
			require.NoError(t, conn.Write(context.Background(), websocket.MessageBinary, frame), "output to a player that still acknowledges")
		}
		conn.Deliver(true, []byte{0})
	}

	assert.False(t, closed, "a player that acknowledges once a minute keeps its connection")
}

// regression: Read chose at random between a queued frame and the closed connection, so an ended connection still gave the game input.
func TestAnEndedEdgeConnectionTakesNoMoreInput(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name string
		end  func(*edge.Conn)
	}{
		{name: "closed by the game", end: func(c *edge.Conn) { _ = c.Close(websocket.StatusNormalClosure, "") }},
		{name: "dropped by the runtime", end: func(c *edge.Conn) { c.Drop() }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			for range 50 {
				conn := edge.NewConn(func([]byte) error { return nil }, func(websocket.StatusCode, string) {})
				tc.end(conn)
				conn.Deliver(true, []byte{1})

				_, _, err := conn.Read(context.Background())

				require.Error(t, err, "a frame after the end of the connection")
			}
		})
	}
}

// regression: a client that sends frames faster than the game reads them must be cut off, never block the edge runtime or grow its memory.
func TestAnEdgeClientThatFloodsFramesIsCutOff(t *testing.T) {
	t.Parallel()
	var mu sync.Mutex
	var codes []websocket.StatusCode
	conn := edge.NewConn(func([]byte) error { return nil }, func(code websocket.StatusCode, _ string) {
		mu.Lock()
		defer mu.Unlock()
		codes = append(codes, code)
	})
	delivered := make(chan struct{})

	go func() {
		defer close(delivered)
		for range 200 {
			conn.Deliver(true, []byte{1})
		}
	}()

	select {
	case <-delivered:
	case <-time.After(SOON):
		t.Fatal("the edge runtime waits on a connection that the game does not read")
	}
	mu.Lock()
	defer mu.Unlock()
	assert.Equal(t, []websocket.StatusCode{websocket.StatusPolicyViolation}, codes, "a flooding client is closed once, as a policy violation")
}

// regression: output to a player that the edge cannot reach must fail, so the game ends the connection and sends nothing more.
func TestAnEdgeConnectionSendsNoOutputItCannotDeliver(t *testing.T) {
	t.Parallel()
	errGone := io.ErrClosedPipe
	for _, tc := range []struct {
		name string
		gone bool
		ctx  func() context.Context
		kind websocket.MessageType
		end  func(*edge.Conn)
	}{
		{name: "a text frame", kind: websocket.MessageText},
		{name: "a canceled write", kind: websocket.MessageBinary, ctx: func() context.Context {
			ctx, cancel := context.WithCancel(context.Background())
			cancel()
			return ctx
		}},
		{name: "closed by the game", kind: websocket.MessageBinary, end: func(c *edge.Conn) { _ = c.Close(websocket.StatusNormalClosure, "") }},
		{name: "dropped by the runtime", kind: websocket.MessageBinary, end: func(c *edge.Conn) { c.Drop() }},
		{name: "the socket is gone", kind: websocket.MessageBinary, gone: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			sent := 0
			conn := edge.NewConn(func([]byte) error {
				sent++
				if tc.gone {
					return errGone
				}
				return nil
			}, func(websocket.StatusCode, string) {})
			if tc.end != nil {
				tc.end(conn)
			}
			ctx := context.Background()
			if tc.ctx != nil {
				ctx = tc.ctx()
			}

			err := conn.Write(ctx, tc.kind, []byte{1})

			require.Error(t, err, "output that the edge cannot deliver")
			if tc.gone {
				assert.ErrorIs(t, err, errGone, "the game learns that the socket is gone")
				return
			}
			assert.Zero(t, sent, "nothing goes to the socket")
		})
	}
}
