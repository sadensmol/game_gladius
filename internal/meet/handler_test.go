package meet_test

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/rs/zerolog"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/encoding/protowire"
	"google.golang.org/protobuf/proto"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/meet/meetv1"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
	"github.com/sadensmol/game_gladius/internal/world"
)

const (
	SOON  = 5 * time.Second
	QUIET = 300 * time.Millisecond
)

type wirePlayer struct {
	ID       int64   `json:"id"`
	X        float64 `json:"x"`
	Pose     string  `json:"pose"`
	Gender   string  `json:"gender"`
	Age      int     `json:"age"`
	Kimono   string  `json:"kimono"`
	PushUpMs int     `json:"pushUpMs"`
	Busy     bool    `json:"busy"`
}

type wireMessage struct {
	Type    string       `json:"type"`
	Entry   uint64       `json:"entry"`
	Players []wirePlayer `json:"players"`
	From    int64        `json:"from"`
}

type testClock struct {
	mu    sync.Mutex
	now   time.Time
	ticks chan time.Time
}

func newTestClock() *testClock {
	return &testClock{now: time.Unix(1_800_000_000, 0), ticks: make(chan time.Time, 64)}
}

func (c *testClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *testClock) Ticks() <-chan time.Time { return c.ticks }

func (c *testClock) Advance(d time.Duration) {
	c.mu.Lock()
	c.now = c.now.Add(d)
	now := c.now
	c.mu.Unlock()
	select {
	case c.ticks <- now:
	default:
	}
}

func newServer(t *testing.T) string {
	t.Helper()
	h := meet.Handler()
	server := httptest.NewServer(h)
	t.Cleanup(func() {
		server.Close()
		if closer, ok := h.(io.Closer); ok {
			_ = closer.Close()
		}
	})
	return server.URL
}

func newPublicServer(t *testing.T) (*testClock, string) {
	t.Helper()
	clk := newTestClock()
	rt := gameplay.NewWithClock(clk)
	require.NoError(t, meet.RegisterCore(rt))
	require.NoError(t, rt.SetWorld(world.New()))
	h := meet.HandlerWithOptions(meet.HandlerOptions{Gameplay: rt, IntentCodecs: meet.CoreIntentCodecs()})
	server := httptest.NewServer(h)
	t.Cleanup(func() {
		server.Close()
		if closer, ok := h.(io.Closer); ok {
			_ = closer.Close()
		}
	})
	return clk, server.URL
}

type advancer interface{ Advance(d time.Duration) }

type roomClocks struct {
	mu    sync.Mutex
	now   time.Time
	rooms []*testClock
}

func (r *roomClocks) newRoom() (*gameplay.Runtime, error) {
	r.mu.Lock()
	clk := &testClock{now: r.now, ticks: make(chan time.Time, 64)}
	r.rooms = append(r.rooms, clk)
	r.mu.Unlock()
	rt := gameplay.NewWithClock(clk)
	if err := meet.RegisterCore(rt); err != nil {
		return nil, fmt.Errorf("cannot register core: %w", err)
	}
	if err := rt.SetWorld(world.New()); err != nil {
		return nil, fmt.Errorf("cannot set world: %w", err)
	}
	return rt, nil
}

func (r *roomClocks) Advance(d time.Duration) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.now = r.now.Add(d)
	for _, clk := range r.rooms {
		clk.Advance(d)
	}
}

func newRoomServer(t *testing.T, size, rooms int) (*roomClocks, string) {
	t.Helper()
	clocks := &roomClocks{now: time.Unix(1_800_000_000, 0)}
	h := meet.HandlerWithOptions(meet.HandlerOptions{NewRoom: clocks.newRoom, RoomSize: size, Rooms: rooms, IntentCodecs: meet.CoreIntentCodecs()})
	server := httptest.NewServer(h)
	t.Cleanup(func() {
		server.Close()
		if closer, ok := h.(io.Closer); ok {
			_ = closer.Close()
		}
	})
	return clocks, server.URL
}

func passTheHold(clocks *roomClocks) {
	for range 5 {
		clocks.Advance(30 * time.Second)
	}
}

type client struct {
	t       *testing.T
	conn    *websocket.Conn
	frames  chan *meetv2.ServerFrame
	mu      sync.Mutex
	owner   *meetv2.OwnerSnapshot
	players *meetv2.Players
	results map[uint64]*meetv2.IntentResult
	fives   []*meetv2.TakeFive
	seen    []*meetv2.ServerFrame
	end     error
	done    chan struct{}
}

type openOptions struct {
	homeStop   string
	age        uint32
	soloTimeMs float64
}

func dialRaw(t *testing.T, url string) *client {
	t.Helper()
	conn, _, err := websocket.Dial(t.Context(), url, nil)
	require.NoError(t, err)
	t.Cleanup(func() { conn.CloseNow() })
	c := &client{
		t:       t,
		conn:    conn,
		frames:  make(chan *meetv2.ServerFrame, 2000),
		results: map[uint64]*meetv2.IntentResult{},
		done:    make(chan struct{}),
	}
	go func() {
		defer close(c.done)
		defer close(c.frames)
		for {
			kind, data, err := conn.Read(context.Background())
			if err != nil {
				c.mu.Lock()
				c.end = err
				c.mu.Unlock()
				return
			}
			if kind != websocket.MessageBinary {
				c.mu.Lock()
				c.end = fmt.Errorf("received a nonbinary frame")
				c.mu.Unlock()
				return
			}
			var frame meetv2.ServerFrame
			if err := proto.Unmarshal(data, &frame); err != nil {
				c.mu.Lock()
				c.end = fmt.Errorf("cannot read v2 frame: %w", err)
				c.mu.Unlock()
				return
			}
			c.mu.Lock()
			c.seen = append(c.seen, &frame)
			if snap := frame.GetOwnerSnapshot(); snap != nil {
				c.owner = snap
			}
			if players := frame.GetPlayers(); players != nil {
				c.players = players
			}
			if res := frame.GetIntentResult(); res != nil {
				c.results[res.Request] = res
			}
			if five := frame.GetFive(); five != nil {
				c.fives = append(c.fives, five)
			}
			c.mu.Unlock()
			select {
			case c.frames <- &frame:
			default:
			}
		}
	}()
	return c
}

func connect(t *testing.T, url string, opts ...openOptions) *client {
	t.Helper()
	c := startGame(t, url, opts...)
	require.Eventually(t, func() bool {
		c.mu.Lock()
		defer c.mu.Unlock()
		return c.owner != nil
	}, SOON, 5*time.Millisecond, "v2 OpenGame must yield an OwnerSnapshot")
	return c
}

