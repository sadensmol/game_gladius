package gameplay

import (
	"math"
	"slices"
	"time"
)

type worldInstance struct { place Place; seats []SeatState; npcs []NpcState }

type liftRecord struct { state LiftState; elapsedMS uint32 }

type liftCommand struct { station Station; from, to int8; durationMS uint32 }

type liftJourney struct {
	destination Place
	arrival Anchor
	state LiftState
}

func TrainStations(route TrainRoute) []Station {
	switch route {
	case TrainRouteFirstTrain:
		return []Station{StationVarketili, StationSamgori, StationIsani, StationAragveli300, StationAvlabari, StationLibertySquare, StationRustaveli, StationMarjanishvili, StationStationSquare}
	case TrainRouteFirstTrainBack:
		return []Station{StationStationSquare, StationMarjanishvili, StationRustaveli, StationLibertySquare, StationAvlabari, StationAragveli300, StationIsani, StationSamgori, StationVarketili}
	case TrainRouteSecondTrain:
		return []Station{StationStationSquare, StationTsereteli, StationTechnicalUniversity}
	case TrainRouteSecondTrainBack:
		return []Station{StationTechnicalUniversity, StationTsereteli, StationStationSquare}
	}
	return nil
}

func TrainPrefix(route TrainRoute) string {
	switch route {
	case TrainRouteFirstTrain: return "ft"
	case TrainRouteFirstTrainBack: return "ftb"
	case TrainRouteSecondTrain: return "st"
	case TrainRouteSecondTrainBack: return "stb"
	}
	return ""
}

func trainStopsAtMS(route TrainRoute) float64 {
	if route == TrainRouteFirstTrainBack || route == TrainRouteSecondTrainBack { return 5000 }
	return 0
}

func platformStation(room RoomID) (Station, []TrainRoute) {
	switch room {
	case "varketili": return StationVarketili, []TrainRoute{TrainRouteFirstTrain}
	case "samgori": return StationSamgori, []TrainRoute{TrainRouteFirstTrain, TrainRouteFirstTrainBack}
	case "isani": return StationIsani, []TrainRoute{TrainRouteFirstTrain, TrainRouteFirstTrainBack}
	case "aragveli300": return StationAragveli300, []TrainRoute{TrainRouteFirstTrain, TrainRouteFirstTrainBack}
	case "avlabari": return StationAvlabari, []TrainRoute{TrainRouteFirstTrain, TrainRouteFirstTrainBack}
	case "libertySquare": return StationLibertySquare, []TrainRoute{TrainRouteFirstTrain, TrainRouteFirstTrainBack}
	case "rustaveli": return StationRustaveli, []TrainRoute{TrainRouteFirstTrain, TrainRouteFirstTrainBack}
	case "marjanishvili": return StationMarjanishvili, []TrainRoute{TrainRouteFirstTrain, TrainRouteFirstTrainBack}
	case "stationSquare": return StationStationSquare, []TrainRoute{TrainRouteFirstTrainBack}
	case "stationSquare2": return StationStationSquare, []TrainRoute{TrainRouteSecondTrain}
	case "tsereteli": return StationTsereteli, []TrainRoute{TrainRouteSecondTrain, TrainRouteSecondTrainBack}
	case "technicalUniversity": return StationTechnicalUniversity, []TrainRoute{TrainRouteSecondTrainBack}
	}
	return "", nil
}

func PlatformTrain(room RoomID, gameTimeMS float64) (*JourneyState, uint64) {
	station, routes := platformStation(room)
	if station == "" || len(routes) == 0 { return nil, 0 }
	var best *JourneyState
	var bestOrigin uint64
	bestWait := math.Inf(1)
	for _, route := range routes {
		stations := TrainStations(route)
		index := slices.Index(stations, station)
		if index < 0 { continue }
		stopsAt := trainStopsAtMS(route)
		offset := stopsAt + float64(index*3000)
		cycle := math.Floor((gameTimeMS - offset) / 10000)
		origin := cycle*10000 + stopsAt
		stopStart := origin + float64(index*3000)
		since := gameTimeMS - stopStart
		if origin >= 0 && since >= 0 && since < 2000 {
			return &JourneyState{Train: string(route), CurrentStop: station, DoorsOpen: true, NextEventGameMS: stopStart + 2000}, uint64(origin)
		}
		nextOrigin := (cycle+1)*10000 + stopsAt
		nextStop := nextOrigin + float64(index*3000)
		wait := nextStop - gameTimeMS
		if nextOrigin >= 0 && wait >= 0 && wait < bestWait {
			bestWait = wait
			bestOrigin = uint64(nextOrigin)
			best = &JourneyState{Train: string(route), CurrentStop: station, DoorsOpen: false, NextEventGameMS: nextStop}
		}
	}
	return best, bestOrigin
}

