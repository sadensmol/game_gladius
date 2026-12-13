package meet_test

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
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

	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/meet/meetv1"
	"google.golang.org/protobuf/proto"
)

const (
	SOON = 5 * time.Second
	// long enough for a message that must not come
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

func newServer(t *testing.T) string {
	t.Helper()
	server := httptest.NewServer(meet.Handler())
	t.Cleanup(server.Close)
	return server.URL
}

type client struct {
	t    *testing.T
	conn *websocket.Conn
	// closed at the end of the connection
	messages chan wireMessage
	end      error
}

func connect(t *testing.T, url string) *client {
	t.Helper()
	conn, _, err := websocket.Dial(t.Context(), url, nil)
	require.NoError(t, err)
	t.Cleanup(func() { conn.CloseNow() })
	c := &client{t: t, conn: conn, messages: make(chan wireMessage, 1000)}
	joined, err := proto.Marshal(&meetv1.ClientFrame{Version: 1, Payload: &meetv1.ClientFrame_Join{Join: &meetv1.Join{SoloTimeMs: proto.Float64(480000)}}})
	require.NoError(t, err)
	require.NoError(t, conn.Write(t.Context(), websocket.MessageBinary, joined))
	go func() {
		defer close(c.messages)
		for {
			kind, text, err := conn.Read(context.Background())
			if err != nil {
				c.end = err
				return
			}
			var frame meetv1.ServerFrame
			if err := proto.Unmarshal(text, &frame); err != nil {
				c.end = fmt.Errorf("cannot read binary frame: %w", err)
				return
			}
			if kind != websocket.MessageBinary { c.end = fmt.Errorf("received a nonbinary frame"); return }
			message, visible := legacyServerFrame(&frame)
			if !visible { continue }
			c.messages <- message
		}
	}()
	return c
}

func (c *client) send(text string) {
	c.t.Helper()
	require.NoError(c.t, c.conn.Write(c.t.Context(), websocket.MessageBinary, legacyClientFrame(text)))
}

func (c *client) here(place string, x float64) {
	c.t.Helper()
	c.send(fmt.Sprintf(`{"type":"here","place":"%s","x":%g,"pose":"stand","gender":"girl","age":8,"kimono":"black"}`, place, x))
}

// next skips the messages before the one that is right
func (c *client) next(isRight func(wireMessage) bool) wireMessage {
	c.t.Helper()
	deadline := time.After(SOON)
	for {
		select {
		case message, ok := <-c.messages:
			if !ok {
				require.NoError(c.t, c.end, "the connection ended")
			}
			if isRight(message) {
				return message
			}
		case <-deadline:
			require.Fail(c.t, "the message did not come")
		}
	}
}

func (c *client) seesPlayers(count int) []wirePlayer {
	c.t.Helper()
	return c.next(func(m wireMessage) bool { return m.Type == "players" && len(m.Players) == count }).Players
}

func (c *client) getsNothing() {
	c.t.Helper()
	select {
	case message, ok := <-c.messages:
		require.Fail(c.t, "a message came", "%+v, connected: %t", message, ok)
	case <-time.After(QUIET):
	}
}

func (c *client) isCutOff() {
	c.t.Helper()
	deadline := time.After(SOON)
	for {
		select {
		case _, ok := <-c.messages:
			if !ok {
				return
			}
		case <-deadline:
			require.Fail(c.t, "the connection did not end")
		}
	}
}

func TestPlayersInTheSamePlaceSeeEachOther(t *testing.T) {
	t.Parallel()
	url := newServer(t)
	first, second, third := connect(t, url), connect(t, url), connect(t, url)

	first.here("samgori", 0.25)
	first.seesPlayers(0)
	second.here("samgori", 0.5)
	third.here("isani", 0.75)

	seen := second.seesPlayers(1)[0]
	assert.Equal(t, wirePlayer{ID: seen.ID, X: 0.25, Pose: "stand", Gender: "girl", Age: 8, Kimono: "black"}, seen)
	assert.Equal(t, 0.5, first.seesPlayers(1)[0].X)
	third.seesPlayers(0)

	first.here("samgori", 0.3)
	second.next(func(m wireMessage) bool { return len(m.Players) == 1 && m.Players[0].X == 0.3 })
	third.getsNothing()
}

func TestAPlayerThatGoesIsGone(t *testing.T) {
	t.Parallel()
	cases := map[string]func(c *client){
		"to another place":   func(c *client) { c.here("isani", 0.5) },
		"away":               func(c *client) { c.send(`{"type":"away"}`) },
		"with its goodbye":   func(c *client) { require.NoError(c.t, c.conn.Close(websocket.StatusNormalClosure, "")) },
		"without a goodbye":  func(c *client) { require.NoError(c.t, c.conn.CloseNow()) },
		"after a wrong text": func(c *client) { c.send(`{"type":"chat","text":"hi"}`) },
	}
	for name, leave := range cases {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			url := newServer(t)
			stays, goes := connect(t, url), connect(t, url)
			stays.here("samgori", 0.5)
			goes.here("samgori", 0.5)
			stays.seesPlayers(1)

			leave(goes)

			stays.seesPlayers(0)
		})
	}
}

