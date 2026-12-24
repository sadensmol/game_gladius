package meet_test

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
	"github.com/sadensmol/game_gladius/internal/world"
	"google.golang.org/protobuf/proto"
)

func TestServeHTTPAndCloseRaceFree(t *testing.T) {
	for range 20 {
		h := meet.Handler()
		closer, ok := h.(io.Closer)
		if !ok {
			t.Fatalf("expected meet.Handler to implement io.Closer")
		}
		server := httptest.NewServer(h)
		url := "ws" + strings.TrimPrefix(server.URL, "http")

		start := make(chan struct{})
		var wg sync.WaitGroup
		for range 4 {
			wg.Add(1)
			go func() {
				defer wg.Done()
				<-start
				ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
				defer cancel()
				conn, resp, err := websocket.Dial(ctx, url, nil)
				if resp != nil && resp.Body != nil {
					_ = resp.Body.Close()
				}
				if err == nil {
					conn.CloseNow()
				}
			}()
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			if err := closer.Close(); err != nil {
				t.Errorf("close failed: %v", err)
			}
		}()

		close(start)
		wg.Wait()
		server.Close()

		resp, err := http.Get(server.URL)
		if err == nil && resp != nil && resp.Body != nil {
			_ = resp.Body.Close()
		}
	}
}

type gpTestClock struct {
	mu  sync.Mutex
	now time.Time
	ch  chan time.Time
}

func newGPTestClock() *gpTestClock {
	return &gpTestClock{now: time.Unix(1_800_000_000, 0), ch: make(chan time.Time, 64)}
}

func (c *gpTestClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *gpTestClock) Ticks() <-chan time.Time { return c.ch }

func (c *gpTestClock) Advance(d time.Duration) {
	c.mu.Lock()
	c.now = c.now.Add(d)
	c.mu.Unlock()
}

func (c *gpTestClock) AdvanceAndTick(d time.Duration) {
	c.mu.Lock()
	c.now = c.now.Add(d)
	now := c.now
	c.mu.Unlock()
	select {
	case c.ch <- now:
	default:
	}
}

type gpClient struct {
	t      *testing.T
	conn   *websocket.Conn
	mu     sync.Mutex
	owner  *meetv2.OwnerSnapshot
	peers  []*meetv2.OtherPlayer
	res    map[uint64]*meetv2.IntentResult
	fives  []*meetv2.TakeFive
	notify chan struct{}
	closed bool
	req    uint64
}

func dialGPClient(t *testing.T, url string, age uint32, nonceByte byte) *gpClient {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	conn, _, err := websocket.Dial(ctx, url, nil)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	c := &gpClient{t: t, conn: conn, res: map[uint64]*meetv2.IntentResult{}, notify: make(chan struct{}, 1)}
	t.Cleanup(func() { conn.CloseNow() })

	go func() {
		for {
			_, data, err := conn.Read(context.Background())
			if err != nil {
				c.mu.Lock()
				c.closed = true
				c.mu.Unlock()
				select {
				case c.notify <- struct{}{}:
				default:
				}
				return
			}
			var sf meetv2.ServerFrame
			if proto.Unmarshal(data, &sf) != nil {
				continue
			}
			c.mu.Lock()
			switch payload := sf.Payload.(type) {
			case *meetv2.ServerFrame_OwnerSnapshot:
				c.owner = payload.OwnerSnapshot
			case *meetv2.ServerFrame_Players:
				c.peers = payload.Players.Players
			case *meetv2.ServerFrame_IntentResult:
				c.res[payload.IntentResult.Request] = payload.IntentResult
			case *meetv2.ServerFrame_Five:
				c.fives = append(c.fives, payload.Five)
			}
			c.mu.Unlock()
			select {
			case c.notify <- struct{}{}:
			default:
			}
		}
	}()

	nonce := make([]byte, 32)
	nonce[0] = nonceByte
	belt := meetv2.Belt_BELT_WHITE
	openFrame := &meetv2.ClientFrame{
		Version: 2,
		Payload: &meetv2.ClientFrame_OpenGame{
			OpenGame: &meetv2.OpenGame{
				Request: &meetv2.OpenGame_Create{
					Create: &meetv2.CreateGame{
						SoloTimeMs: 480_000,
						Profile: &meetv2.GameplayProfile{
							Gender:   meetv2.Gender_GENDER_GIRL,
							Age:      age,
							Kimono:   "black",
							Belt:     &belt,
							HomeStop: "samgori",
							Floor:    1,
						},
						Inventory:  &meetv2.InventorySeed{},
						StartNonce: nonce,
					},
				},
			},
		},
	}
	raw, err := proto.Marshal(openFrame)
	if err != nil {
		t.Fatalf("marshal open: %v", err)
	}
	if err := conn.Write(ctx, websocket.MessageBinary, raw); err != nil {
		t.Fatalf("write open: %v", err)
	}
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		c.mu.Lock()
		ready := c.owner != nil
		c.mu.Unlock()
		if ready {
			return c
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("client never received OwnerSnapshot")
	return nil
}

func (c *gpClient) sendIntent(body func(*meetv2.GameplayIntent)) *meetv2.IntentResult {
	c.t.Helper()
	c.mu.Lock()
	if c.closed || c.owner == nil {
		c.mu.Unlock()
		c.t.Fatalf("client unavailable")
	}
	c.req++
	req := c.req
	intent := &meetv2.GameplayIntent{
		Generation: c.owner.Generation,
		Request:    req,
		Entry:      c.owner.Entry,
	}
	c.mu.Unlock()
	body(intent)
	raw, err := proto.Marshal(&meetv2.ClientFrame{
		Version: 2,
		Payload: &meetv2.ClientFrame_Intent{Intent: intent},
	})
	if err != nil {
		c.t.Fatalf("marshal intent: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if err := c.conn.Write(ctx, websocket.MessageBinary, raw); err != nil {
		c.t.Fatalf("write intent: %v", err)
	}
	timer := time.NewTimer(3 * time.Second)
	defer timer.Stop()
	for {
		c.mu.Lock()
		res := c.res[req]
		closed := c.closed
		c.mu.Unlock()
		if res != nil {
			return res
		}
		if closed {
			c.t.Fatalf("connection closed waiting for intent result %d", req)
		}
		select {
		case <-c.notify:
		case <-timer.C:
			c.t.Fatalf("timed out waiting for intent result %d", req)
		}
	}
}

func (c *gpClient) walkToX(clk *gpTestClock, goal float64) {
	c.t.Helper()
	for range 120 {
		c.mu.Lock()
		curX := c.owner.Actor.WorldX
		c.mu.Unlock()
		diff := goal - curX
		if diff > -60 && diff < 60 {
			c.sendIntent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Move{Move: &meetv2.Move{Direction: 0}} })
			return
		}
		dir := int32(1)
		if diff < 0 {
			dir = -1
		}
		c.sendIntent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Move{Move: &meetv2.Move{Direction: dir}} })
		clk.Advance(150 * time.Millisecond)
		c.sendIntent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Move{Move: &meetv2.Move{Direction: 0}} })
	}
	c.t.Fatalf("failed to walk to %.1f", goal)
}