func TrainJourney(spec TrainSpec, gameTimeMS float64) *JourneyState {
	stations := TrainStations(spec.Route)
	if len(stations) == 0 { return nil }
	elapsed := math.Max(0, gameTimeMS-float64(spec.OriginGameMS))
	leg := float64(spec.LegGameMS)
	if leg <= 0 { leg = 3000 }
	dwell := float64(spec.DwellGameMS)
	if dwell <= 0 { dwell = 2000 }
	index := int(math.Floor(elapsed / leg))
	if index >= len(stations) { index = len(stations) - 1 }
	arrived := index == len(stations)-1
	inLeg := elapsed - float64(index)*leg
	doorsOpen := arrived || inLeg < dwell
	nextEvent := float64(spec.OriginGameMS) + float64(index)*leg + dwell
	if !doorsOpen { nextEvent = float64(spec.OriginGameMS) + float64(index+1)*leg }
	if arrived && nextEvent < gameTimeMS { nextEvent = gameTimeMS + dwell }
	return &JourneyState{Train: string(spec.Route), CurrentStop: stations[index], DoorsOpen: doorsOpen, NextEventGameMS: nextEvent}
}

func (r *Runtime) liftLocked(station Station) *liftRecord {
	if r.lifts == nil { r.lifts = map[Station]*liftRecord{} }
	record := r.lifts[station]
	if record == nil {
		record = &liftRecord{state: LiftState{DoorsOpen: true}}
		r.lifts[station] = record
	}
	return record
}

func (r *Runtime) applyLiftLocked(cmd liftCommand) {
	record := r.liftLocked(cmd.station)
	record.state.Trip++
	record.state.FromFloor = cmd.from
	record.state.ToFloor = cmd.to
	record.state.CurrentFloor = cmd.from
	record.state.RemainingMS = cmd.durationMS
	record.state.DoorsOpen = cmd.durationMS == 0
	record.elapsedMS = 0
}

func (r *Runtime) advanceLiftsLocked(deltaMS uint32) {
	for _, record := range r.lifts {
		if record.state.DoorsOpen || record.state.RemainingMS == 0 { continue }
		step := min(deltaMS, record.state.RemainingMS)
		record.state.RemainingMS -= step
		record.elapsedMS += step
		distance := int(record.state.ToFloor) - int(record.state.FromFloor)
		absDist := distance
		if absDist < 0 { absDist = -absDist }
		moved := int(record.elapsedMS / 1000)
		if moved > absDist { moved = absDist }
		if distance >= 0 { record.state.CurrentFloor = record.state.FromFloor + int8(moved) } else { record.state.CurrentFloor = record.state.FromFloor - int8(moved) }
		if record.state.RemainingMS == 0 {
			record.state.CurrentFloor = record.state.ToFloor
			record.state.DoorsOpen = true
		}
	}
}

func (r *Runtime) syncPublicPlaceLocked(place *PlaceState, gameTimeMS float64) {
	instance := r.instances[place.Instance]
	if instance == nil { return }
	place.Seats = slices.Clone(instance.seats)
	place.NPCs = slices.Clone(instance.npcs)
	if instance.place.Lift != nil && place.Room != "lift" {
		lift := r.liftLocked(instance.place.Lift.Station).state
		place.Lift = &lift
	}
	var journey *JourneyState
	if instance.place.Train != nil {
		journey = TrainJourney(*instance.place.Train, gameTimeMS)
	} else {
		journey, _ = PlatformTrain(place.Room, gameTimeMS)
	}
	place.Journey = journey
	if journey != nil {
		targets := slices.Clone(instance.place.Targets)
		for index := range targets {
			if targets[index].ID == "trainDoor" { targets[index].Enabled = journey.DoorsOpen }
		}
		place.Targets = targets
	}
}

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
		x /= other.state.Place.Width
		snapshot.Players = append(snapshot.Players, PublicPlayer{ID: other.publicID, X: math.Max(0, math.Min(1, x)), Pose: other.state.Actor.Pose, PushUpMS: other.state.Actor.PushUpMS,
			Gender: other.state.Profile.Gender, Age: other.state.Profile.Age, Kimono: other.state.Profile.Kimono, Belt: copyValue(other.state.Profile.Belt), Seat: copyValue(other.state.Actor.Seat), Busy: r.playerBusyLocked(other), Outfit: other.state.Actor.EffectiveOutfit(), Facing: other.state.Actor.Facing})
		if !other.state.Actor.EffectiveOutfit().CanTrain() { snapshot.Players[len(snapshot.Players)-1].Belt = nil }
		if e := activeCombat(other.state); e != nil {
			snapshot.Players[len(snapshot.Players)-1].Combat = &PublicCombat{ID: e.ID, Move: copyValue(e.Move), Phase: e.Phase,
				ElapsedMS: e.ElapsedMS, DurationMS: e.DurationMS, Result: e.Result, Role: e.Role}
		}
		if hold := combatHold(other.state); hold != nil {
			snapshot.Players[len(snapshot.Players)-1].CombatHold = &PublicCombatHold{ID: hold.ID, Position: hold.Position, Top: hold.Top}
		}
	}
	return snapshot
}