func startGame(t *testing.T, url string, opts ...openOptions) *client {
	t.Helper()
	opt := openOptions{homeStop: "varketili", age: 8, soloTimeMs: 480000}
	if len(opts) > 0 {
		if opts[0].homeStop != "" {
			opt.homeStop = opts[0].homeStop
		}
		if opts[0].age != 0 {
			opt.age = opts[0].age
		}
		if opts[0].soloTimeMs != 0 {
			opt.soloTimeMs = opts[0].soloTimeMs
		}
	}
	c := dialRaw(t, url)
	nonce := make([]byte, 32)
	_, err := rand.Read(nonce)
	require.NoError(t, err)
	belt := meetv2.Belt_BELT_WHITE
	openFrame := &meetv2.ClientFrame{
		Version: 2,
		Payload: &meetv2.ClientFrame_OpenGame{
			OpenGame: &meetv2.OpenGame{
				Request: &meetv2.OpenGame_Create{
					Create: &meetv2.CreateGame{
						SoloTimeMs: opt.soloTimeMs,
						Profile: &meetv2.GameplayProfile{
							Gender:   meetv2.Gender_GENDER_GIRL,
							Age:      opt.age,
							Kimono:   "black",
							Belt:     &belt,
							HomeStop: opt.homeStop,
							Floor:    1,
						},
						Inventory:  &meetv2.InventorySeed{},
						StartNonce: nonce,
					},
				},
			},
		},
	}
	c.writeFrame(openFrame)
	return c
}

func resumeGame(t *testing.T, url string, credential []byte) *client {
	t.Helper()
	c := dialRaw(t, url)
	c.writeFrame(&meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_OpenGame{OpenGame: &meetv2.OpenGame{
		Request: &meetv2.OpenGame_Resume{Resume: &meetv2.ResumeGame{Credential: credential}},
	}}})
	return c
}

func (c *client) openStatus() meetv2.OpenStatus {
	c.t.Helper()
	var status meetv2.OpenStatus
	require.Eventually(c.t, func() bool {
		c.mu.Lock()
		defer c.mu.Unlock()
		for _, f := range c.seen {
			if result := f.GetOpenResult(); result != nil {
				status = result.Status
				return true
			}
		}
		return false
	}, SOON, 5*time.Millisecond, "OpenGame must yield an OpenResult")
	return status
}

func (c *client) credential() []byte {
	c.t.Helper()
	c.mu.Lock()
	defer c.mu.Unlock()
	for _, f := range c.seen {
		if snap := f.GetOwnerSnapshot(); snap != nil && len(snap.ResumeCredential) > 0 {
			return snap.ResumeCredential
		}
	}
	require.Fail(c.t, "the game has no resume credential")
	return nil
}

func (c *client) epoch() string {
	c.t.Helper()
	c.mu.Lock()
	defer c.mu.Unlock()
	epoch := ""
	for _, f := range c.seen {
		if session := f.GetSession(); session != nil {
			epoch = session.Epoch
		}
	}
	require.NotEmpty(c.t, epoch, "the game has no session")
	return epoch
}

func (c *client) roster(requestID uint64) []string {
	c.t.Helper()
	c.writeFrame(&meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_RosterRequest{RosterRequest: &meetv2.RosterRequest{RequestId: requestID, Generation: c.currentOwner().Generation}}})
	var names []string
	require.Eventually(c.t, func() bool {
		c.mu.Lock()
		defer c.mu.Unlock()
		for _, f := range c.seen {
			if roster := f.GetRoster(); roster != nil && roster.RequestId == requestID {
				names = nil
				for _, player := range roster.Players {
					names = append(names, player.Name)
				}
				return true
			}
		}
		return false
	}, SOON, 5*time.Millisecond, "the roster request must be answered")
	return names
}

func (c *client) name(name string) {
	c.t.Helper()
	c.writeFrame(&meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_Profile{Profile: &meetv2.Profile{Name: name, Generation: c.currentOwner().Generation}}})
}

func (c *client) writeFrame(frame *meetv2.ClientFrame) {
	c.t.Helper()
	bytes, err := proto.Marshal(frame)
	require.NoError(c.t, err)
	require.NoError(c.t, c.conn.Write(c.t.Context(), websocket.MessageBinary, bytes))
}

func (c *client) currentOwner() *meetv2.OwnerSnapshot {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.owner
}

func (c *client) currentPlayers() *meetv2.Players {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.players
}

func (c *client) intent(body func(*meetv2.GameplayIntent)) *meetv2.IntentResult {
	c.t.Helper()
	before := c.currentOwner()
	require.NotNil(c.t, before)
	req := before.AppliedRequest + 1
	msg := &meetv2.GameplayIntent{Generation: before.Generation, Request: req, Entry: before.Entry}
	body(msg)
	c.writeFrame(&meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_Intent{Intent: msg}})
	var result *meetv2.IntentResult
	require.Eventually(c.t, func() bool {
		c.mu.Lock()
		defer c.mu.Unlock()
		res := c.results[req]
		if res != nil && c.owner != nil && c.owner.Sequence >= res.OwnerSequence && c.owner.AppliedRequest >= req {
			result = res
			return true
		}
		return false
	}, SOON, 2*time.Millisecond, "intent must receive correlated result")
	return result
}

func (c *client) walk(clk advancer, targetX, reach float64) {
	c.t.Helper()
	for range 400 {
		cur := c.currentOwner()
		goal := math.Max(cur.Place.MinX, math.Min(cur.Place.MaxX, targetX))
		if math.Abs(cur.Actor.WorldX-targetX) < reach {
			res := c.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Move{Move: &meetv2.Move{Direction: 0}} })
			require.Equal(c.t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)
			return
		}
		dir := int32(1)
		if goal < cur.Actor.WorldX {
			dir = -1
		}
		res := c.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Move{Move: &meetv2.Move{Direction: dir}} })
		require.Equal(c.t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)
		stepMs := int(math.Abs(goal-cur.Actor.WorldX) * 1000 / 184)
		if stepMs < 1 {
			stepMs = 1
		}
		if stepMs > 200 {
			stepMs = 200
		}
		clk.Advance(time.Duration(stepMs) * time.Millisecond)
		res = c.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Move{Move: &meetv2.Move{Direction: dir}} })
		require.Equal(c.t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)
	}
	require.Fail(c.t, "walk exceeded step budget")
}

func (c *client) useTarget(clk advancer, id string) {
	c.t.Helper()
	cur := c.currentOwner()
	var target *meetv2.TargetSpec
	for _, item := range cur.Place.Targets {
		if item.Id == id {
			target = item
			break
		}
	}
	require.NotNil(c.t, target, "target %s must exist in %s", id, cur.Place.Room)
	c.walk(clk, target.CenterX, target.Reach)
	res := c.intent(func(i *meetv2.GameplayIntent) {
		i.Body = &meetv2.GameplayIntent_UseTarget{UseTarget: &meetv2.UseTarget{TargetId: id}}
	})
	require.Equal(c.t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)
}