func TestAnUnchangedPlayerIsNotToldAgain(t *testing.T) {
	t.Parallel()
	url := newServer(t)
	first, second := connect(t, url), connect(t, url)
	first.here("samgori", 0.5)
	first.seesPlayers(0)
	second.here("samgori", 0.5)
	first.seesPlayers(1)

	second.here("samgori", 0.5)

	first.getsNothing()
}

func TestSnapshotsUseTheCurrentPlaceEntry(t *testing.T) {
	t.Parallel()
	c := connect(t, newServer(t))
	c.here("samgori", 0.5)
	assert.Zero(t, c.next(func(m wireMessage) bool { return m.Type == "players" }).Entry)
	for _, entry := range []uint64{1, 2, 9007199254740991} {
		c.send(fmt.Sprintf(`{"type":"here","entry":%d,"place":"samgori","x":0.5,"pose":"stand","gender":"girl","age":8,"kimono":"black"}`, entry))
		message := c.next(func(m wireMessage) bool { return m.Type == "players" && m.Entry == entry })
		assert.Empty(t, message.Players)
	}
}

func TestPushUpProgressPausesAndResumes(t *testing.T) {
	t.Parallel()
	url := newServer(t)
	watches, moves := connect(t, url), connect(t, url)
	watches.here("club", 0.25)
	watches.seesPlayers(0)
	moves.here("club", 0.5)
	watches.seesPlayers(1)
	for _, progress := range []int{300, 0, 150} {
		moves.send(fmt.Sprintf(`{"type":"here","entry":2,"place":"club","x":0.5,"pose":"pushUp","pushUpMs":%d,"gender":"girl","age":8,"kimono":"black"}`, progress))
		message := watches.next(func(m wireMessage) bool {
			return len(m.Players) == 1 && m.Players[0].Pose == "pushUp" && m.Players[0].PushUpMs == progress
		})
		assert.Zero(t, message.Entry)
	}
	moves.here("club", 0.5)
	watches.next(func(m wireMessage) bool {
		return len(m.Players) == 1 && m.Players[0].Pose == "stand" && m.Players[0].PushUpMs == 0
	})
	watches.getsNothing()
}

func TestAFastPlayerIsToldAtMostTenTimesASecond(t *testing.T) {
	t.Parallel()
	url := newServer(t)
	watches, runs := connect(t, url), connect(t, url)
	watches.here("samgori", 0.5)
	watches.seesPlayers(0)

	start := time.Now()
	for step := range 60 {
		runs.here("samgori", float64(step)/100)
		time.Sleep(5 * time.Millisecond)
	}
	told := 0
	watches.next(func(m wireMessage) bool {
		told++
		return len(m.Players) == 1 && m.Players[0].X == 0.59
	})

	assert.LessOrEqual(t, told, 2+int(time.Since(start)/(100*time.Millisecond)))
}

