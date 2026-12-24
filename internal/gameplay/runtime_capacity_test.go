package gameplay

import (
	"errors"
	"testing"
	"time"
)

type capacityClock struct {
	now time.Time
	ch  chan time.Time
}

func (c *capacityClock) Now() time.Time        { return c.now }
func (c *capacityClock) Ticks() <-chan time.Time { return c.ch }

func TestHundredActiveConnectedGamesReturnOpenStatusFull(t *testing.T) {
	clk := &capacityClock{now: time.Unix(1_800_000_000, 0), ch: make(chan time.Time)}
	rt := NewWithClock(clk)
	t.Cleanup(func() { _ = rt.Close() })
	for _, src := range CoreSources() {
		if err := rt.RegisterSource(src); err != nil {
			t.Fatalf("register source %s: %v", src.ID, err)
		}
	}
	if err := rt.Seal(); err != nil {
		t.Fatalf("seal: %v", err)
	}

	belt := BeltWhite
	seed := BootstrapSeed{
		SoloTimeMS: 480_000,
		Profile: GameplayProfile{
			Gender:   GenderGirl,
			Age:      18,
			Kimono:   KimonoBlack,
			Belt:     &belt,
			HomeStop: StationVarketili,
			Floor:    1,
		},
	}

	for i := range 100 {
		conn, err := rt.ReserveConnection()
		if err != nil {
			t.Fatalf("reserve %d: %v", i, err)
		}
		var nonce [32]byte
		nonce[0] = byte(i + 1)
		reply, err := rt.Open(conn, CreateRequest{Seed: seed, StartNonce: nonce})
		if err != nil || reply.Result.Status != OpenStatusCreated {
			t.Fatalf("open active %d: reply=%+v err=%v", i, reply, err)
		}
	}

	if _, err := rt.ReserveConnection(); !errors.Is(err, ErrNotReady) {
		t.Fatalf("expected ErrNotReady on 101st connection reservation, got %v", err)
	}

	extraConn := ConnectionID(101)
	rt.mu.Lock()
	rt.connections[extraConn] = &attachment{}
	rt.mu.Unlock()

	var nonce101 [32]byte
	nonce101[0] = 201
	reply, err := rt.Open(extraConn, CreateRequest{Seed: seed, StartNonce: nonce101})
	if err != nil || reply.Result.Status != OpenStatusFull {
		t.Fatalf("expected OpenStatusFull when 100 active games exist, got reply=%+v err=%v", reply, err)
	}
	if len(rt.games) != 100 {
		t.Fatalf("expected 100 active games preserved, got %d", len(rt.games))
	}
}

// regression: a new game evicted a game that had dropped moments ago and could still come back.
func TestANewGameEvictsNoGameDetachedLessThanTheHold(t *testing.T) {
	clk := &capacityClock{now: time.Unix(1_800_000_000, 0), ch: make(chan time.Time)}
	rt := NewWithClock(clk)
	t.Cleanup(func() { _ = rt.Close() })
	for _, src := range CoreSources() {
		if err := rt.RegisterSource(src); err != nil {
			t.Fatalf("register source %s: %v", src.ID, err)
		}
	}
	if err := rt.HoldDetached(2 * time.Minute); err != nil {
		t.Fatalf("hold: %v", err)
	}
	if err := rt.Seal(); err != nil {
		t.Fatalf("seal: %v", err)
	}
	belt := BeltWhite
	seed := BootstrapSeed{SoloTimeMS: 480_000, Profile: GameplayProfile{Gender: GenderGirl, Age: 18, Kimono: KimonoBlack, Belt: &belt, HomeStop: StationVarketili, Floor: 1}}
	open := func(n int) (ConnectionID, OpenReply) {
		t.Helper()
		conn, err := rt.ReserveConnection()
		if err != nil {
			t.Fatalf("reserve %d: %v", n, err)
		}
		var nonce [32]byte
		nonce[0], nonce[1] = byte(n), byte(n>>8)+1
		reply, err := rt.Open(conn, CreateRequest{Seed: seed, StartNonce: nonce})
		if err != nil {
			t.Fatalf("open %d: %v", n, err)
		}
		return conn, reply
	}
	var dropped ConnectionID
	for i := range 100 {
		conn, reply := open(i)
		if reply.Result.Status != OpenStatusCreated {
			t.Fatalf("open %d: %+v", i, reply.Result)
		}
		if i == 0 {
			dropped = conn
		}
	}
	rt.Disconnect(dropped)

	clk.now = clk.now.Add(time.Minute)
	refused, reply := open(100)
	if reply.Result.Status != OpenStatusFull {
		t.Fatalf("a new game during the hold: got %v, want full", reply.Result.Status)
	}
	rt.Disconnect(refused)

	clk.now = clk.now.Add(90 * time.Second)
	if _, reply := open(101); reply.Result.Status != OpenStatusCreated {
		t.Fatalf("a new game after the hold: got %v, want created", reply.Result.Status)
	}
}
