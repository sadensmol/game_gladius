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
	joined bool
	name string
	rosters chan rosterRequestMessage
	sequence uint64
	sessionChanged chan struct{}
	// empty while the player is in no place where players meet
	place     string
	entry     entryNumber
	character character
	gaveFive  time.Time
	peers     map[playerID]bool

	// holds one sign that the players in the place are not the ones it was told last
	changed chan struct{}
	fives   chan takeFiveMessage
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
	now func() time.Time
	epoch string
	gameMs float64
	anchor time.Time
	shared bool
}

// join returns false when the game is full
func (h *hub) join() (*player, bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.players) >= maxPlayers {
		return nil, false
	}
	h.lastID++
	p := &player{id: h.lastID, changed: make(chan struct{}, 1), fives: make(chan takeFiveMessage, waitingFives), sessionChanged: make(chan struct{}, 1), rosters: make(chan rosterRequestMessage, 1)}
	h.players[p.id] = p
	return p, true
}

func (h *hub) leave(p *player) {
	h.mu.Lock()
	defer h.mu.Unlock()
	current := h.timeMs()
	delete(h.players, p.id)
	if p.joined {
		count := h.joined()
		if count < 2 { h.gameMs = current; h.shared = false }
		if count == 0 { h.epoch = "" }
		for _, member := range h.players { if member.joined { select { case member.sessionChanged <- struct{}{}: default: } } }
	}
	h.matchPeers(p.place)
}

func (h *hub) count() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.players)
}

func (h *hub) here(p *player, message hereMessage) {
	if !publicPlace(message.Place) {
		h.away(p)
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if p.place == message.Place && p.entry == message.Entry && p.character == message.character {
		return
	}
	if p.entry != message.Entry {
		p.wake()
	}
	p.entry = message.Entry
	p.character = message.character
	if p.place != message.Place {
		previous := p.place
		p.place = message.Place
		h.matchPeers(previous)
		h.matchPeers(message.Place)
		return
	}
	h.wakeOthers(p)
}

func (h *hub) away(p *player) {
	h.mu.Lock()
	defer h.mu.Unlock()
	previous := p.place
	p.place = ""
	p.peers = nil
	h.matchPeers(previous)
	p.wake()
}

func (h *hub) giveFive(p *player, to playerID) {
	h.mu.Lock()
	defer h.mu.Unlock()
	other, ok := h.players[to]
	now := time.Now()
	if !ok || !areTogether(p, other) || !p.peers[to] || !other.peers[p.id] ||
		!p.character.canHighFive() || !other.character.canHighFive() || now.Sub(p.gaveFive) < fiveInterval {
		return
	}
	p.gaveFive = now
	select {
	case other.fives <- takeFiveMessage{Type: "five", Entry: other.entry, From: p.id}:
	default:
	}
}

func (h *hub) others(p *player) playersMessage {
	h.mu.Lock()
	defer h.mu.Unlock()
	others := []otherPlayer{}
	for _, other := range h.players {
		if p.peers[other.id] {
			others = append(others, otherPlayer{ID: other.id, character: other.character})
		}
	}
	// the same ones each time
	slices.SortFunc(others, func(a, b otherPlayer) int { return cmp.Compare(a.ID, b.ID) })
	return playersMessage{Type: "players", Entry: p.entry, Players: others, canFive: p.character.canHighFive()}
}

func (h *hub) matchPeers(place string) {
	if place == "" {
		return
	}
	members := []*player{}
	for _, p := range h.players {
		if p.place == place {
			members = append(members, p)
		}
	}
	slices.SortFunc(members, func(a, b *player) int { return cmp.Compare(a.id, b.id) })
	for i, p := range members {
		p.peers = map[playerID]bool{}
		for j, other := range members {
			if i == j {
				continue
			}
			distance := max(i, j) - min(i, j)
			// an odd ring leaves one member with six peers to keep every edge reciprocal.
			if len(members) <= maxOthers+1 || distance <= 3 || distance >= len(members)-3 ||
				(distance == len(members)/2 && (len(members)%2 == 0 || i > 0 && j > 0)) {
				p.peers[other.id] = true
			}
		}
		p.wake()
	}
}

// wakeOthers needs the lock
func (h *hub) wakeOthers(p *player) {
	for _, other := range h.players {
		if p.peers[other.id] {
			other.wake()
		}
	}
}

func areTogether(p, other *player) bool {
	return p != other && p.place != "" && p.place == other.place
}