func (c *client) through(clk advancer, id, room string, duration time.Duration) {
	c.t.Helper()
	c.useTarget(clk, id)
	clk.Advance(duration)
	require.Eventually(c.t, func() bool {
		return c.currentOwner().Place.Room == room
	}, SOON, 2*time.Millisecond, "transition to %s must complete", room)
}

func (c *client) enterCorridor(clk advancer) {
	c.t.Helper()
	c.through(clk, "toiletDoor", "toilet", 500*time.Millisecond)
	c.useTarget(clk, "wardrobe")
	c.useTarget(clk, "kimono")
	c.through(clk, "leftDoor", "bedroom", 500*time.Millisecond)
	c.through(clk, "door", "hall", 500*time.Millisecond)
	c.through(clk, "door", "kitchen", 500*time.Millisecond)
	c.through(clk, "door", "corridor", 500*time.Millisecond)
}

func (c *client) enterClub(clk advancer, late bool) {
	c.t.Helper()
	c.enterCorridor(clk)
	c.useTarget(clk, "door")
	if !c.currentOwner().Place.Lift.DoorsOpen || c.currentOwner().Place.Lift.CurrentFloor != 1 {
		for range 10 {
			if c.currentOwner().Place.Lift.DoorsOpen && c.currentOwner().Place.Lift.CurrentFloor == 1 {
				break
			}
			clk.Advance(1000 * time.Millisecond)
			time.Sleep(2 * time.Millisecond)
		}
		require.Eventually(c.t, func() bool {
			lift := c.currentOwner().Place.Lift
			return lift != nil && lift.DoorsOpen && lift.CurrentFloor == 1
		}, SOON, 2*time.Millisecond)
		c.useTarget(clk, "door")
	}
	clk.Advance(2000 * time.Millisecond)
	require.Eventually(c.t, func() bool { return c.currentOwner().Place.Room == "ground" }, SOON, 2*time.Millisecond)
	c.through(clk, "leftDoor", "street", 500*time.Millisecond)
	c.through(clk, "door", "technicalUniversity", 500*time.Millisecond)
	c.through(clk, "door", "universityStreet", 500*time.Millisecond)
	c.through(clk, "door", "clubStreet", 500*time.Millisecond)
	dur := 500 * time.Millisecond
	if late {
		dur = 1400 * time.Millisecond
	}
	c.through(clk, "leftDoor", "club", dur)
}

func (c *client) seesPlayers(count int) []*meetv2.OtherPlayer {
	c.t.Helper()
	var result []*meetv2.OtherPlayer
	require.Eventually(c.t, func() bool {
		p := c.currentPlayers()
		if p != nil && len(p.Players) == count {
			result = p.Players
			return true
		}
		return false
	}, SOON, 5*time.Millisecond, "expected %d players", count)
	return result
}

func (c *client) seesHere(count int) []*meetv2.OtherPlayer {
	c.t.Helper()
	here := func() *meetv2.Players {
		p := c.currentPlayers()
		if p == nil || p.Entry != c.currentOwner().Entry {
			return nil
		}
		return p
	}
	require.Eventually(c.t, func() bool {
		p := here()
		return p != nil && len(p.Players) == count
	}, SOON, 5*time.Millisecond, "expected %d players in the current place", count)
	time.Sleep(QUIET)
	p := here()
	require.NotNil(c.t, p, "the players of the current place")
	require.Len(c.t, p.Players, count, "the players of the current place, a moment later")
	return p.Players
}

func (c *client) isCutOff() {
	c.t.Helper()
	select {
	case <-c.done:
	case <-time.After(SOON):
		require.Fail(c.t, "the connection did not end")
	}
}

func (c *client) closeErr() error {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.end
}

func (c *client) drainFives() []*meetv2.TakeFive {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := append([]*meetv2.TakeFive(nil), c.fives...)
	c.fives = nil
	return out
}

func TestPlayersInTheSamePlaceSeeEachOther(t *testing.T) {
	t.Parallel()
	clk, url := newPublicServer(t)
	first := connect(t, url, openOptions{homeStop: "samgori", age: 8})
	second := connect(t, url, openOptions{homeStop: "samgori", age: 9})
	third := connect(t, url, openOptions{homeStop: "isani", age: 10})

	first.enterCorridor(clk)
	first.seesPlayers(0)
	second.enterCorridor(clk)
	third.enterCorridor(clk)

	seen := second.seesPlayers(1)[0]
	assert.Equal(t, uint32(8), seen.Character.Age)
	assert.Equal(t, meetv2.Pose_POSE_STAND, seen.Character.Pose)
	assert.Equal(t, meetv2.Gender_GENDER_GIRL, seen.Character.Gender)
	assert.Equal(t, "black", seen.Character.Kimono)
	assert.Equal(t, uint32(9), first.seesPlayers(1)[0].Character.Age)
	third.seesPlayers(0)

	beforeX := seen.Character.GetX()
	res := first.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Move{Move: &meetv2.Move{Direction: 1}} })
	require.Equal(t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)
	clk.Advance(150 * time.Millisecond)
	res = first.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Move{Move: &meetv2.Move{Direction: 0}} })
	require.Equal(t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)
	require.Eventually(t, func() bool {
		p := second.currentPlayers()
		return p != nil && len(p.Players) == 1 && p.Players[0].Character.GetX() > beforeX
	}, SOON, 5*time.Millisecond)
	assert.Empty(t, third.currentPlayers().GetPlayers())
}

func TestAPlayerThatGoesIsGone(t *testing.T) {
	t.Parallel()
	cases := map[string]func(clk *testClock, c *client){
		"to another place":   func(clk *testClock, c *client) { c.through(clk, "leftDoor", "kitchen", 500*time.Millisecond) },
		"away":               func(_ *testClock, c *client) { c.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Pause{Pause: &meetv2.Pause{}} }) },
		"with its goodbye":   func(_ *testClock, c *client) { require.NoError(c.t, c.conn.Close(websocket.StatusNormalClosure, "")) },
		"without a goodbye":  func(_ *testClock, c *client) { require.NoError(c.t, c.conn.CloseNow()) },
		"after a wrong text": func(_ *testClock, c *client) { require.NoError(c.t, c.conn.Write(c.t.Context(), websocket.MessageBinary, []byte{0})) },
	}
	for name, leave := range cases {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			clk, url := newPublicServer(t)
			stays := connect(t, url, openOptions{homeStop: "samgori"})
			goes := connect(t, url, openOptions{homeStop: "samgori"})
			stays.enterCorridor(clk)
			goes.enterCorridor(clk)
			before := stays.seesPlayers(1)[0]

			leave(clk, goes)

			if name == "away" {
				require.Eventually(t, func() bool {
					p := stays.currentPlayers()
					return p != nil && len(p.Players) == 1 && p.Players[0].Id == before.Id &&
						p.Players[0].Character.GetX() == before.Character.GetX() && p.Players[0].Character.Busy
				}, SOON, 5*time.Millisecond)
				assert.True(t, goes.currentOwner().Paused)
			} else {
				stays.seesPlayers(0)
			}
		})
	}
}

