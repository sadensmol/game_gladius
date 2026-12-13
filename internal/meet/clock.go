package meet

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"time"

	"github.com/sadensmol/game_gladius/internal/meet/meetv1"
	"google.golang.org/protobuf/proto"
)

func (h *hub) joined() int {
	count := 0
	for _, p := range h.players { if p.joined { count++ } }
	return count
}

func (h *hub) timeMs() float64 {
	if !h.shared { return h.gameMs }
	return min(float64(1<<53-1), h.gameMs + float64(max(0, h.now().Sub(h.anchor)))/float64(time.Millisecond)/3)
}

func (h *hub) register(p *player, value joinMessage) error {
	h.mu.Lock()
	defer h.mu.Unlock()
	if p.joined { return errWrongMessage }
	count := h.joined()
	if count == 0 {
		var bytes [16]byte
		if _, err := rand.Read(bytes[:]); err != nil { return fmt.Errorf("cannot create a session epoch: %w", err) }
		h.epoch = hex.EncodeToString(bytes[:])
		h.gameMs = value.Time
	}
	if count == 1 { h.anchor = h.now(); h.shared = true }
	p.joined = true
	for _, member := range h.players { if member.joined { select { case member.sessionChanged <- struct{}{}: default: } } }
	return nil
}

func (h *hub) checkpoint(p *player, value soloClockMessage) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if p.joined && !h.shared && value.Time >= h.gameMs { h.gameMs = value.Time }
}

func (h *hub) session(p *player) *meetv1.Session {
	h.mu.Lock()
	defer h.mu.Unlock()
	if !p.joined { return nil }
	p.sequence++
	mode := meetv1.ClockMode_CLOCK_MODE_SOLO
	if h.shared { mode = meetv1.ClockMode_CLOCK_MODE_SHARED }
	return &meetv1.Session{Epoch: h.epoch, Sequence: p.sequence, Mode: mode, GameTimeMs: proto.Float64(h.timeMs())}
}
