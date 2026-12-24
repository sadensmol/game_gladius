package edge

import (
	"sync"
	"time"
)

// Links keeps the edge connections by the id that the runtime knows them by. A connection keeps its admission until
// the game has let it go and its socket reported the close, so a socket that still holds queued output never frees a
// place for a new one; a socket that never reports the close frees it after the grace time.
type Links struct {
	mu    sync.Mutex
	links map[int]*link
	next  int
	grace time.Duration
	after func(time.Duration, func())
}

type link struct {
	conn    *Conn
	release func()
	served  bool
	dropped bool
}

// NewLinks makes the links; after runs a function once the grace time has passed, as time.AfterFunc does.
func NewLinks(grace time.Duration, after func(time.Duration, func())) *Links {
	return &Links{links: map[int]*link{}, grace: grace, after: after}
}

// Add keeps a new connection with the release of its admission and returns its id; ids start at 1.
func (l *Links) Add(conn *Conn, release func()) int {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.next++
	l.links[l.next] = &link{conn: conn, release: release}
	return l.next
}

// Find gives the connection that still takes frames; an ended one gets none.
func (l *Links) Find(id int) *Conn {
	l.mu.Lock()
	defer l.mu.Unlock()
	if k := l.links[id]; k != nil && !k.served && !k.dropped {
		return k.conn
	}
	return nil
}

// Served tells that the game has let the connection go; its admission is freed once the socket is gone too, or after
// the grace time.
func (l *Links) Served(id int) {
	l.mu.Lock()
	k := l.links[id]
	if k != nil {
		k.served = true
	}
	dropped := k != nil && k.dropped
	l.mu.Unlock()
	if dropped {
		l.forget(id)
		return
	}
	l.after(l.grace, func() { l.forget(id) })
}

// Drop ends the connection of a closed socket and frees its admission once the game has let it go.
func (l *Links) Drop(id int) {
	l.mu.Lock()
	k := l.links[id]
	if k != nil {
		k.dropped = true
	}
	served := k != nil && k.served
	l.mu.Unlock()
	if k == nil {
		return
	}
	k.conn.Drop()
	if served {
		l.forget(id)
	}
}

func (l *Links) forget(id int) {
	l.mu.Lock()
	k := l.links[id]
	delete(l.links, id)
	l.mu.Unlock()
	if k != nil {
		k.release()
	}
}
