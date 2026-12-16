package meet_test

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
	"google.golang.org/protobuf/proto"
)

func TestV2RosterProfileAndPagination(t *testing.T) {
	server := httptest.NewServer(meet.HandlerWithClock(time.Now))
	t.Cleanup(server.Close)
	url := "ws" + strings.TrimPrefix(server.URL, "http")

	dial := func() *websocket.Conn {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		conn, _, err := websocket.Dial(ctx, url, nil)
		if err != nil {
			t.Fatalf("dial: %v", err)
		}
		t.Cleanup(func() { _ = conn.CloseNow() })
		return conn
	}
	sendFrame := func(conn *websocket.Conn, frame *meetv2.ClientFrame) {
		bytes, err := proto.Marshal(frame)
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		if err := conn.Write(ctx, websocket.MessageBinary, bytes); err != nil {
			t.Fatalf("write: %v", err)
		}
	}
	readUntil := func(conn *websocket.Conn, match func(*meetv2.ServerFrame) bool) *meetv2.ServerFrame {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		for {
			_, bytes, err := conn.Read(ctx)
			if err != nil {
				t.Fatalf("read: %v", err)
			}
			var frame meetv2.ServerFrame
			if err := proto.Unmarshal(bytes, &frame); err != nil {
				t.Fatalf("unmarshal: %v", err)
			}
			if match(&frame) {
				return &frame
			}
		}
	}
	openPeer := func(nonceByte byte) (*websocket.Conn, uint64) {
		conn := dial()
		nonce := make([]byte, 32)
		nonce[0] = nonceByte
		belt := meetv2.Belt_BELT_WHITE
		sendFrame(conn, &meetv2.ClientFrame{
			Version: 2,
			Payload: &meetv2.ClientFrame_OpenGame{OpenGame: &meetv2.OpenGame{Request: &meetv2.OpenGame_Create{Create: &meetv2.CreateGame{
				SoloTimeMs: 480_000,
				Profile:    &meetv2.GameplayProfile{Gender: meetv2.Gender_GENDER_GIRL, Age: 8, Kimono: "black", Belt: &belt, HomeStop: "varketili", Floor: 1},
				Inventory:  &meetv2.InventorySeed{},
				StartNonce: nonce,
			}}}},
		})
		res := readUntil(conn, func(f *meetv2.ServerFrame) bool { return f.GetOpenResult() != nil })
		if res.GetOpenResult().Status != meetv2.OpenStatus_OPEN_STATUS_CREATED {
			t.Fatalf("expected created, got %+v", res.GetOpenResult())
		}
		return conn, res.GetOpenResult().Generation
	}

	first, gen1 := openPeer(1)
	_, _ = openPeer(2)
	// incomplete handshake excluded
	_ = dial()

	sendFrame(first, &meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_Profile{Profile: &meetv2.Profile{Name: "  Nika  ", Generation: gen1}}})
	sendFrame(first, &meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_RosterRequest{RosterRequest: &meetv2.RosterRequest{RequestId: 7, AfterId: 0, Generation: gen1}}})
	frame := readUntil(first, func(f *meetv2.ServerFrame) bool { return f.GetRoster() != nil })
	roster := frame.GetRoster()
	if roster.RequestId != 7 || roster.Generation != gen1 || len(roster.Players) != 2 || roster.Players[0].Name != "Nika" || roster.Players[1].Name != "" {
		t.Fatalf("unexpected roster: %+v", roster)
	}

	// wrong generation closes with policy violation
	bad, genBad := openPeer(3)
	sendFrame(bad, &meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_Profile{Profile: &meetv2.Profile{Name: "BadGen", Generation: genBad + 1}}})
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	var err error
	for err == nil {
		_, _, err = bad.Read(ctx)
	}
	if websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
		t.Fatalf("expected 1008 on wrong generation, got %v", err)
	}
}
