package meet

import (
	"cmp"
	"slices"

	"github.com/sadensmol/game_gladius/internal/meet/meetv1"
	"google.golang.org/protobuf/proto"
)

func (h *hub) setName(p *player, value profileMessage) {
	h.mu.Lock()
	defer h.mu.Unlock()
	p.name = value.Name
}

func (h *hub) roster(value rosterRequestMessage) *meetv1.Roster {
	h.mu.Lock()
	defer h.mu.Unlock()
	members := []*player{}
	for _, p := range h.players {
		if p.joined && p.id > value.AfterID { members = append(members, p) }
	}
	slices.SortFunc(members, func(a, b *player) int { return cmp.Compare(a.id, b.id) })
	result := &meetv1.Roster{RequestId: value.RequestID}
	for _, p := range members[:min(20, len(members))] {
		entry := &meetv1.RosterPlayer{Id: uint64(p.id)}
		if p.name != "" { entry.Name = proto.String(p.name) }
		result.Players = append(result.Players, entry)
	}
	if len(members) > 20 { result.NextAfterId = uint64(members[19].id) }
	return result
}