func TestAnUnchangedPlayerIsNotToldAgain(t *testing.T) {
	t.Parallel()
	clk, url := newPublicServer(t)
	first := connect(t, url, openOptions{homeStop: "samgori"})
	second := connect(t, url, openOptions{homeStop: "samgori"})
	first.enterCorridor(clk)
	first.seesPlayers(0)
	second.enterCorridor(clk)
	first.seesPlayers(1)

	first.mu.Lock()
	before := len(first.seen)
	first.mu.Unlock()
	time.Sleep(QUIET)
	first.mu.Lock()
	playersCount := 0
	for _, f := range first.seen[before:] {
		if f.GetPlayers() != nil {
			playersCount++
		}
	}
	first.mu.Unlock()
	assert.Zero(t, playersCount)
}

func TestSnapshotsUseTheCurrentPlaceEntry(t *testing.T) {
	t.Parallel()
	clk, url := newPublicServer(t)
	c := connect(t, url, openOptions{homeStop: "samgori"})
	assert.Zero(t, c.currentOwner().Entry)
	c.enterCorridor(clk)
	entry1 := c.currentOwner().Entry
	assert.Greater(t, entry1, uint64(0))
	require.Eventually(t, func() bool {
		p := c.currentPlayers()
		return p != nil && p.Entry == entry1
	}, SOON, 5*time.Millisecond)
	c.through(clk, "leftDoor", "kitchen", 500*time.Millisecond)
	assert.Greater(t, c.currentOwner().Entry, entry1)
	c.through(clk, "door", "corridor", 500*time.Millisecond)
	entry2 := c.currentOwner().Entry
	assert.Greater(t, entry2, entry1)
	require.Eventually(t, func() bool {
		p := c.currentPlayers()
		return p != nil && p.Entry == entry2
	}, SOON, 5*time.Millisecond)
}

func TestPushUpProgressPausesAndResumes(t *testing.T) {
	t.Parallel()
	clk, url := newPublicServer(t)
	watches := connect(t, url, openOptions{homeStop: "technicalUniversity", soloTimeMs: 1_920_000})
	moves := connect(t, url, openOptions{homeStop: "technicalUniversity", soloTimeMs: 1_920_000})
	watches.enterClub(clk, false)
	for range 12 {
		if watches.currentOwner().GameTimeMs >= 2_041_000 {
			break
		}
		clk.Advance(30 * time.Second)
		watches.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_SelectSlot{SelectSlot: &meetv2.SelectSlot{Slot: 0}} })
	}
	moves.enterClub(clk, true)
	watches.seesPlayers(1)

	res := moves.intent(func(i *meetv2.GameplayIntent) {
		i.Body = &meetv2.GameplayIntent_Club{Club: &meetv2.Club{Action: meetv2.ClubAction_CLUB_ACTION_PUSH_UP}}
	})
	require.Equal(t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)
	clk.Advance(300 * time.Millisecond)
	moves.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_SelectSlot{SelectSlot: &meetv2.SelectSlot{Slot: 0}} })
	require.Eventually(t, func() bool {
		p := watches.currentPlayers()
		return p != nil && len(p.Players) == 1 && p.Players[0].Character.Pose == meetv2.Pose_POSE_PUSH_UP && p.Players[0].Character.PushUpMs == 300
	}, SOON, 5*time.Millisecond)

	clk.Advance(300 * time.Millisecond)
	moves.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_SelectSlot{SelectSlot: &meetv2.SelectSlot{Slot: 0}} })
	require.Eventually(t, func() bool {
		p := watches.currentPlayers()
		return p != nil && len(p.Players) == 1 && p.Players[0].Character.Pose == meetv2.Pose_POSE_PUSH_UP && p.Players[0].Character.PushUpMs == 0
	}, SOON, 5*time.Millisecond)

	res = moves.intent(func(i *meetv2.GameplayIntent) {
		i.Body = &meetv2.GameplayIntent_Club{Club: &meetv2.Club{Action: meetv2.ClubAction_CLUB_ACTION_PUSH_UP}}
	})
	require.Equal(t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)
	clk.Advance(150 * time.Millisecond)
	moves.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_SelectSlot{SelectSlot: &meetv2.SelectSlot{Slot: 0}} })
	require.Eventually(t, func() bool {
		p := watches.currentPlayers()
		return p != nil && len(p.Players) == 1 && p.Players[0].Character.Pose == meetv2.Pose_POSE_PUSH_UP && p.Players[0].Character.PushUpMs == 150
	}, SOON, 5*time.Millisecond)
}

func TestAFastPlayerIsToldAtMostTenTimesASecond(t *testing.T) {
	t.Parallel()
	clk, url := newPublicServer(t)
	watches := connect(t, url, openOptions{homeStop: "samgori"})
	runs := connect(t, url, openOptions{homeStop: "samgori"})
	watches.enterCorridor(clk)
	watches.seesPlayers(0)
	runs.enterCorridor(clk)
	watches.seesPlayers(1)
	clk.Advance(6 * time.Second)

	watches.mu.Lock()
	startIdx := len(watches.seen)
	watches.mu.Unlock()
	start := time.Now()
	for range 15 {
		runs.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Move{Move: &meetv2.Move{Direction: 1}} })
		clk.Advance(60 * time.Millisecond)
		time.Sleep(5 * time.Millisecond)
	}
	runs.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Move{Move: &meetv2.Move{Direction: 0}} })
	targetX := runs.currentOwner().Actor.WorldX / runs.currentOwner().Place.Width
	require.Eventually(t, func() bool {
		p := watches.currentPlayers()
		return p != nil && len(p.Players) == 1 && math.Abs(p.Players[0].Character.GetX()-targetX) < 0.01
	}, SOON, 5*time.Millisecond)

	watches.mu.Lock()
	told := 0
	for _, f := range watches.seen[startIdx:] {
		if f.GetPlayers() != nil {
			told++
		}
	}
	watches.mu.Unlock()
	assert.LessOrEqual(t, told, 2+int(time.Since(start)/(100*time.Millisecond)))
}

