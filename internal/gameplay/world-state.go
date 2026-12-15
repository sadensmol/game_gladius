package gameplay

import (
	"math"
	"slices"
	"time"
)

type worldInstance struct { place Place; seats []SeatState; npcs []NpcState }

func makeInstance(place Place) (*worldInstance, error) {
	if !validIdentifier(place.ID.String(), 64) || !validIdentifier(place.Room.String(), 32) || !finite(place.Width) || place.Width < 1 || place.Width > 10000 || !finite(place.FloorY) || place.FloorY < 0 || place.FloorY > 600 || !finite(place.MinX) || !finite(place.MaxX) || place.MinX < 0 || place.MaxX > place.Width || place.MinX >= place.MaxX || len(place.SeatAnchors) > 4 || len(place.NpcPrototypes) > 5 || len(place.Targets) > 128 { return nil, ErrInternal }
	if place.Train != nil && len(place.SeatAnchors) != 4 { return nil, ErrInternal }
	place.Targets = slices.Clone(place.Targets)
	place.SeatAnchors = slices.Clone(place.SeatAnchors)
	place.NpcPrototypes = slices.Clone(place.NpcPrototypes)
	place.Train = copyValue(place.Train)
	place.Lift = copyValue(place.Lift)
	instance := &worldInstance{place: place}
	for _, anchor := range place.SeatAnchors {
		if !finite(anchor.Anchor.WorldX) || !finite(anchor.Anchor.FloorY) || anchor.Anchor.WorldX < place.MinX || anchor.Anchor.WorldX > place.MaxX || anchor.Anchor.FloorY < 0 || anchor.Anchor.FloorY > 600 { return nil, ErrInternal }
		for _, seat := range instance.seats { if seat.Seat == anchor.Seat { return nil, ErrInternal } }
		value := anchor.Anchor
		instance.seats = append(instance.seats, SeatState{Seat: anchor.Seat, Anchor: &value})
	}
	for _, prototype := range place.NpcPrototypes {
		if prototype.ID == 0 || !validIdentifier(prototype.Picture, 24) || !finite(prototype.Spawn.WorldX) || prototype.Spawn.WorldX < place.MinX || prototype.Spawn.WorldX > place.MaxX || !finite(prototype.DrawingScale) || prototype.DrawingScale <= 0 || prototype.DrawingScale > 1 { return nil, ErrInternal }
		npc := NpcState{ID: prototype.ID, Picture: prototype.Picture, WorldX: prototype.Spawn.WorldX, Seat: copyValue(prototype.Seat)}
		if npc.Seat != nil {
			found := false
			for index := range instance.seats {
				seat := &instance.seats[index]
				if seat.Seat != *npc.Seat { continue }
				if seat.Occupant != OccupantKindEmpty { return nil, ErrInternal }
				seat.Occupant, seat.NPC = OccupantKindNPC, copyValue(&npc.ID)
				found = true
			}
			if !found { return nil, ErrInternal }
		}
		instance.npcs = append(instance.npcs, npc)
	}
	return instance, nil
}

func (t *Transaction) sit(seat TrainSeat) Decision {
	instance := t.runtime.instances[t.state.Place.Instance]
	if instance == nil || instance.place.Train == nil { return Decision{Refusal: RefusalWrongPlace} }
	if t.busy() || t.state.Core.Rest.Kind != RestKindNone || t.state.Actor.JumpMS != 0 { return Decision{Refusal: RefusalBusy} }
	if t.state.Actor.Seat != nil { if *t.state.Actor.Seat == seat { return Decision{Applied: true} }; return Decision{Refusal: RefusalBusy} }
	for _, current := range instance.seats {
		if current.Seat != seat { continue }
		if current.Anchor == nil { t.err = ErrInternal; return Decision{} }
		if math.Abs(t.state.Actor.WorldX-current.Anchor.WorldX) >= 75 { return Decision{Refusal: RefusalOutOfReach} }
		if current.Occupant != OccupantKindEmpty { return Decision{Refusal: RefusalOccupied} }
		t.preSeat = copyValue(&t.state.Actor.WorldX)
		t.claimSeat = copyValue(&seat)
		t.state.Actor.Seat = copyValue(&seat)
		t.state.Actor.Pose = PoseSit
		t.state.Actor.Direction = DirectionStill
		t.state.Actor.WorldX = current.Anchor.WorldX
		t.lease = time.Time{}
		return Decision{Applied: true}
	}
	return Decision{Refusal: RefusalBlocked}
}

func (t *Transaction) stand() Decision {
	if t.state.Actor.Seat == nil { return Decision{Applied: true} }
	if t.state.Paused { return Decision{Refusal: RefusalBusy} }
	t.releaseSeat = true
	t.state.Actor.WorldX = t.game.preSeat
	t.state.Actor.Seat = nil
	t.state.Actor.Pose = PoseStand
	return Decision{Applied: true}
}

