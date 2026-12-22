package gameplay

import (
	"errors"
	"fmt"
	"math"
	"slices"
	"time"
)

func ApplyCore(tx *Transaction, intent Intent) Decision {
	if tx == nil || tx.state == nil { return Decision{Refusal: RefusalNotReady} }
	switch value := intent.(type) {
	case PauseIntent:
		if tx.state.Paused { return Decision{Applied: true} }
		tx.cancelCombat()
		before := tx.Owner()
		tx.state.Paused = true
		tx.state.Actor.Direction = DirectionStill
		tx.lease = time.Time{}
		tx.lifecycle(LifecycleKindPaused, &before, tx.World().Calendar)
		return Decision{Applied: true}
	case ResumeIntent:
		if !tx.state.Paused { return Decision{Applied: true} }
		before := tx.Owner()
		tx.state.Paused = false
		tx.state.Entry++
		tx.lifecycle(LifecycleKindResumed, &before, tx.World().Calendar)
		return Decision{Applied: true}
	case EditProfileIntent:
		if err := ValidateProfile(value.Profile); err != nil { return Decision{Refusal: RefusalBlocked} }
		tx.cancelCombat()
		before := tx.Owner()
		tx.privatePlaces = map[RoomID]Place{}
		for room, place := range tx.game.places { tx.privatePlaces[room] = privatePlace(room, place.ID, tx.game.id, value.Profile) }
		tx.state.Profile = value.Profile
		if tx.state.Actor.JumpMS >= jumpDuration(value.Profile) { tx.state.Actor.JumpMS = 0; if tx.state.Actor.Pose == PoseJump { tx.state.Actor.Pose = PoseStand } }
		if place, ok := tx.privatePlaces[tx.state.Place.Room]; ok {
			tx.state.Place.MinX, tx.state.Place.MaxX = place.MinX, place.MaxX
			if tx.state.Actor.WorldX < place.MinX { tx.state.Actor.WorldX = place.MinX }
			if tx.state.Actor.WorldX > place.MaxX { tx.state.Actor.WorldX = place.MaxX }
		}
		tx.lifecycle(LifecycleKindProfileEdited, &before, tx.World().Calendar)
		return Decision{Applied: true}
	}
	if tx.state.Paused { return Decision{Refusal: RefusalBusy} }
	switch value := intent.(type) {
	case CombatSelectIntent, CombatUseIntent:
		return tx.combat(intent)
	case MoveIntent:
		if tx.busy() || tx.state.Core.Rest.Kind != RestKindNone || tx.state.Actor.Seat != nil { return Decision{Refusal: RefusalBusy} }
		tx.state.Actor.Direction = value.Direction
		if value.Direction != DirectionStill { tx.state.Actor.Facing = value.Direction }
		tx.state.Actor.Running = value.Running && value.Direction != DirectionStill
		tx.lease = tx.runtime.last.Add(250 * time.Millisecond)
		return Decision{Applied: true}
	case JumpIntent:
		if tx.busy() || tx.state.Core.Rest.Kind != RestKindNone || tx.state.Actor.Seat != nil || tx.state.Actor.JumpMS > 0 { return Decision{Refusal: RefusalBusy} }
		tx.state.Actor.Pose = PoseJump
		tx.state.Actor.JumpMS = 1
		return Decision{Applied: true}
	case SitIntent:
		return tx.sit(value.Seat)
	case StandIntent:
		if tx.state.Actor.Seat != nil { return tx.stand() }
		if tx.state.Core.Rest.Kind != RestKindNone {
			target := restTarget(tx.state.Core.Rest.Kind)
			if tx.state.Place.Room == "school98Cafe" && tx.state.Core.Rest.Kind == RestKindChair1 {
				target = "seat"
			}
			return tx.ToggleRest(target, tx.state.Core.Rest.Kind)
		}
		return Decision{Applied: true}
	case SelectSlotIntent:
		if tx.busy() { return Decision{Refusal: RefusalBusy} }
		if tx.state.Inventory.Slots[value.Slot] == nil || (tx.state.Inventory.Selected != nil && *tx.state.Inventory.Selected == value.Slot) {
			tx.state.Inventory.Selected = nil
		} else {
			tx.state.Inventory.Selected = copyValue(&value.Slot)
		}
		return Decision{Applied: true}
	case UseSelectedIntent:
		return tx.useSelected(value.Action)
	case ReturnSourceIntent:
		return tx.Return(value.SourceID)
	case UseTargetIntent:
		return tx.useTarget(value.TargetID)
	case GiveFiveIntent:
		return tx.five(value.To)
	case RestaurantIntent:
		return tx.restaurant(value)
	case ClubIntent:
		return tx.club(value)
	default:
		return Decision{Refusal: RefusalNotReady}
	}
}