func TestAPlaceShowsSevenOthers(t *testing.T) {
	t.Parallel()
	clk, url := newPublicServer(t)
	clients := make([]*client, 9)
	for i := range clients {
		clients[i] = connect(t, url, openOptions{homeStop: "varketili", age: uint32(10 + i)})
		clients[i].enterCorridor(clk)
	}
	last := clients[8].seesPlayers(7)
	clients[0].intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Move{Move: &meetv2.Move{Direction: 1}} })
	clk.Advance(100 * time.Millisecond)
	clients[0].intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Move{Move: &meetv2.Move{Direction: 0}} })
	moved := clients[8].seesPlayers(7)
	assert.Len(t, moved, 7)
	for i := range last {
		assert.Equal(t, last[i].Id, moved[i].Id)
	}
}

func TestNinePlayersHaveReciprocalHighFivePeers(t *testing.T) {
	t.Parallel()
	clk, url := newPublicServer(t)
	clients := make([]*client, 9)
	for i := range clients {
		clients[i] = connect(t, url, openOptions{homeStop: "varketili", age: uint32(10 + i)})
		clients[i].enterCorridor(clk)
	}
	var latest [][]*meetv2.OtherPlayer
	require.EventuallyWithT(t, func(check *assert.CollectT) {
		latest = make([][]*meetv2.OtherPlayer, len(clients))
		for i, c := range clients {
			p := c.currentPlayers()
			require.NotNil(check, p)
			latest[i] = p.Players
			require.GreaterOrEqual(check, len(latest[i]), 6)
			require.LessOrEqual(check, len(latest[i]), 7)
		}
		for i, peers := range latest {
			for _, peer := range peers {
				other := int(peer.Character.Age) - 10
				reciprocal := false
				for _, back := range latest[other] {
					if int(back.Character.Age) == 10+i {
						reciprocal = true
					}
				}
				assert.True(check, reciprocal, "player %d sees player %d, but not conversely", i+1, other+1)
			}
		}
	}, SOON, 10*time.Millisecond)

	giver := clients[8]
	target := latest[8][0]
	takerIndex := int(target.Character.Age) - 10
	var giverID uint64
	for _, peer := range latest[takerIndex] {
		if peer.Character.Age == 18 {
			giverID = peer.Id
		}
	}
	require.Positive(t, giverID)
	res := giver.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_GiveFive{GiveFive: &meetv2.GiveFive{To: target.Id}} })
	require.Equal(t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)
	require.Eventually(t, func() bool {
		for _, f := range clients[takerIndex].drainFives() {
			if f.From == giverID {
				return true
			}
		}
		return false
	}, SOON, 5*time.Millisecond)
	clk.Advance(1500 * time.Millisecond)
	res = clients[takerIndex].intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_GiveFive{GiveFive: &meetv2.GiveFive{To: giverID}} })
	require.Equal(t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)
	require.Eventually(t, func() bool {
		for _, f := range giver.drainFives() {
			if f.From == target.Id {
				return true
			}
		}
		return false
	}, SOON, 5*time.Millisecond)
}

func TestAHighFiveFollowsItsVisibilitySnapshot(t *testing.T) {
	t.Parallel()
	clk, url := newPublicServer(t)
	takes := connect(t, url, openOptions{homeStop: "varketili", age: 10})
	gives := connect(t, url, openOptions{homeStop: "varketili", age: 11})
	takes.enterCorridor(clk)
	gives.enterCorridor(clk)
	target := gives.seesPlayers(1)[0]
	takes.seesPlayers(1)
	res := gives.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_GiveFive{GiveFive: &meetv2.GiveFive{To: target.Id}} })
	require.Equal(t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)
	require.Eventually(t, func() bool {
		takes.mu.Lock()
		defer takes.mu.Unlock()
		return len(takes.fives) > 0
	}, SOON, 5*time.Millisecond)
	takes.mu.Lock()
	var visible []*meetv2.OtherPlayer
	var five *meetv2.TakeFive
	for _, f := range takes.seen {
		if p := f.GetPlayers(); p != nil {
			visible = p.Players
		}
		if ev := f.GetFive(); ev != nil {
			five = ev
			break
		}
	}
	takes.mu.Unlock()
	require.NotNil(t, five)
	ids := make([]uint64, 0, len(visible))
	for _, peer := range visible {
		ids = append(ids, peer.Id)
	}
	assert.Contains(t, ids, five.From)
}

func TestBusyPlayersCannotGiveOrTakeAHighFive(t *testing.T) {
	t.Parallel()
	clk, url := newPublicServer(t)
	idle := connect(t, url, openOptions{homeStop: "technicalUniversity", soloTimeMs: 1_920_000})
	busy := connect(t, url, openOptions{homeStop: "technicalUniversity", soloTimeMs: 1_920_000})
	idle.enterClub(clk, false)
	for range 12 {
		if idle.currentOwner().GameTimeMs >= 2_041_000 {
			break
		}
		clk.Advance(30 * time.Second)
		idle.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_SelectSlot{SelectSlot: &meetv2.SelectSlot{Slot: 0}} })
	}
	busy.enterClub(clk, true)
	busyID := idle.seesPlayers(1)[0].Id
	idleID := busy.seesPlayers(1)[0].Id

	res := busy.intent(func(i *meetv2.GameplayIntent) {
		i.Body = &meetv2.GameplayIntent_Club{Club: &meetv2.Club{Action: meetv2.ClubAction_CLUB_ACTION_PUSH_UP}}
	})
	require.Equal(t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)
	clk.Advance(200 * time.Millisecond)
	busy.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_SelectSlot{SelectSlot: &meetv2.SelectSlot{Slot: 0}} })

	r1 := idle.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_GiveFive{GiveFive: &meetv2.GiveFive{To: busyID}} })
	r2 := busy.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_GiveFive{GiveFive: &meetv2.GiveFive{To: idleID}} })
	assert.Equal(t, meetv2.IntentStatus_INTENT_STATUS_REFUSED, r1.Status)
	assert.Equal(t, meetv2.IntentStatus_INTENT_STATUS_REFUSED, r2.Status)
	assert.Empty(t, idle.drainFives())
	assert.Empty(t, busy.drainFives())
}