func (c *gpClient) useTarget(clk *gpTestClock, id string) {
	c.t.Helper()
	c.mu.Lock()
	var targetX float64
	found := false
	for _, tgt := range c.owner.Place.Targets {
		if tgt.Id == id {
			targetX = tgt.CenterX
			found = true
			break
		}
	}
	c.mu.Unlock()
	if !found {
		c.t.Fatalf("target %s not found", id)
	}
	c.walkToX(clk, targetX)
	res := c.sendIntent(func(i *meetv2.GameplayIntent) {
		i.Body = &meetv2.GameplayIntent_UseTarget{UseTarget: &meetv2.UseTarget{TargetId: id}}
	})
	if res.Status != meetv2.IntentStatus_INTENT_STATUS_APPLIED {
		c.t.Fatalf("useTarget %s refused: %+v", id, res)
	}
}

func (c *gpClient) throughDoor(clk *gpTestClock, id, room string) {
	c.t.Helper()
	c.useTarget(clk, id)
	clk.AdvanceAndTick(500 * time.Millisecond)
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		c.mu.Lock()
		curRoom := c.owner.Place.Room
		c.mu.Unlock()
		if curRoom == room {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	c.t.Fatalf("did not arrive in %s", room)
}

func (c *gpClient) enterCorridor(clk *gpTestClock) {
	c.t.Helper()
	c.throughDoor(clk, "toiletDoor", "toilet")
	c.useTarget(clk, "wardrobe")
	c.useTarget(clk, "kimono")
	c.throughDoor(clk, "leftDoor", "bedroom")
	c.throughDoor(clk, "door", "hall")
	c.throughDoor(clk, "door", "kitchen")
	c.throughDoor(clk, "door", "corridor")
}

func TestMoreThanEightHighFivesInOneTickDoNotDisconnect(t *testing.T) {
	clk := newGPTestClock()
	rt := gameplay.NewWithClock(clk)
	if err := meet.RegisterCore(rt); err != nil {
		t.Fatalf("register core: %v", err)
	}
	if err := rt.SetWorld(world.New()); err != nil {
		t.Fatalf("set world: %v", err)
	}
	if err := rt.Seal(); err != nil {
		t.Fatalf("seal: %v", err)
	}
	publication := &manualTicks{}
	h := meet.HandlerWithOptions(meet.HandlerOptions{Gameplay: rt, IntentCodecs: meet.CoreIntentCodecs(), PublicationTicks: publication.ticks})
	server := httptest.NewServer(h)
	t.Cleanup(func() {
		server.Close()
		if closer, ok := h.(io.Closer); ok {
			_ = closer.Close()
		}
	})
	url := "ws" + strings.TrimPrefix(server.URL, "http")

	gives := dialGPClient(t, url, 15, 1)
	takes := dialGPClient(t, url, 16, 2)
	gives.enterCorridor(clk)
	takes.enterCorridor(clk)

	var takesID uint64
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		gives.mu.Lock()
		if len(gives.peers) == 1 {
			takesID = gives.peers[0].Id
		}
		gives.mu.Unlock()
		if takesID != 0 {
			break
		}
		publication.tick(t)
		time.Sleep(10 * time.Millisecond)
	}
	if takesID == 0 {
		t.Fatalf("gives did not see takes in corridor")
	}

	// a priming high five, published by a tick, so the burst below starts with no five pending
	if res := gives.sendIntent(func(intent *meetv2.GameplayIntent) {
		intent.Body = &meetv2.GameplayIntent_GiveFive{GiveFive: &meetv2.GiveFive{To: takesID}}
	}); res.Status != meetv2.IntentStatus_INTENT_STATUS_APPLIED {
		t.Fatalf("priming give five refused: %+v", res)
	}
	primeDeadline := time.NewTimer(3 * time.Second)
	defer primeDeadline.Stop()
	for {
		takes.mu.Lock()
		gotPrime := len(takes.fives) >= 1
		if gotPrime {
			takes.fives = nil
		}
		takes.mu.Unlock()
		if gotPrime {
			break
		}
		publication.tick(t)
		select {
		case <-takes.notify:
		case <-time.After(10 * time.Millisecond):
		case <-primeDeadline.C:
			t.Fatalf("timed out waiting for priming five")
		}
	}
	clk.Advance(1500 * time.Millisecond)

	// all 12 fives land between two publication ticks: after each one, takes has its owner snapshot, so its connection
	// has taken the five from the runtime before the next one
	for i := range 12 {
		takes.mu.Lock()
		before := takes.owner.GetSequence()
		takes.mu.Unlock()
		res := gives.sendIntent(func(intent *meetv2.GameplayIntent) {
			intent.Body = &meetv2.GameplayIntent_GiveFive{GiveFive: &meetv2.GiveFive{To: takesID}}
		})
		if res.Status != meetv2.IntentStatus_INTENT_STATUS_APPLIED {
			t.Fatalf("give five %d refused: %+v", i+1, res)
		}
		takes.waitOwnerAfter(before)
		clk.Advance(1500 * time.Millisecond)
	}

	publication.tick(t)
	fivesDeadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(fivesDeadline) {
		takes.mu.Lock()
		done := takes.closed || len(takes.fives) >= 8
		takes.mu.Unlock()
		if done {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	takes.mu.Lock()
	closed := takes.closed
	fiveCount := len(takes.fives)
	takes.mu.Unlock()
	if closed {
		t.Fatalf("takes disconnected after >8 high fives in one publication tick")
	}
	if fiveCount != 8 {
		t.Fatalf("expected exactly 8 delivered fives (4 excess dropped without 1011), got %d", fiveCount)
	}

	res := takes.sendIntent(func(intent *meetv2.GameplayIntent) {
		intent.Body = &meetv2.GameplayIntent_SelectSlot{SelectSlot: &meetv2.SelectSlot{Slot: 0}}
	})
	if res.Status != meetv2.IntentStatus_INTENT_STATUS_APPLIED {
		t.Fatalf("expected takes connection healthy after burst, got %+v", res)
	}
}

// manualTicks gives every connection a publication tick channel that the test drives by hand.
type manualTicks struct {
	mu       sync.Mutex
	channels []chan time.Time
}

func (m *manualTicks) ticks() (<-chan time.Time, func()) {
	ticks := make(chan time.Time)
	m.mu.Lock()
	m.channels = append(m.channels, ticks)
	m.mu.Unlock()
	return ticks, func() {}
}

// tick hands one publication tick to every connection.
func (m *manualTicks) tick(t *testing.T) {
	t.Helper()
	m.mu.Lock()
	channels := append([]chan time.Time(nil), m.channels...)
	m.mu.Unlock()
	for _, ticks := range channels {
		select {
		case ticks <- time.Now():
		case <-time.After(3 * time.Second):
			t.Fatalf("a connection took no publication tick")
		}
	}
}

// waitOwnerAfter waits until the client has an owner snapshot newer than sequence.
func (c *gpClient) waitOwnerAfter(sequence uint64) {
	c.t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		c.mu.Lock()
		newer := c.owner.GetSequence() > sequence
		c.mu.Unlock()
		if newer {
			return
		}
		time.Sleep(time.Millisecond)
	}
	c.t.Fatalf("no owner snapshot after sequence %d", sequence)
}