func restTarget(kind RestKind) TargetID {
	switch kind {
	case RestKindBed: return "bed"
	case RestKindSofa: return "sofa"
	case RestKindToilet: return "toilet"
	case RestKindBath: return "bath"
	case RestKindChair1: return "chair1"
	case RestKindChair2: return "chair2"
	case RestKindChair3: return "chair3"
	}
	return ""
}

func (t *Transaction) useSelected(action SelectedAction) Decision {
	if t.busy() { return Decision{Refusal: RefusalBusy} }
	slot := t.state.Inventory.Selected
	if slot == nil || t.state.Inventory.Slots[*slot] == nil { return Decision{Refusal: RefusalNotOwned} }
	entry := t.state.Inventory.Slots[*slot]
	switch action {
	case SelectedActionEat:
		if !isCoreFood(entry.Item) { return Decision{Refusal: RefusalBlocked} }
		if t.state.Core.Rest.Kind == RestKindBed || t.state.Core.Rest.Kind == RestKindBath { return Decision{Refusal: RefusalBusy} }
		t.state.Inventory.Using = &ItemUse{Slot: *slot}
		t.state.Actor.Direction = DirectionStill
		t.lease = time.Time{}
		return Decision{Applied: true}
	case SelectedActionCook:
		if entry.Item != ItemKindPasta { return Decision{Refusal: RefusalBlocked} }
		return t.cook(true)
	case SelectedActionWashHands:
		if entry.Item != ItemKindSoap { return Decision{Refusal: RefusalBlocked} }
		if t.state.Place.Room == "kitchen" { return t.WashAt("sink", WashPartSink) }
		if t.state.Place.Room == "toilet" { return t.WashAt("washbasin", WashPartWashbasin) }
		return Decision{Refusal: RefusalWrongPlace}
	}
	return Decision{Refusal: RefusalBlocked}
}

func (t *Transaction) useTarget(id TargetID) Decision {
	if t.state.Core.Rest.Kind != RestKindNone {
		if restTarget(t.state.Core.Rest.Kind) == id { return t.ToggleRest(id, t.state.Core.Rest.Kind) }
		return Decision{Refusal: RefusalBusy}
	}
	if t.busy() { return Decision{Refusal: RefusalBusy} }
	if registered, ok := t.runtime.targets[targetKey{room: t.state.Place.Room, id: id}]; ok {
		if !t.reaches(id) { return Decision{Refusal: RefusalOutOfReach} }
		previous, operations := t.domain, t.operations
		t.domain, t.operations = registered.Domain, registered.Operations
		result := registered.Apply(t)
		t.domain, t.operations = previous, operations
		return result
	}
	for _, source := range coreSources {
		if source.target != id || source.room != t.state.Place.Room { continue }
		if !t.sourceVisible(source) { return Decision{Refusal: RefusalBlocked} }
		if !t.reaches(t.sourceTarget(source)) { return Decision{Refusal: RefusalOutOfReach} }
		for _, entry := range t.state.Inventory.Slots { if entry != nil && entry.SourceID != nil && *entry.SourceID == source.id { return t.Return(source.id) } }
		return t.Take(source.id)
	}
	if id == "shopApple" || id == "shopMilk" {
		if t.state.Place.Room != "isaniShopping" { return Decision{Refusal: RefusalWrongPlace} }
		if t.state.Actor.Seat != nil || t.state.Actor.JumpMS != 0 || t.state.Core.Wash != nil { return Decision{Refusal: RefusalBusy} }
		if !t.reaches("shopCounter") { return Decision{Refusal: RefusalOutOfReach} }
		if id == "shopApple" { return t.Take("isaniShopping.apple") }
		return t.Take("isaniShopping.milk")
	}
	if !t.reaches(id) { return Decision{Refusal: RefusalOutOfReach} }
	switch id {
	case "door", "leftDoor", "toiletDoor", "trainDoor", "restaurant", "school", "shop", "shopping": return t.transition(id)
	case "bedsideTable", "wardrobe", "fridge", "wallCabinet", "baseCabinet", "washCabinet":
		holder := HolderID(id)
		if slices.Contains(t.state.Core.Holders, holder) { t.state.Core.Holders = slices.DeleteFunc(t.state.Core.Holders, func(value HolderID) bool { return value == holder }) } else { t.state.Core.Holders = append(t.state.Core.Holders, holder) }
		return Decision{Applied: true}
	case "bed": return t.ToggleRest(id, RestKindBed)
	case "sofa": return t.ToggleRest(id, RestKindSofa)
	case "bath": return t.ToggleRest(id, RestKindBath)
	case "chair1": return t.ToggleRest(id, RestKindChair1)
	case "chair2": return t.ToggleRest(id, RestKindChair2)
	case "chair3": return t.ToggleRest(id, RestKindChair3)
	case "toilet":
		if !t.state.Core.Rest.ToiletOpen { t.state.Core.Rest.ToiletOpen = true; return Decision{Applied: true} }
		return t.ToggleRest(id, RestKindToilet)
	case "kimono", "schoolUniform":
		if !slices.Contains(t.state.Core.Holders, HolderIDWardrobe) { return Decision{Refusal: RefusalBlocked} }
		outfit := OutfitKimono
		if id == "schoolUniform" { outfit = OutfitSchoolUniform }
		if t.state.Actor.EffectiveOutfit() == outfit { outfit = OutfitHome }
		t.state.Actor.Outfit = outfit
		t.state.Actor.KimonoOn = outfit == OutfitKimono
		return Decision{Applied: true}
	case "stove":
		pasta := t.state.Inventory.Selected != nil && t.state.Inventory.Slots[*t.state.Inventory.Selected] != nil && t.state.Inventory.Slots[*t.state.Inventory.Selected].Item == ItemKindPasta
		return t.cook(pasta)
	case "sink": return t.WashAt(id, WashPartSink)
	case "washbasin": return t.WashAt(id, WashPartWashbasin)
	}
	return Decision{Refusal: RefusalNotReady}
}