func (r *Runtime) visibleLocked(game *gameRecord) bool {
	instance := r.instances[game.state.Place.Instance]
	return game.connection != 0 && instance != nil && instance.place.PrivateOwner == nil && instance.place.PeerVisible
}

func (r *Runtime) ownerViewLocked(game *gameRecord) OwnerView {
	state := cloneOwner(game.state)
	place := game.places[state.Place.Room]
	if instance := r.instances[state.Place.Instance]; instance != nil { place = instance.place }
	if place.ID == "" && r.world != nil {
		if resolved, err := r.world.Resolve(state.Place.Instance); err == nil { place = resolved }
	}
	place.Targets = slices.Clone(place.Targets)
	place.SeatAnchors = slices.Clone(place.SeatAnchors)
	place.NpcPrototypes = slices.Clone(place.NpcPrototypes)
	place.PrivateOwner = copyValue(place.PrivateOwner)
	place.Train = copyValue(place.Train)
	place.Lift = copyValue(place.Lift)
	return OwnerView{ID: game.id, Profile: state.Profile, Place: place, Actor: state.Actor, Inventory: state.Inventory, Sources: state.Sources, Activities: state.Activities, Paused: state.Paused, Core: state.Core, Domains: state.Domains}
}

func (r *Runtime) playerBusyLocked(game *gameRecord) bool {
	if activeCombat(game.state) != nil || combatHold(game.state) != nil { return true }
	if game.state.Paused || game.state.Actor.Seat != nil || game.state.Actor.Pose == PoseSit || game.state.Actor.Pose == PosePushUp || game.state.Actor.JumpMS != 0 ||
		game.state.Core.Rest.Kind != RestKindNone || game.state.Inventory.Using != nil || game.state.Core.Transition != nil ||
		game.state.Core.Restaurant.Step == RestaurantStepChoosing {
		return true
	}
	if game.state.Place.Room == "club" && game.state.Core.Club.Phase != ClubPhaseIdle && game.state.Core.Club.Phase != ClubPhaseReady {
		return true
	}
	if r.clubPolicy != nil || len(r.domains) > 0 {
		view := r.ownerViewLocked(game)
		if r.clubPolicy != nil && r.clubPolicy.Busy(view) {
			return true
		}
		world := WorldView{Now: r.last, Calendar: WorldTime{GameTimeMS: game.state.GameTimeMS, Shared: r.activeLocked() >= 2}, Place: view.Place}
		for _, reg := range r.domains {
			if reg.Gate != nil && reg.Gate(view, world, GiveFiveIntent{}) != RefusalNone {
				return true
			}
		}
	}
	return false
}

func (t *Transaction) five(to uint64) Decision {
	if !t.runtime.visibleLocked(t.game) { return Decision{Refusal: RefusalWrongPlace} }
	if t.busy() || t.state.Actor.Seat != nil || t.state.Core.Rest.Kind != RestKindNone || t.state.Actor.Pose == PosePushUp || t.state.Actor.Pose == PoseSit || t.state.Actor.JumpMS != 0 { return Decision{Refusal: RefusalBusy} }
	for _, other := range t.runtime.games {
		if other.publicID != to || other == t.game || other.state.Place.Instance != t.state.Place.Instance || !t.runtime.visibleLocked(other) { continue }
		if t.runtime.playerBusyLocked(other) { return Decision{Refusal: RefusalBusy} }
		if math.Abs(other.state.Actor.WorldX-t.state.Actor.WorldX) >= 75 { return Decision{Refusal: RefusalOutOfReach} }
		if (!t.game.lastFive.IsZero() && t.runtime.last.Sub(t.game.lastFive) < time.Second) ||
			(!other.lastFiveReceived.IsZero() && t.runtime.last.Sub(other.lastFiveReceived) < time.Second) { return Decision{Refusal: RefusalBusy} }
		if len(t.game.fives) >= 8 || len(other.fives) >= 8 { return Decision{Refusal: RefusalBusy} }
		peers := t.runtime.publicLocked(t.game)
		if !slices.ContainsFunc(peers.Players, func(player PublicPlayer) bool { return player.ID == to }) { return Decision{Refusal: RefusalBlocked} }
		t.fiveTarget = other
		t.state.Actor.Pose, t.state.Actor.JumpMS = PoseJump, 1
		return Decision{Applied: true}
	}
	return Decision{Refusal: RefusalNotOwned}
}