func TestAHighFive(t *testing.T) {
	t.Parallel()
	clk, url := newPublicServer(t)
	gives := connect(t, url, openOptions{homeStop: "samgori", age: 10})
	takes := connect(t, url, openOptions{homeStop: "samgori", age: 11})
	far := connect(t, url, openOptions{homeStop: "isani", age: 12})
	gives.enterCorridor(clk)
	takes.enterCorridor(clk)
	far.enterCorridor(clk)
	takesID := gives.seesPlayers(1)[0].Id
	givesID := takes.seesPlayers(1)[0].Id

	r1 := gives.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_GiveFive{GiveFive: &meetv2.GiveFive{To: takesID}} })
	require.Equal(t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, r1.Status)
	r2 := gives.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_GiveFive{GiveFive: &meetv2.GiveFive{To: takesID}} })
	assert.Equal(t, meetv2.IntentStatus_INTENT_STATUS_REFUSED, r2.Status)
	require.Eventually(t, func() bool {
		for _, f := range takes.drainFives() {
			if f.From == givesID {
				return true
			}
		}
		return false
	}, SOON, 5*time.Millisecond)

	far.seesPlayers(0)
	rf := far.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_GiveFive{GiveFive: &meetv2.GiveFive{To: takesID}} })
	assert.Equal(t, meetv2.IntentStatus_INTENT_STATUS_REFUSED, rf.Status)

	clk.Advance(1500 * time.Millisecond)
	r3 := gives.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_GiveFive{GiveFive: &meetv2.GiveFive{To: takesID}} })
	require.Equal(t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, r3.Status)
	require.Eventually(t, func() bool {
		for _, f := range takes.drainFives() {
			if f.From == givesID {
				return true
			}
		}
		return false
	}, SOON, 5*time.Millisecond)
}

type samples struct {
	FromPlayer struct {
		Right []struct {
			Name    string          `json:"name"`
			Message json.RawMessage `json:"message"`
		} `json:"right"`
		Wrong []struct {
			Name string `json:"name"`
			Text string `json:"text"`
		} `json:"wrong"`
	} `json:"fromPlayer"`
}

func TestTheSharedSamples(t *testing.T) {
	t.Parallel()
	text, err := os.ReadFile("../../web/src/meet/wire-samples.json")
	require.NoError(t, err)
	var shared samples
	require.NoError(t, json.Unmarshal(text, &shared))
	require.NotEmpty(t, shared.FromPlayer.Right)
	require.NotEmpty(t, shared.FromPlayer.Wrong)
	url := newServer(t)

	for _, sample := range shared.FromPlayer.Right {
		t.Run(fmt.Sprintf("right: %s", sample.Name), func(t *testing.T) {
			raw := legacyClientFrame(string(sample.Message))
			var parsed meetv1.ClientFrame
			require.NoError(t, proto.Unmarshal(raw, &parsed))
			assert.Equal(t, uint32(1), parsed.Version)
			c := dialRaw(t, url)
			require.NoError(t, c.conn.Write(t.Context(), websocket.MessageBinary, raw))
			c.isCutOff()
			assert.Equal(t, websocket.StatusPolicyViolation, websocket.CloseStatus(c.closeErr()))
		})
	}
	for _, sample := range shared.FromPlayer.Wrong {
		t.Run(fmt.Sprintf("wrong: %s", sample.Name), func(t *testing.T) {
			raw := legacyClientFrame(sample.Text)
			c := dialRaw(t, url)
			require.NoError(t, c.conn.Write(t.Context(), websocket.MessageBinary, raw))
			c.isCutOff()
			expected := websocket.StatusPolicyViolation
			if len(raw) > 512 {
				expected = websocket.StatusMessageTooBig
			}
			assert.Equal(t, expected, websocket.CloseStatus(c.closeErr()))
		})
	}
}

func TestWrongConnectionsAreRefused(t *testing.T) {
	t.Parallel()
	t.Run("a message that is no text", func(t *testing.T) {
		t.Parallel()
		c := connect(t, newServer(t))
		require.NoError(t, c.conn.Write(t.Context(), websocket.MessageBinary, []byte(`{"type":"away"}`)))
		c.isCutOff()
	})
	t.Run("a message that is too big", func(t *testing.T) {
		t.Parallel()
		c := connect(t, newServer(t))
		cur := c.currentOwner()
		ackBytes, err := proto.Marshal(&meetv2.ClientFrame{
			Version: 2,
			Payload: &meetv2.ClientFrame_OwnerAck{OwnerAck: &meetv2.OwnerAck{Generation: cur.Generation, Sequence: cur.Sequence}},
		})
		require.NoError(t, err)
		padded := append([]byte(nil), ackBytes...)
		padLen := 512 - len(padded) - 4
		padded = protowire.AppendTag(padded, 100, protowire.BytesType)
		padded = protowire.AppendBytes(padded, make([]byte, padLen))
		require.Equal(t, 512, len(padded))
		require.NoError(t, c.conn.Write(t.Context(), websocket.MessageBinary, padded))
		res := c.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_SelectSlot{SelectSlot: &meetv2.SelectSlot{Slot: 0}} })
		require.Equal(t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)

		require.NoError(t, c.conn.Write(t.Context(), websocket.MessageBinary, make([]byte, 513)))
		c.isCutOff()
		assert.Equal(t, websocket.StatusMessageTooBig, websocket.CloseStatus(c.closeErr()))
	})
	t.Run("too many messages", func(t *testing.T) {
		t.Parallel()
		c := connect(t, newServer(t))
		cur := c.currentOwner()
		ackBytes, err := proto.Marshal(&meetv2.ClientFrame{
			Version: 2,
			Payload: &meetv2.ClientFrame_OwnerAck{OwnerAck: &meetv2.OwnerAck{Generation: cur.Generation, Sequence: cur.Sequence}},
		})
		require.NoError(t, err)
		for range 120 {
			if c.conn.Write(t.Context(), websocket.MessageBinary, ackBytes) != nil {
				break
			}
		}
		c.isCutOff()
		assert.Equal(t, websocket.StatusPolicyViolation, websocket.CloseStatus(c.closeErr()))
	})
	t.Run("a page of another site", func(t *testing.T) {
		t.Parallel()
		conn, response, err := websocket.Dial(t.Context(), newServer(t), &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {"https://example.com"}}})
		if err == nil {
			conn.CloseNow()
		}
		require.Error(t, err)
		assert.Equal(t, http.StatusForbidden, response.StatusCode)
	})
	t.Run("the page of the game is welcome", func(t *testing.T) {
		t.Parallel()
		url := newServer(t)
		conn, _, err := websocket.Dial(t.Context(), url, &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {url}}})
		require.NoError(t, err)
		conn.CloseNow()
	})
	t.Run("no connection of a browser", func(t *testing.T) {
		t.Parallel()
		response, err := http.Get(newServer(t))
		require.NoError(t, err)
		defer response.Body.Close()
		assert.Equal(t, http.StatusUpgradeRequired, response.StatusCode)
	})
}

func TestTheGameTakesOneHundredPlayers(t *testing.T) {
	t.Parallel()
	url := newServer(t)
	clients := make([]*client, 100)
	for i := range clients {
		clients[i] = connect(t, url)
	}

	_, response, err := websocket.Dial(t.Context(), url, nil)
	require.Error(t, err)
	assert.Equal(t, http.StatusServiceUnavailable, response.StatusCode)

	require.NoError(t, clients[0].conn.Close(websocket.StatusNormalClosure, ""))
	assert.Eventually(t, func() bool {
		conn, _, err := websocket.Dial(t.Context(), url, nil)
		if err != nil {
			return false
		}
		conn.CloseNow()
		return true
	}, SOON, 50*time.Millisecond)
}