func (t *Transaction) cook(pasta bool) Decision {
	if t.state.Place.Room != "kitchen" { return Decision{Refusal: RefusalWrongPlace} }
	if t.busy() || t.state.Core.Rest.Kind != RestKindNone { return Decision{Refusal: RefusalBusy} }
	if !t.reaches("stove") { return Decision{Refusal: RefusalOutOfReach} }
	if t.state.Core.Cooking != nil { return Decision{Refusal: RefusalBusy} }
	dish := CookedDishPie
	if pasta {
		if t.state.Inventory.Selected == nil { return Decision{Refusal: RefusalNotOwned} }
		t.state.Inventory.Slots[*t.state.Inventory.Selected] = nil
		t.state.Inventory.Selected = nil
		dish = CookedDishCookedPasta
	}
	t.state.Core.Cooking = &CookingState{Dish: dish, ReadyAtGameMS: t.state.GameTimeMS + 3000}
	return Decision{Applied: true}
}

func (t *Transaction) transition(id TargetID) Decision {
	if t.busy() || t.state.Core.Rest.Kind != RestKindNone || t.state.Actor.Seat != nil { return Decision{Refusal: RefusalBusy} }
	if !t.reaches(id) { return Decision{Refusal: RefusalOutOfReach} }
	room := t.state.Place.Room
	var destination RoomID
	switch {
	case room == "bedroom" && id == "toiletDoor": destination = "toilet"
	case room == "bedroom" && id == "door": destination = "hall"
	case room == "toilet" && id == "leftDoor": destination = "bedroom"
	case room == "hall" && id == "leftDoor": destination = "bedroom"
	case room == "hall" && id == "door": destination = "kitchen"
	case room == "kitchen" && id == "leftDoor": destination = "hall"
	case room == "corridor" && id == "leftDoor": destination = "kitchen"
	}
	var place Place
	arrival := Anchor{FloorY: 580}
	kind := DoorKindDoor
	duration := uint32(500)
	origin := PortalOriginNone
	fromFloor, toFloor := int8(0), int8(0)
	if destination != "" {
		place = t.game.places[destination]
		reciprocal := TargetID("leftDoor")
		if id == "leftDoor" { reciprocal = "door"; if room == "toilet" { reciprocal = "toiletDoor" } }
		for _, target := range place.Targets {
			if target.ID != reciprocal { continue }
			if reciprocal == "leftDoor" { arrival.WorldX = target.Bounds.X + target.Bounds.Width + 10 + place.MinX } else { arrival.WorldX = target.Bounds.X - 10 - place.MinX }
		}
	} else {
		if room == "kitchen" && id == "door" && !t.state.Actor.EffectiveOutfit().CanGoOutside() { return Decision{Refusal: RefusalBlocked} }
		if id == "school" && !t.state.Actor.EffectiveOutfit().CanEnterSchool() { return Decision{Refusal: RefusalBlocked} }
		if t.runtime.world == nil { return Decision{Refusal: RefusalNotReady} }
		resolved, err := t.runtime.world.Transition(t.Owner(), id, t.World().Calendar)
		if err != nil {
			if errors.Is(err, ErrPolicy) { return Decision{Refusal: RefusalBlocked} }
			if errors.Is(err, ErrNotReady) { return Decision{Refusal: RefusalNotReady} }
			t.err = fmt.Errorf("cannot resolve world transition: %w", err)
			return Decision{}
		}
		place, arrival = resolved.Destination, resolved.Arrival
		kind, duration, origin = resolved.Kind, resolved.DurationMS, resolved.PortalOrigin
		fromFloor, toFloor = resolved.FromFloor, resolved.ToFloor
		if kind == DoorKindLift {
			station := t.state.Profile.HomeStop
			if inst := t.runtime.instances[t.state.Place.Instance]; inst != nil && inst.place.Lift != nil { station = inst.place.Lift.Station }
			lift := t.runtime.liftLocked(station)
			if !lift.state.DoorsOpen || lift.state.CurrentFloor != fromFloor {
				if !lift.state.DoorsOpen {
					if lift.state.ToFloor == fromFloor { return Decision{Applied: true} }
					return Decision{Refusal: RefusalBusy}
				}
				dist := int(fromFloor) - int(lift.state.CurrentFloor)
				if dist < 0 { dist = -dist }
				t.liftCmd = &liftCommand{station: station, from: lift.state.CurrentFloor, to: fromFloor, durationMS: uint32(dist) * 1000}
				t.state.Actor.Direction = DirectionStill
				t.lease = time.Time{}
				return Decision{Applied: true}
			}
			t.liftCmd = &liftCommand{station: station, from: fromFloor, to: toFloor, durationMS: duration}
			cabin, err := t.runtime.world.Resolve(PlaceID(fmt.Sprintf("lift-%s", station)))
			if err != nil { t.err = fmt.Errorf("cannot resolve lift cabin: %w", err); return Decision{} }
			distance := int(toFloor) - int(fromFloor)
			if distance < 0 { distance = -distance }
			t.liftJourney = &liftJourney{
				destination: place,
				arrival: arrival,
				state: LiftState{Trip: lift.state.Trip + 1, FromFloor: fromFloor, ToFloor: toFloor,
					CurrentFloor: fromFloor, RemainingMS: uint32(distance) * 1000},
			}
			place, arrival, duration = cabin, Anchor{WorldX: 560, FloorY: cabin.FloorY}, 500
		}
		if duration == 0 || duration > 604800000 || kind < DoorKindDoor || kind > DoorKindLift { t.err = ErrInternal; return Decision{} }
		instance, err := makeInstance(place)
		if err != nil { t.err = err; return Decision{} }
		t.instance = instance
	}
	if !finite(arrival.WorldX) || arrival.WorldX < place.MinX || arrival.WorldX > place.MaxX || arrival.FloorY != place.FloorY { t.err = ErrInternal; return Decision{} }
	late := false
	if place.Room == "club" {
		if !t.state.Actor.EffectiveOutfit().CanTrain() { return Decision{Refusal: RefusalBlocked} }
		day := int64(t.state.GameTimeMS/1440000) % 7
		start := 600000.0
		if day == 5 { start = 1020000 } else if day != 1 && day != 3 { return Decision{Refusal: RefusalBlocked} }
		late = math.Mod(t.state.GameTimeMS, 1440000) >= start
		if late { kind, duration = DoorKindKnock, 1400 }
	}
	t.state.Core.Transition = &DoorState{Kind: kind, Target: id, Destination: place.ID, Arrival: arrival, Late: late, PortalOrigin: &origin, FromFloor: fromFloor, ToFloor: toFloor}
	t.destination = &place
	t.transitionDuration = duration
	t.state.Actor.Direction = DirectionStill
	t.lease = time.Time{}
	return Decision{Applied: true}
}

