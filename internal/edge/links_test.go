package edge_test

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/sadensmol/game_gladius/internal/edge"
)

const grace = 10 * time.Second

// timers holds the grace timers of the links, so a test fires them when it wants.
type timers struct {
	mu    sync.Mutex
	waits []time.Duration
	funcs []func()
}

func (tm *timers) after(d time.Duration, f func()) {
	tm.mu.Lock()
	defer tm.mu.Unlock()
	tm.waits = append(tm.waits, d)
	tm.funcs = append(tm.funcs, f)
}

func (tm *timers) fire() {
	tm.mu.Lock()
	funcs := tm.funcs
	tm.funcs = nil
	tm.mu.Unlock()
	for _, f := range funcs {
		f()
	}
}

// admission counts the releases of one admitted connection.
type admission struct {
	mu       sync.Mutex
	released int
}

func (a *admission) release() {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.released++
}

func (a *admission) count() int {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.released
}

func newLink() *edge.Conn {
	return edge.NewConn(func([]byte) error { return nil }, func(websocket.StatusCode, string) {})
}

// regression: a link freed its admission while its socket still held output, or freed it twice and let in more players than the game takes.
func TestALinkFreesItsAdmissionOnceTheGameAndTheSocketAreDone(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name   string
		first  func(*edge.Links, int)
		second func(*edge.Links, int)
	}{
		{name: "the game ends first", first: (*edge.Links).Served, second: (*edge.Links).Drop},
		{name: "the socket closes first", first: (*edge.Links).Drop, second: (*edge.Links).Served},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			tm := &timers{}
			links := edge.NewLinks(grace, tm.after)
			adm := &admission{}
			id := links.Add(newLink(), adm.release)

			tc.first(links, id)
			require.Zero(t, adm.count(), "one side still holds the connection")
			tc.second(links, id)
			require.Equal(t, 1, adm.count(), "the game and the socket are done")
			tc.second(links, id)
			tm.fire()

			assert.Equal(t, 1, adm.count(), "a repeated end or the grace timer frees nothing more")
		})
	}
}

// regression: a socket that never reports the close kept its admission for good, or lost it before the grace time.
func TestALinkWhoseSocketNeverClosesFreesItsAdmissionAfterTheGrace(t *testing.T) {
	t.Parallel()
	tm := &timers{}
	links := edge.NewLinks(grace, tm.after)
	adm := &admission{}
	id := links.Add(newLink(), adm.release)

	links.Served(id)
	require.Zero(t, adm.count(), "the socket may still hold output")
	require.Equal(t, []time.Duration{grace}, tm.waits, "one grace timer of the grace time")
	tm.fire()
	require.Equal(t, 1, adm.count(), "the grace time is over")
	links.Drop(id)

	assert.Equal(t, 1, adm.count(), "a late close frees nothing more")
}

// regression: frames of an ended or unknown link reached a connection, or the end of one link touched another.
func TestAnEndedLinkTakesNoFrames(t *testing.T) {
	t.Parallel()
	tm := &timers{}
	links := edge.NewLinks(grace, tm.after)
	first, second, third := newLink(), newLink(), newLink()
	firstAdm, secondAdm, thirdAdm := &admission{}, &admission{}, &admission{}
	firstID := links.Add(first, firstAdm.release)
	secondID := links.Add(second, secondAdm.release)
	thirdID := links.Add(third, thirdAdm.release)
	require.Len(t, map[int]bool{firstID: true, secondID: true, thirdID: true}, 3, "each link has its own id")
	require.Same(t, first, links.Find(firstID), "a live link takes frames")

	links.Drop(firstID)
	links.Served(secondID)
	links.Drop(firstID + secondID + thirdID)

	assert.Nil(t, links.Find(firstID), "a dropped link takes no frames")
	assert.Nil(t, links.Find(secondID), "a served link takes no frames")
	assert.Nil(t, links.Find(firstID+secondID+thirdID), "an unknown id takes no frames")
	assert.Same(t, third, links.Find(thirdID), "the other links still take frames")
	ctx, cancel := context.WithTimeout(context.Background(), SOON)
	defer cancel()
	_, _, err := first.Read(ctx)
	require.Error(t, err, "the game learns that the dropped socket is gone")
	assert.NotErrorIs(t, err, context.DeadlineExceeded, "the read ends on the drop, not on the wait")
	assert.Zero(t, thirdAdm.count(), "the end of other links keeps this admission")
}