type lockedWriter struct {
	mu *sync.Mutex
	w  io.Writer
}

func (l lockedWriter) Write(text []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.w.Write(text)
}

func TestTheLogHoldsNoMessage(t *testing.T) {
	t.Parallel()
	var written strings.Builder
	var mu sync.Mutex
	logger := zerolog.New(lockedWriter{mu: &mu, w: &written})
	h := meet.Handler()
	server := httptest.NewUnstartedServer(h)
	server.Config.BaseContext = func(net.Listener) context.Context { return logger.WithContext(context.Background()) }
	server.Start()
	defer func() {
		server.Close()
		if closer, ok := h.(io.Closer); ok {
			_ = closer.Close()
		}
	}()
	secretWords := "tell-nobody"

	c := connect(t, server.URL)
	require.NoError(t, c.conn.Write(t.Context(), websocket.MessageBinary, []byte(secretWords)))
	c.isCutOff()
	left := connect(t, server.URL)
	require.NoError(t, left.conn.Close(websocket.StatusNormalClosure, secretWords))
	left.isCutOff()

	mu.Lock()
	defer mu.Unlock()
	assert.NotContains(t, written.String(), secretWords)
}

func TestAFullRoomSendsTheNextGameToAnotherRoom(t *testing.T) {
	t.Parallel()
	clocks, url := newRoomServer(t, 2, 2)
	first := connect(t, url, openOptions{homeStop: "samgori", age: 8})
	second := connect(t, url, openOptions{homeStop: "samgori", age: 9})
	third := connect(t, url, openOptions{homeStop: "samgori", age: 10})

	first.enterCorridor(clocks)
	first.seesHere(0)
	second.enterCorridor(clocks)
	third.enterCorridor(clocks)

	assert.Equal(t, uint32(9), first.seesHere(1)[0].Character.Age)
	assert.Equal(t, uint32(8), second.seesHere(1)[0].Character.Age)
	third.seesHere(0)
}

func TestAnotherRoomHasItsOwnGameClock(t *testing.T) {
	t.Parallel()
	const firstSoloTimeMs, secondSoloTimeMs = 480_000, 900_000
	_, url := newRoomServer(t, 1, 2)
	first := connect(t, url, openOptions{soloTimeMs: firstSoloTimeMs})
	second := connect(t, url, openOptions{soloTimeMs: secondSoloTimeMs})

	assert.NotEqual(t, first.epoch(), second.epoch())
	assert.InDelta(t, float64(secondSoloTimeMs), second.currentOwner().GameTimeMs, 1)
	assert.InDelta(t, float64(firstSoloTimeMs), first.currentOwner().GameTimeMs, 1)
}

func TestANewGameJoinsTheFullestRoomWithAFreePlace(t *testing.T) {
	t.Parallel()
	clocks, url := newRoomServer(t, 3, 2)
	leaves := connect(t, url, openOptions{homeStop: "samgori", age: 8})
	second := connect(t, url, openOptions{homeStop: "samgori", age: 9})
	third := connect(t, url, openOptions{homeStop: "samgori", age: 10})
	alone := connect(t, url, openOptions{homeStop: "samgori", age: 11})
	leaves.enterCorridor(clocks)
	second.enterCorridor(clocks)
	third.enterCorridor(clocks)
	alone.enterCorridor(clocks)
	second.seesHere(2)
	alone.seesHere(0)

	require.NoError(t, leaves.conn.CloseNow())
	second.seesHere(1)
	passTheHold(clocks)
	newcomer := connect(t, url, openOptions{homeStop: "samgori", age: 12})
	newcomer.enterCorridor(clocks)

	ages := []uint32{}
	for _, peer := range newcomer.seesHere(2) {
		ages = append(ages, peer.Character.Age)
	}
	assert.ElementsMatch(t, []uint32{9, 10}, ages)
	alone.seesHere(0)
}

func TestADroppedPlayerComesBackIntoTheOwnRoom(t *testing.T) {
	t.Parallel()
	clocks, url := newRoomServer(t, 2, 2)
	drops := connect(t, url, openOptions{homeStop: "samgori", age: 8})
	stays := connect(t, url, openOptions{homeStop: "samgori", age: 9})
	drops.enterCorridor(clocks)
	stays.enterCorridor(clocks)
	stays.seesHere(1)
	credential := drops.credential()
	before := drops.currentOwner()

	require.NoError(t, drops.conn.CloseNow())
	stays.seesHere(0)
	newcomer := connect(t, url, openOptions{homeStop: "samgori", age: 10})
	newcomer.enterCorridor(clocks)
	newcomer.seesHere(0)

	back := resumeGame(t, url, credential)
	require.Equal(t, meetv2.OpenStatus_OPEN_STATUS_RESUMED, back.openStatus())
	assert.Equal(t, before.Place.Room, back.currentOwner().Place.Room)
	assert.Equal(t, uint32(9), back.seesHere(1)[0].Character.Age)
	assert.Equal(t, uint32(8), stays.seesHere(1)[0].Character.Age)
}

func TestAHeldPlaceIsRefusedToNewcomersUntilTheHoldEnds(t *testing.T) {
	t.Parallel()
	clocks, url := newRoomServer(t, 2, 1)
	drops := connect(t, url, openOptions{homeStop: "samgori"})
	stays := connect(t, url, openOptions{homeStop: "samgori"})
	drops.enterCorridor(clocks)
	stays.enterCorridor(clocks)
	stays.seesHere(1)
	credential := drops.credential()

	require.NoError(t, drops.conn.CloseNow())
	stays.seesHere(0)
	assert.Equal(t, meetv2.OpenStatus_OPEN_STATUS_FULL, startGame(t, url).openStatus(), "a newcomer during the hold")

	passTheHold(clocks)
	assert.Equal(t, meetv2.OpenStatus_OPEN_STATUS_CREATED, startGame(t, url).openStatus(), "a newcomer after the hold")
	assert.Equal(t, meetv2.OpenStatus_OPEN_STATUS_FULL, resumeGame(t, url, credential).openStatus(), "the dropped player after its place was taken")
}