func advanceCore(t *Transaction, delta uint32) {
	state := t.state
	if sleep := state.Core.Rest.Sleep; sleep != nil {
		sleep.ElapsedMS += min(delta, sleep.DurationMS-sleep.ElapsedMS)
		if state.GameTimeMS >= sleep.TargetGameMS { state.Core.Rest.Sleep = nil }
	}
	if use := state.Inventory.Using; use != nil {
		if uint64(use.ElapsedMS)+uint64(delta) >= 1500 {
			used := state.Inventory.Slots[use.Slot]
			state.Inventory.Slots[use.Slot] = nil
			state.Inventory.Using = nil
			state.Inventory.Selected = nil
			if used != nil && state.Core.Cooking != nil &&
				((used.Item == ItemKindPie && state.Core.Cooking.Dish == CookedDishPie) ||
					(used.Item == ItemKindCookedPasta && state.Core.Cooking.Dish == CookedDishCookedPasta)) {
				state.Core.Cooking = nil
			}
		} else { use.ElapsedMS += delta }
	}
	if wash := state.Core.Wash; wash != nil {
		if uint64(wash.ElapsedMS)+uint64(delta) >= 2000 { state.Core.Wash = nil } else { wash.ElapsedMS += delta }
	}
	for remaining := delta; remaining > 0; {
		if state.Core.Transition == nil {
			if state.Place.Room != "lift" || state.Place.Lift == nil || t.liftJourney == nil { break }
			lift := state.Place.Lift
			step := min(remaining, lift.RemainingMS)
			lift.RemainingMS -= step
			remaining -= step
			distance := int(lift.ToFloor) - int(lift.FromFloor)
			way := 1
			if distance < 0 { distance = -distance; way = -1 }
			lift.CurrentFloor = lift.FromFloor + int8(way*(distance-int((lift.RemainingMS+999)/1000)))
			lift.DoorsOpen = lift.RemainingMS == 0
			if !lift.DoorsOpen { break }
			instance, err := makeInstance(t.liftJourney.destination)
			if err != nil { t.err = fmt.Errorf("cannot prepare lift arrival: %w", err); return }
			t.instance = instance
			t.destination = &t.liftJourney.destination
			t.transitionDuration = 500
			state.Core.Transition = &DoorState{Kind: DoorKindLift, Target: "door", Destination: t.destination.ID,
				Arrival: t.liftJourney.arrival, FromFloor: lift.FromFloor, ToFloor: lift.ToFloor}
			state.Actor.Direction = DirectionStill
			state.Actor.Running = false
			t.lease = time.Time{}
			continue
		}
		transition := state.Core.Transition
		duration := t.transitionDuration
		if duration == 0 { duration = 500 }
		step := min(remaining, duration-transition.ElapsedMS)
		transition.ElapsedMS += step
		remaining -= step
		if transition.ElapsedMS >= duration && t.destination != nil {
			before := t.Owner()
			state.Place = projectPlace(*t.destination)
			t.runtime.syncPublicPlaceLocked(&state.Place, state.GameTimeMS)
			if state.Place.Room == "lift" && t.liftJourney != nil { state.Place.Lift = copyValue(&t.liftJourney.state) }
			state.Actor.WorldX, state.Actor.FloorY = transition.Arrival.WorldX, transition.Arrival.FloorY
			state.Actor.Pose = PoseStand
			if transition.Kind == DoorKindLift { state.Actor.JumpMS = 0 }
			state.Actor.Seat = nil
			state.Entry++
			if transition.PortalOrigin != nil && *transition.PortalOrigin != PortalOriginNone {
				state.Core.Navigation = &NavigationState{Origin: *transition.PortalOrigin}
			}
			state.Core.Transition = nil
			state.Core.Holders = nil
			if state.Place.Room == "club" { phase := ClubPhaseGreeting; if transition.Late { phase = ClubPhasePenalty }; state.Core.Club = ClubState{Phase: phase, FromX: state.Actor.WorldX, Practice: PracticeState{Phase: PracticePhaseIdle}} }
			t.lifecycle(LifecycleKindPlaceCommitted, &before, t.World().Calendar)
			if t.err != nil { return }
		} else {
			break
		}
	}
	if state.Core.Restaurant.Step == RestaurantStepCooking {
		state.Core.Restaurant.LeftMS -= min(delta, state.Core.Restaurant.LeftMS)
		if state.Core.Restaurant.LeftMS == 0 { state.Core.Restaurant.Step = RestaurantStepServed }
	}
	if eating := state.Core.Restaurant.Eating; eating != nil {
		if uint64(eating.ElapsedMS)+uint64(delta) >= 1500 {
			state.Core.Restaurant.Eating = nil
			if len(state.Core.Restaurant.Dishes) > 0 {
				state.Core.Restaurant.Dishes = state.Core.Restaurant.Dishes[1:]
			}
			if len(state.Core.Restaurant.Dishes) == 0 {
				state.Core.Restaurant = RestaurantState{Step: RestaurantStepNone}
			}
		} else {
			eating.ElapsedMS += delta
		}
	}
	advanceClub(t, uint32(min(t.clubReal.Milliseconds(), int64(604800000))))
	if state.Actor.Pose == PoseJump && state.Actor.JumpMS == 0 { state.Actor.Pose = PoseStand }
}