func (r *Runtime) releaseSeatLocked(game *gameRecord) {
	instance := r.instances[game.state.Place.Instance]
	if instance == nil { return }
	for index := range instance.seats {
		seat := &instance.seats[index]
		if seat.PublicPlayerID != nil && *seat.PublicPlayerID == game.publicID { seat.Occupant = OccupantKindEmpty; seat.PublicPlayerID = nil }
	}
}

func (r *Runtime) publicLocked(game *gameRecord) PublicSnapshot {
	snapshot := PublicSnapshot{Generation: game.state.Generation, Sequence: r.publicRevision, Entry: game.state.Entry}
	if !r.visibleLocked(game) { return snapshot }
	place := game.state.Place
	snapshot.World = &place
	group := []*gameRecord{}
	for _, other := range r.games { if r.visibleLocked(other) && other.state.Place.Instance == game.state.Place.Instance { group = append(group, other) } }
	slices.SortFunc(group, func(a, b *gameRecord) int { if a.publicID < b.publicID { return -1 }; if a.publicID > b.publicID { return 1 }; return 0 })
	index := slices.Index(group, game)
	for otherIndex, other := range group {
		if other == game { continue }
		eligible := len(group) <= 8
		if !eligible {
			distance := (otherIndex - index + len(group)) % len(group)
			eligible = distance <= 3 || distance >= len(group)-3
			if len(group)%2 == 0 { eligible = eligible || distance == len(group)/2 } else if index != 0 && otherIndex != 0 { eligible = eligible || int(math.Abs(float64(otherIndex-index))) == len(group)/2 }
		}
		if !eligible { continue }
		x := other.state.Actor.WorldX
		if other.state.Actor.Seat != nil { x = other.preSeat }
		if other.state.Place.Room == "club" { x /= other.state.Place.Width } else { x = (x-other.state.Place.MinX)/(other.state.Place.MaxX-other.state.Place.MinX) }
		snapshot.Players = append(snapshot.Players, PublicPlayer{ID: other.publicID, X: math.Max(0, math.Min(1, x)), Pose: other.state.Actor.Pose, PushUpMS: other.state.Actor.PushUpMS,
			Gender: other.state.Profile.Gender, Age: other.state.Profile.Age, Kimono: other.state.Profile.Kimono, Belt: copyValue(other.state.Profile.Belt), Seat: copyValue(other.state.Actor.Seat), Busy: other.state.Actor.Seat != nil || other.state.Core.Rest.Kind != RestKindNone || other.state.Inventory.Using != nil || other.state.Core.Transition != nil})
	}
	return snapshot
}

func (r *Runtime) visibleLocked(game *gameRecord) bool {
	instance := r.instances[game.state.Place.Instance]
	return game.connection != 0 && !game.state.Paused && instance != nil && instance.place.PrivateOwner == nil && instance.place.PeerVisible
}

func (t *Transaction) five(to uint64) Decision {
	if !t.runtime.visibleLocked(t.game) { return Decision{Refusal: RefusalWrongPlace} }
	if t.busy() || t.state.Actor.Seat != nil || t.state.Core.Rest.Kind != RestKindNone || t.state.Actor.Pose == PosePushUp { return Decision{Refusal: RefusalBusy} }
	for _, other := range t.runtime.games {
		if other.publicID != to || other == t.game || other.state.Place.Instance != t.state.Place.Instance || !t.runtime.visibleLocked(other) { continue }
		if other.state.Paused || other.state.Actor.Seat != nil || other.state.Actor.Pose == PosePushUp || other.state.Core.Rest.Kind != RestKindNone || other.state.Inventory.Using != nil || other.state.Core.Transition != nil { return Decision{Refusal: RefusalBusy} }
		if math.Abs(other.state.Actor.WorldX-t.state.Actor.WorldX) >= 75 { return Decision{Refusal: RefusalOutOfReach} }
		if !t.game.lastFive.IsZero() && t.runtime.last.Sub(t.game.lastFive) < time.Second { return Decision{Refusal: RefusalBusy} }
		if len(t.game.fives) >= 8 || len(other.fives) >= 8 { return Decision{Refusal: RefusalBusy} }
		peers := t.runtime.publicLocked(t.game)
		if !slices.ContainsFunc(peers.Players, func(player PublicPlayer) bool { return player.ID == to }) { return Decision{Refusal: RefusalBlocked} }
		t.fiveTarget = other
		t.state.Actor.Pose, t.state.Actor.JumpMS = PoseJump, 1
		return Decision{Applied: true}
	}
	return Decision{Refusal: RefusalNotOwned}
}
