package meet

import (
	"cmp"
	"slices"
	"sync"
	"time"
)

const (
	maxPlayers   = 100
	maxOthers    = 7
	fiveInterval = time.Second
	waitingFives = 8
)

// player is one connection. The hub guards its place, its character and the time of its last high five.
type player struct {
	id playerID
	// empty while the player is in no place where players meet
	place     string
	character character
	gaveFive  time.Time

	// holds one sign that the players in the place are not the ones it was told last
	changed chan struct{}
	fives   chan playerID
}

func (p *player) wake() {
	select {
	case p.changed <- struct{}{}:
	default:
	}
}

// hub knows who is where, only as long as the connections are open
type hub struct {
	mu      sync.Mutex
	lastID  playerID
	players map[playerID]*player
}

// join returns false when the game is full
func (h *hub) join() (*player, bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.players) >= maxPlayers {
		return nil, false
	}
	h.lastID++
	p := &player{id: h.lastID, changed: make(chan struct{}, 1), fives: make(chan playerID, waitingFives)}
	h.players[p.id] = p
	return p, true
}

func (h *hub) leave(p *player) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.players, p.id)
	h.wakeOthers(p)
}

func (h *hub) count() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.players)
}

func (h *hub) here(p *player, place string, look character) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if p.place == place && p.character == look {
		return
	}
	p.character = look
	if p.place != place {
		h.wakeOthers(p)
		p.place = place
		p.wake()
	}
	h.wakeOthers(p)
}

func (h *hub) away(p *player) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.wakeOthers(p)
	p.place = ""
}

func (h *hub) giveFive(p *player, to playerID) {
	h.mu.Lock()
	defer h.mu.Unlock()
	other, ok := h.players[to]
	now := time.Now()
	if !ok || !areTogether(p, other) || now.Sub(p.gaveFive) < fiveInterval {
		return
	}
	p.gaveFive = now
	select {
	case other.fives <- p.id:
	default:
	}
}

func (h *hub) others(p *player) []otherPlayer {
	h.mu.Lock()
	defer h.mu.Unlock()
	others := []otherPlayer{}
	for _, other := range h.players {
		if areTogether(p, other) {
			others = append(others, otherPlayer{ID: other.id, character: other.character})
		}
	}
	// the same ones each time
	slices.SortFunc(others, func(a, b otherPlayer) int { return cmp.Compare(a.ID, b.ID) })
	return others[:min(len(others), maxOthers)]
}

// wakeOthers needs the lock
func (h *hub) wakeOthers(p *player) {
	for _, other := range h.players {
		if areTogether(p, other) {
			other.wake()
		}
	}
}

func areTogether(p, other *player) bool {
	return p != other && p.place != "" && p.place == other.place
}