func TestAPlaceShowsSevenOthers(t *testing.T) {
	t.Parallel()
	url := newServer(t)
	clients := make([]*client, 9)
	var last []wirePlayer
	for i := range clients {
		clients[i] = connect(t, url)
		clients[i].here("club", 0.5)
		last = clients[i].seesPlayers(min(i, 7))
	}

	clients[0].here("club", 0.75)
	moved := clients[8].next(func(m wireMessage) bool { return m.Players[0].X == 0.75 })
	assert.Len(t, moved.Players, 7)
	for i := range last {
		assert.Equal(t, last[i].ID, moved.Players[i].ID)
	}
}

func TestNinePlayersHaveReciprocalHighFivePeers(t *testing.T) {
	t.Parallel()
	url := newServer(t)
	clients := make([]*client, 9)
	latest := make([][]wirePlayer, len(clients))
	for i := range clients {
		clients[i] = connect(t, url)
		clients[i].here("club", float64(i)/10)
	}

	require.EventuallyWithT(t, func(check *assert.CollectT) {
		for i, c := range clients {
			for draining := true; draining; {
				select {
				case message := <-c.messages:
					if message.Type == "players" {
						latest[i] = message.Players
					}
				default:
					draining = false
				}
			}
		}
		for i, peers := range latest {
			require.GreaterOrEqual(check, len(peers), 6)
			require.LessOrEqual(check, len(peers), 7)
			for _, peer := range peers {
				other := int(peer.X*10 + 0.5)
				reciprocal := false
				for _, back := range latest[other] {
					if back.X == float64(i)/10 {
						reciprocal = true
					}
				}
				assert.True(check, reciprocal, "player %d sees player %d, but not conversely", i+1, other+1)
			}
		}
	}, SOON, 20*time.Millisecond)

	giver := clients[8]
	target := latest[8][0]
	takerIndex := int(target.X*10 + 0.5)
	var giverID int64
	for _, peer := range latest[takerIndex] {
		if peer.X == 0.8 {
			giverID = peer.ID
		}
	}
	require.Positive(t, giverID)
	giver.send(fmt.Sprintf(`{"type":"five","to":%d}`, target.ID))
	assert.Equal(t, giverID, clients[takerIndex].next(func(m wireMessage) bool { return m.Type == "five" }).From)
	clients[takerIndex].send(fmt.Sprintf(`{"type":"five","to":%d}`, giverID))
	assert.Equal(t, target.ID, giver.next(func(m wireMessage) bool { return m.Type == "five" }).From)
}

func TestAHighFiveFollowsItsVisibilitySnapshot(t *testing.T) {
	t.Parallel()
	url := newServer(t)
	takes, gives := connect(t, url), connect(t, url)
	takes.here("club", 0.25)
	takes.seesPlayers(0)
	gives.here("club", 0.5)
	target := gives.seesPlayers(1)[0]
	gives.send(fmt.Sprintf(`{"type":"five","to":%d}`, target.ID))
	var visible []wirePlayer
	five := takes.next(func(m wireMessage) bool {
		if m.Type == "players" {
			visible = m.Players
		}
		return m.Type == "five"
	})
	ids := make([]int64, 0, len(visible))
	for _, peer := range visible {
		ids = append(ids, peer.ID)
	}
	assert.Contains(t, ids, five.From)
}

func TestBusyPlayersCannotGiveOrTakeAHighFive(t *testing.T) {
	t.Parallel()
	url := newServer(t)
	idle, busy := connect(t, url), connect(t, url)
	idle.here("club", 0.25)
	idle.seesPlayers(0)
	busy.here("club", 0.5)
	busyID := idle.seesPlayers(1)[0].ID
	idleID := busy.seesPlayers(1)[0].ID
	for _, state := range []struct {
		pose string
		busy bool
	}{{pose: "pushUp"}, {pose: "stand", busy: true}} {
		busy.send(fmt.Sprintf(`{"type":"here","place":"club","x":0.5,"pose":"%s","busy":%t,"gender":"girl","age":8,"kimono":"black"}`, state.pose, state.busy))
		idle.next(func(m wireMessage) bool {
			return len(m.Players) == 1 && m.Players[0].Pose == state.pose && m.Players[0].Busy == state.busy
		})
		idle.send(fmt.Sprintf(`{"type":"five","to":%d}`, busyID))
		busy.send(fmt.Sprintf(`{"type":"five","to":%d}`, idleID))
		for _, c := range []*client{idle, busy} {
			quiet := time.NewTimer(QUIET)
			for waiting := true; waiting; {
				select {
				case message, open := <-c.messages:
					require.True(t, open, "the eligible-state connection stays open")
					assert.NotEqual(t, "five", message.Type, "both participants must be eligible")
				case <-quiet.C:
					waiting = false
				}
			}
		}
	}
	busy.here("club", 0.5)
	idle.next(func(m wireMessage) bool { return len(m.Players) == 1 && m.Players[0].Pose == "stand" })
	idle.send(fmt.Sprintf(`{"type":"five","to":%d}`, busyID))
	assert.Equal(t, idleID, busy.next(func(m wireMessage) bool { return m.Type == "five" }).From)
}