func TestAFullServerRefusesANewGameAndKeepsThePlayersIn(t *testing.T) {
	t.Parallel()
	clocks, url := newRoomServer(t, 2, 2)
	first := connect(t, url, openOptions{homeStop: "samgori", age: 8})
	second := connect(t, url, openOptions{homeStop: "samgori", age: 9})
	connect(t, url, openOptions{homeStop: "isani"})
	connect(t, url, openOptions{homeStop: "isani"})
	first.enterCorridor(clocks)
	second.enterCorridor(clocks)
	first.seesHere(1)

	refused := startGame(t, url, openOptions{homeStop: "samgori"})
	assert.Equal(t, meetv2.OpenStatus_OPEN_STATUS_FULL, refused.openStatus())
	assert.Nil(t, refused.currentOwner())

	res := first.intent(func(i *meetv2.GameplayIntent) { i.Body = &meetv2.GameplayIntent_Move{Move: &meetv2.Move{Direction: 0}} })
	assert.Equal(t, meetv2.IntentStatus_INTENT_STATUS_APPLIED, res.Status)
	assert.Equal(t, uint32(8), second.seesHere(1)[0].Character.Age)
	assert.Equal(t, uint32(9), first.seesHere(1)[0].Character.Age)
	assert.NoError(t, first.closeErr())
	assert.NoError(t, second.closeErr())
}

func TestTheOnlineListShowsOnlyTheOwnRoom(t *testing.T) {
	t.Parallel()
	_, url := newRoomServer(t, 1, 2)
	mine := connect(t, url)
	other := connect(t, url)
	other.name("Dato")
	other.roster(1)

	mine.name("Nika")
	assert.Equal(t, []string{"Nika"}, mine.roster(2))
	assert.Equal(t, []string{"Dato"}, other.roster(3))
}

func TestAReloadInAFullRoomKeepsTheGame(t *testing.T) {
	t.Parallel()
	_, url := newRoomServer(t, 1, 1)
	first := connect(t, url, openOptions{age: 8})

	reloaded := resumeGame(t, url, first.credential())

	require.Equal(t, meetv2.OpenStatus_OPEN_STATUS_RESUMED, reloaded.openStatus())
	assert.Equal(t, uint32(8), reloaded.currentOwner().Profile.Age)
	assert.Equal(t, meetv2.OpenStatus_OPEN_STATUS_FULL, startGame(t, url).openStatus(), "a newcomer while the reloaded game holds the room")
}

func TestRoomsTakeOneHundredConnections(t *testing.T) {
	t.Parallel()
	_, url := newRoomServer(t, 8, 12)
	clients := make([]*client, 100)
	for i := range clients {
		clients[i] = dialRaw(t, url)
	}

	_, response, err := websocket.Dial(t.Context(), url, nil)
	require.Error(t, err)
	assert.Equal(t, http.StatusServiceUnavailable, response.StatusCode)

	require.NoError(t, clients[0].conn.Close(websocket.StatusNormalClosure, ""))
	assert.Eventually(t, func() bool {
		conn, _, err := websocket.Dial(t.Context(), url, nil)
		if err != nil {
			return false
		}
		conn.CloseNow()
		return true
	}, SOON, 50*time.Millisecond)
}

// regression: dropped games alone kept every room full, so newcomers were refused with no live player.
func TestDroppedGamesAloneNeverFillARoom(t *testing.T) {
	t.Parallel()
	_, url := newRoomServer(t, 2, 1)
	first := connect(t, url)
	second := connect(t, url)

	require.NoError(t, first.conn.CloseNow())
	require.NoError(t, second.conn.CloseNow())

	deadline := time.Now().Add(SOON)
	status := startGame(t, url).openStatus()
	for status != meetv2.OpenStatus_OPEN_STATUS_CREATED && time.Now().Before(deadline) {
		time.Sleep(50 * time.Millisecond)
		status = startGame(t, url).openStatus()
	}
	assert.Equal(t, meetv2.OpenStatus_OPEN_STATUS_CREATED, status, "a newcomer gets a place that only dropped games hold")
}

// regression: a connection whose game moved to another connection opened a second game past the room size.
func TestAConnectionOpensNoSecondGame(t *testing.T) {
	t.Parallel()
	_, url := newRoomServer(t, 1, 1)
	first := connect(t, url, openOptions{age: 8})
	require.Equal(t, meetv2.OpenStatus_OPEN_STATUS_RESUMED, resumeGame(t, url, first.credential()).openStatus())

	nonce := make([]byte, 32)
	_, err := rand.Read(nonce)
	require.NoError(t, err)
	belt := meetv2.Belt_BELT_WHITE
	first.writeFrame(&meetv2.ClientFrame{Version: 2, Payload: &meetv2.ClientFrame_OpenGame{OpenGame: &meetv2.OpenGame{
		Request: &meetv2.OpenGame_Create{Create: &meetv2.CreateGame{
			SoloTimeMs: 480000,
			Profile:    &meetv2.GameplayProfile{Gender: meetv2.Gender_GENDER_GIRL, Age: 9, Kimono: "black", Belt: &belt, HomeStop: "varketili", Floor: 1},
			Inventory:  &meetv2.InventorySeed{},
			StartNonce: nonce,
		}},
	}}})

	first.isCutOff()
	first.mu.Lock()
	defer first.mu.Unlock()
	created := 0
	for _, f := range first.seen {
		if result := f.GetOpenResult(); result != nil && result.Status == meetv2.OpenStatus_OPEN_STATUS_CREATED {
			created++
		}
	}
	assert.Equal(t, 1, created)
}

func newConnServer(t *testing.T, size, rooms int) (*roomClocks, string) {
	t.Helper()
	clocks := &roomClocks{now: time.Unix(1_800_000_000, 0)}
	h := meet.HandlerWithOptions(meet.HandlerOptions{NewRoom: clocks.newRoom, RoomSize: size, Rooms: rooms, IntentCodecs: meet.CoreIntentCodecs()})
	game, ok := h.(meet.IConnServer)
	require.True(t, ok, "the gameplay handler serves connections of another transport")
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		release, admitted := game.Admit()
		if !admitted {
			http.Error(w, "game capacity reached", http.StatusServiceUnavailable)
			return
		}
		defer release()
		conn, err := websocket.Accept(w, request, nil)
		if err != nil {
			return
		}
		defer conn.CloseNow()
		game.ServeConn(request.Context(), conn)
	}))
	t.Cleanup(func() {
		server.Close()
		if closer, ok := h.(io.Closer); ok {
			_ = closer.Close()
		}
	})
	return clocks, server.URL
}

func TestPlayersOfTheConnectionLoopInTheSamePlaceSeeEachOther(t *testing.T) {
	t.Parallel()
	clocks, url := newConnServer(t, 8, 12)
	first := connect(t, url, openOptions{homeStop: "samgori", age: 8})
	second := connect(t, url, openOptions{homeStop: "samgori", age: 9})

	first.enterCorridor(clocks)
	second.enterCorridor(clocks)

	assert.Equal(t, uint32(8), second.seesPlayers(1)[0].Character.Age)
	assert.Equal(t, uint32(9), first.seesPlayers(1)[0].Character.Age)
}
