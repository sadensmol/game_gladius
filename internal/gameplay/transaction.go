package gameplay

import (
	"fmt"
	"math"
	"slices"
	"time"
)

type Transaction struct {
	runtime *Runtime
	game *gameRecord
	state *OwnerSnapshot
	domain DomainID
	active ActiveTime
	clubReal time.Duration
	lease time.Time
	err error
	now time.Time
	operations []CoreOperation
	destination *Place
	privatePlaces map[RoomID]Place
	instance *worldInstance
	claimSeat *TrainSeat
	preSeat *float64
	releaseSeat bool
	fiveTarget *gameRecord
	calendarJump *float64
	transitionDuration uint32
	liftCmd *liftCommand
	liftJourney *liftJourney
	combatOthers map[OwnerID]*OwnerSnapshot
	combatID uint64
	combatTarget *gameRecord
	holdEnded []*gameRecord
}

func (t *Transaction) Owner() OwnerView {
	return t.viewOf(*t.state)
}
func (t *Transaction) viewOf(value OwnerSnapshot) OwnerView {
	state := cloneOwner(value)
	places := t.game.places
	if t.privatePlaces != nil { places = t.privatePlaces }
	place := places[state.Place.Room]
	if instance := t.runtime.instances[state.Place.Instance]; instance != nil { place = instance.place }
	if place.ID == "" && t.runtime.world != nil {
		resolved, err := t.runtime.world.Resolve(state.Place.Instance)
		if err != nil { t.err = fmt.Errorf("cannot resolve owner view: %w", err) } else { place = resolved }
	}
	place.Targets = slices.Clone(place.Targets)
	place.SeatAnchors = slices.Clone(place.SeatAnchors)
	place.NpcPrototypes = slices.Clone(place.NpcPrototypes)
	place.PrivateOwner = copyValue(place.PrivateOwner)
	place.Train = copyValue(place.Train)
	place.Lift = copyValue(place.Lift)
	return OwnerView{ID: t.game.id, Profile: state.Profile, Place: place, Actor: state.Actor, Inventory: state.Inventory, Sources: state.Sources, Activities: state.Activities, Paused: state.Paused, Core: state.Core, Domains: state.Domains}
}
func (t *Transaction) lifecycle(kind LifecycleKind, before *OwnerView, calendar WorldTime) {
	ids := make([]DomainID, 0, len(t.runtime.domains))
	for id := range t.runtime.domains { ids = append(ids, id) }
	slices.Sort(ids)
	previous := t.domain
	for _, id := range ids {
		reg := t.runtime.domains[id]
		if reg.Lifecycle == nil { continue }
		t.domain = id
		if !reg.Lifecycle(t, DomainLifecycle{Kind: kind, Before: before, CalendarBefore: calendar}).Applied { t.err = ErrInternal; break }
	}
	t.domain = previous
}
func (t *Transaction) World() WorldView {
	now := t.now
	if now.IsZero() { now = t.runtime.last }
	return WorldView{Now: now, Calendar: WorldTime{GameTimeMS: t.state.GameTimeMS, Shared: t.runtime.activeLocked() >= 2}, Place: t.Owner().Place}
}
func (t *Transaction) gate(intent Intent) Refusal {
	if activeCombat(*t.state) != nil {
		switch intent.(type) {
		case CombatUseIntent, PauseIntent, ResumeIntent, EditProfileIntent:
		default: return RefusalBusy
		}
	} else if combatHold(*t.state) != nil {
		switch intent.(type) {
		case CombatSelectIntent, CombatUseIntent, PauseIntent, ResumeIntent, EditProfileIntent:
		default: return RefusalBusy
		}
	}
	for _, reg := range t.runtime.domains {
		if reg.Gate != nil {
			if refusal := reg.Gate(t.Owner(), t.World(), intent); refusal != RefusalNone { return refusal }
		}
	}
	return RefusalNone
}
func (t *Transaction) Take(source SourceID) Decision {
	if t.busy() { return Decision{Refusal: RefusalBusy} }
	reg, ok := t.runtime.sources[source]
	if !ok { return Decision{Refusal: RefusalNotReady} }
	var free *uint8
	for index, entry := range t.state.Inventory.Slots {
		if entry != nil && entry.SourceID != nil && *entry.SourceID == source { return Decision{Refusal: RefusalBlocked} }
		if entry == nil && free == nil { slot := uint8(index); free = &slot }
	}
	if free == nil { return Decision{Refusal: RefusalFull} }
	entry, err := reg.Create(t.Owner())
	if err != nil { t.err = fmt.Errorf("cannot create source entry: %w", err); return Decision{} }
	if err := reg.Validate(entry); err != nil { t.err = fmt.Errorf("cannot validate source entry: %w", err); return Decision{} }
	if entry.Item != reg.Item || (reg.Policy == SourcePolicyExclusive && (entry.SourceID == nil || *entry.SourceID != source)) || (reg.Policy == SourcePolicyPortion && entry.SourceID != nil) { t.err = ErrInternal; return Decision{} }
	t.state.Inventory.Slots[*free] = cloneEntry(&entry)
	t.state.Inventory.Selected = free
	if reg.AfterTake != nil {
		previous := t.domain; t.domain = reg.Domain
		err := reg.AfterTake(t, *cloneEntry(&entry)); t.domain = previous
		if err != nil { t.err = fmt.Errorf("cannot complete source take: %w", err); return Decision{} }
	}
	return Decision{Applied: true}
}
func (t *Transaction) Return(source SourceID) Decision {
	if t.busy() { return Decision{Refusal: RefusalBusy} }
	reg, ok := t.runtime.sources[source]
	if !ok { return Decision{Refusal: RefusalNotReady} }
	for index, entry := range t.state.Inventory.Slots {
		if entry == nil || entry.SourceID == nil || *entry.SourceID != source { continue }
		if refusal := t.gate(ReturnSourceIntent{SourceID: source}); refusal != RefusalNone { return Decision{Refusal: refusal} }
		if !reg.Returnable { return Decision{Refusal: RefusalBlocked} }
		for _, actual := range coreSources {
			if actual.id == source {
				if t.state.Place.Room != actual.room { return Decision{Refusal: RefusalWrongPlace} }
				if !t.sourceVisible(actual) || !t.reaches(t.sourceTarget(actual)) { return Decision{Refusal: RefusalOutOfReach} }
			}
		}
		if reg.BeforeReturn != nil {
			previous := t.domain; t.domain = reg.Domain
			err := reg.BeforeReturn(t, *cloneEntry(entry)); t.domain = previous
			if err != nil { t.err = fmt.Errorf("cannot prepare source return: %w", err); return Decision{} }
		}
		t.state.Inventory.Slots[index] = nil
		if t.state.Inventory.Selected != nil && int(*t.state.Inventory.Selected) == index { t.state.Inventory.Selected = nil }
		return Decision{Applied: true}
	}
	return Decision{Refusal: RefusalNotOwned}
}
func (t *Transaction) SetDomain(state DomainState) Decision {
	if state == nil || state.Domain() != t.domain { t.err = ErrInternal; return Decision{} }
	reg, ok := t.runtime.domains[t.domain]
	if !ok || reg.Validate == nil { t.err = ErrInternal; return Decision{} }
	if err := reg.Validate(state); err != nil { t.err = fmt.Errorf("cannot set domain: %w", err); return Decision{} }
	for index, current := range t.state.Domains {
		if current.Domain() == t.domain { t.state.Domains[index] = state.Clone(); return Decision{Applied: true} }
	}
	t.state.Domains = append(t.state.Domains, state.Clone())
	return Decision{Applied: true}
}
func (t *Transaction) UpdateEntry(slot uint8, update func(InventoryEntry) (InventoryEntry, error)) Decision {
	if slot > 3 || update == nil || t.state.Inventory.Slots[slot] == nil || t.state.Inventory.Using != nil { return Decision{Refusal: RefusalBusy} }
	before := cloneEntry(t.state.Inventory.Slots[slot])
	if before.Details == nil || before.Details.Domain() != t.domain { return Decision{Refusal: RefusalBlocked} }
	entry, err := update(*cloneEntry(before))
	if err != nil { t.err = fmt.Errorf("cannot update inventory entry: %w", err); return Decision{} }
	if entry.Item != before.Item || (entry.SourceID == nil) != (before.SourceID == nil) || (entry.SourceID != nil && *entry.SourceID != *before.SourceID) || entry.Details == nil || entry.Details.Domain() != t.domain { t.err = ErrInternal; return Decision{} }
	t.state.Inventory.Slots[slot] = cloneEntry(&entry)
	return Decision{Applied: true}
}
func (t *Transaction) ActiveTime() ActiveTime { return t.active }
func (t *Transaction) RestrictClub(activeReal time.Duration) Decision {
	if t.domain != DomainIDHydration || activeReal < 0 || activeReal > t.active.Real { return Decision{Refusal: RefusalBlocked} }
	t.clubReal = min(t.clubReal, activeReal)
	return Decision{Applied: true}
}
func (t *Transaction) StopMotion() Decision {
	if !t.can(CoreOperationStopMotion) { return Decision{Refusal: RefusalBlocked} }
	t.state.Actor.Direction = DirectionStill; t.state.Actor.JumpMS = 0; t.lease = time.Time{}
	return Decision{Applied: true}
}
func (t *Transaction) Transition(target TargetID) Decision {
	if !t.can(CoreOperationTransition) { return Decision{Refusal: RefusalBlocked} }
	return t.transition(target)
}
func (t *Transaction) ToggleRest(target TargetID, kind RestKind) Decision {
	if t.domain != DomainIDCore && (!t.can(CoreOperationRestChair1) || target != "seat" || kind != RestKindChair1) { return Decision{Refusal: RefusalBlocked} }
	if !t.reaches(target) { return Decision{Refusal: RefusalOutOfReach} }
	if t.state.Core.Rest.Kind != RestKindNone {
		if t.state.Core.Rest.Kind != kind { return Decision{Refusal: RefusalBusy} }
		if kind == RestKindBed && t.state.Core.Rest.Sleep != nil && t.runtime.activeLocked() == 1 { target := t.state.Core.Rest.Sleep.TargetGameMS; t.calendarJump = &target; t.state.GameTimeMS = target }
		t.state.Actor.WorldX = t.state.Core.Rest.PreRestX
		t.state.Core.Rest = RestState{Kind: RestKindNone}
		t.state.Actor.Pose = PoseStand
	} else {
		if t.busy() { return Decision{Refusal: RefusalBusy} }
		toiletOpen := t.state.Core.Rest.ToiletOpen
		t.state.Core.Rest = RestState{Kind: kind, PreRestX: t.state.Actor.WorldX, ToiletOpen: toiletOpen}
		if kind == RestKindBed && t.runtime.activeLocked() == 1 {
			target, speed := (math.Floor(t.state.GameTimeMS/1440000)+1)*1440000+480000, 360.0
			if t.state.Actor.KimonoOn { target, speed = t.state.GameTimeMS+60000, 60 }
			t.state.Core.Rest.Sleep = &SleepState{TargetGameMS: target, DurationMS: uint32(math.Ceil((target-t.state.GameTimeMS)/speed)), Nap: t.state.Actor.KimonoOn}
		}
		t.state.Actor.Pose = PoseSit
	}
	t.state.Actor.Direction = DirectionStill; t.lease = time.Time{}
	return Decision{Applied: true}
}
func (t *Transaction) WashAt(target TargetID, part WashPart) Decision {
	if t.domain != DomainIDCore && (!t.can(CoreOperationWashSink) || target != "sink" || part != WashPartSink) { return Decision{Refusal: RefusalBlocked} }
	if t.busy() || t.state.Core.Rest.Kind != RestKindNone { return Decision{Refusal: RefusalBusy} }
	if !t.reaches(target) { return Decision{Refusal: RefusalOutOfReach} }
	if t.state.Core.Wash == nil { t.state.Core.Wash = &WashState{Part: part} }
	return Decision{Applied: true}
}
func (t *Transaction) can(operation CoreOperation) bool {
	if t.domain == DomainIDCore || slices.Contains(t.operations, operation) { return true }
	if t.domain == DomainIDSchool && (operation == CoreOperationStopMotion || operation == CoreOperationTransition || operation == CoreOperationRestChair1 || operation == CoreOperationWashSink) { return true }
	return false
}
func (t *Transaction) busy() bool {
	if activeCombat(*t.state) != nil || combatHold(*t.state) != nil { return true }
	if t.state.Paused || t.state.Inventory.Using != nil || t.state.Core.Transition != nil || t.state.Core.Restaurant.Step == RestaurantStepChoosing { return true }
	if t.state.Place.Room == "club" && t.state.Core.Club.Phase != ClubPhaseIdle && t.state.Core.Club.Phase != ClubPhaseReady { return true }
	return t.runtime.clubPolicy != nil && t.runtime.clubPolicy.Busy(t.Owner())
}
func (t *Transaction) reaches(id TargetID) bool {
	if place, private := t.game.places[t.state.Place.Room]; private {
		for _, target := range place.Targets {
			if target.ID == id && target.Enabled { return t.reachesSpec(target) }
		}
		for _, source := range coreSources {
			if source.room == place.Room && source.target == id && t.sourceVisible(source) { return t.reachesSpec(storedTarget(source, place)) }
		}
		if id == "waterBottle" && place.Room == "kitchen" && slices.Contains(t.state.Core.Holders, HolderIDFridge) {
			if _, ok := t.runtime.sources["kitchen.fridge.waterBottle"]; ok {
				return t.reachesSpec(storedTarget(coreSource{item: "waterBottle", holder: HolderIDFridge, target: "waterBottle"}, place))
			}
		}
		if (id == "kimono" || id == "schoolUniform") && place.Room == "toilet" && slices.Contains(t.state.Core.Holders, HolderIDWardrobe) { return t.reachesSpec(storedTarget(coreSource{item: ItemKind(id), holder: HolderIDWardrobe, target: id}, place)) }
		return false
	}
	for _, target := range t.state.Place.Targets {
		if target.ID == id && target.Enabled { return t.reachesSpec(target) }
	}
	return false
}
func (t *Transaction) reachesSpec(target TargetSpec) bool {
	if !target.Enabled { return false }
	if target.ReachKind == ReachKindDrawnEdge {
		half := math.Min(1, .6+.4*float64(t.state.Profile.Age-3)/15) * 460 * .6 / 2
		gap := math.Max(0, math.Max(target.Bounds.X-t.state.Actor.WorldX, t.state.Actor.WorldX-target.Bounds.X-target.Bounds.Width)-half)
		return gap < target.Reach
	}
	return math.Abs(t.state.Actor.WorldX-target.CenterX) < target.Reach
}
func (t *Transaction) sourceTarget(source coreSource) TargetID {
	return source.target
}
func (t *Transaction) sourceVisible(source coreSource) bool {
	if source.holder != "" { return slices.Contains(t.state.Core.Holders, source.holder) }
	if source.item == ItemKindPie || source.item == ItemKindCookedPasta {
		return t.state.Core.Cooking != nil && ((source.item == ItemKindPie && t.state.Core.Cooking.Dish == CookedDishPie) || (source.item == ItemKindCookedPasta && t.state.Core.Cooking.Dish == CookedDishCookedPasta)) && t.state.GameTimeMS >= t.state.Core.Cooking.ReadyAtGameMS
	}
	return true
}
func (t *Transaction) finish() error {
	if t.err != nil { return t.err }
	if t.state.Actor.Direction == DirectionStill { t.state.Actor.Running = false }
	if instance := t.runtime.instances[t.state.Place.Instance]; instance != nil {
		t.runtime.syncPublicPlaceLocked(&t.state.Place, t.state.GameTimeMS)
		if t.liftCmd != nil && instance.place.Lift != nil && instance.place.Lift.Station == t.liftCmd.station {
			lift := t.runtime.liftLocked(t.liftCmd.station).state
			lift.Trip++
			lift.FromFloor = t.liftCmd.from
			lift.ToFloor = t.liftCmd.to
			lift.CurrentFloor = t.liftCmd.from
			lift.RemainingMS = t.liftCmd.durationMS
			lift.DoorsOpen = t.liftCmd.durationMS == 0
			t.state.Place.Lift = &lift
		}
		for index := range t.state.Place.Seats {
			seat := &t.state.Place.Seats[index]
			if t.releaseSeat && seat.PublicPlayerID != nil && *seat.PublicPlayerID == t.game.publicID { seat.Occupant = OccupantKindEmpty; seat.PublicPlayerID = nil }
			if t.claimSeat != nil && seat.Seat == *t.claimSeat { seat.Occupant = OccupantKindPlayer; seat.PublicPlayerID = copyValue(&t.game.publicID) }
		}
	}
	if err := t.runtime.validateOwner(*t.state); err != nil { return fmt.Errorf("cannot validate completed owner: %w", err) }
	for _, reg := range t.runtime.domains {
		if reg.ValidateOwner != nil {
			if err := reg.ValidateOwner(t.Owner()); err != nil { return fmt.Errorf("cannot validate owner invariant: %w", err) }
		}
	}
	if place, private := t.game.places[t.state.Place.Room]; private {
		targets := []TargetSpec{}
		for _, target := range place.Targets { if t.reachesSpec(target) { targets = append(targets, target) } }
		for _, source := range coreSources {
			if source.room != place.Room || !t.sourceVisible(source) { continue }
			target := storedTarget(source, place)
			if t.reachesSpec(target) { targets = append(targets, target) }
		}
		if place.Room == "kitchen" && slices.Contains(t.state.Core.Holders, HolderIDFridge) {
			if _, ok := t.runtime.sources["kitchen.fridge.waterBottle"]; ok {
				target := storedTarget(coreSource{item: "waterBottle", holder: HolderIDFridge, target: "waterBottle"}, place)
				if t.reachesSpec(target) { targets = append(targets, target) }
			}
		}
		if place.Room == "toilet" && slices.Contains(t.state.Core.Holders, HolderIDWardrobe) {
			for _, id := range []TargetID{"kimono", "schoolUniform"} {
				target := storedTarget(coreSource{item: ItemKind(id), holder: HolderIDWardrobe, target: id}, place)
				if t.reachesSpec(target) { targets = append(targets, target) }
			}
		}
		const maxPrivateTargets = 24
		if len(targets) > maxPrivateTargets { targets = targets[:maxPrivateTargets] }
		for _, target := range place.Targets { if len(targets) < maxPrivateTargets && !t.reachesSpec(target) { targets = append(targets, target) } }
		t.state.Place.Targets = targets
	}
	t.state.Sources = nil
	for _, entry := range t.state.Inventory.Slots {
		if entry != nil && entry.SourceID != nil { t.state.Sources = append(t.state.Sources, SourceState{SourceID: *entry.SourceID, Owned: true}) }
	}
	return nil
}