func TestAHighFive(t *testing.T) {
	t.Parallel()
	url := newServer(t)
	gives, takes, far := connect(t, url), connect(t, url), connect(t, url)
	gives.here("samgori", 0.5)
	gives.seesPlayers(0)
	takes.here("samgori", 0.5)
	far.here("isani", 0.5)
	takesID := gives.seesPlayers(1)[0].ID
	givesID := takes.seesPlayers(1)[0].ID
	isFive := func(m wireMessage) bool { return m.Type == "five" }

	for range 3 {
		gives.send(fmt.Sprintf(`{"type":"five","to":%d}`, takesID))
	}

	assert.Equal(t, givesID, takes.next(isFive).From)
	takes.getsNothing()

	far.seesPlayers(0)
	far.send(fmt.Sprintf(`{"type":"five","to":%d}`, takesID))
	takes.getsNothing()

	time.Sleep(time.Second)
	gives.send(fmt.Sprintf(`{"type":"five","to":%d}`, takesID))
	assert.Equal(t, givesID, takes.next(isFive).From)
	gives.getsNothing()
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
			c := connect(t, url)
			c.send(string(sample.Message))
			// the connection is still there
			c.here("a-place-of-its-own", 0.5)
			c.seesPlayers(0)
		})
	}
	for _, sample := range shared.FromPlayer.Wrong {
		t.Run(fmt.Sprintf("wrong: %s", sample.Name), func(t *testing.T) {
			c := connect(t, url)
			c.send(sample.Text)
			if sample.Name == "a name" || sample.Name == "a text in the high five" {
				c.here("a-place-of-its-own", 0.5)
				c.seesPlayers(0)
			} else { c.isCutOff() }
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
		// a right message, as long as the server allows
		c.send(fmt.Sprintf("%-512s", `{"type":"away"}`))
		c.here("samgori", 0.5)
		c.seesPlayers(0)

		c.send(fmt.Sprintf("%-513s", `{"type":"away"}`))

		c.isCutOff()
		assert.Equal(t, websocket.StatusMessageTooBig, websocket.CloseStatus(c.end))
	})
	t.Run("too many messages", func(t *testing.T) {
		t.Parallel()
		c := connect(t, newServer(t))
		for range 100 {
			c.send(`{"type":"away"}`)
		}
		c.isCutOff()
		assert.Equal(t, websocket.StatusPolicyViolation, websocket.CloseStatus(c.end))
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
	server := httptest.NewUnstartedServer(meet.Handler())
	server.Config.BaseContext = func(net.Listener) context.Context { return logger.WithContext(context.Background()) }
	server.Start()
	defer server.Close()
	secretWords := "tell-nobody"

	c := connect(t, server.URL)
	c.here(secretWords, 0.5)
	c.seesPlayers(0)
	c.send(fmt.Sprintf(`{"type":"here","%s":"%s"}`, secretWords, secretWords))
	c.isCutOff()
	left := connect(t, server.URL)
	require.NoError(t, left.conn.Close(websocket.StatusNormalClosure, secretWords))

	assert.Eventually(t, func() bool {
		mu.Lock()
		defer mu.Unlock()
		return strings.Count(written.String(), "a player left") == 2
	}, SOON, 50*time.Millisecond)
	mu.Lock()
	defer mu.Unlock()
	assert.NotContains(t, written.String(), secretWords)
}
