package meet

import (
	"fmt"
	"slices"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
	"google.golang.org/protobuf/encoding/protowire"
	"google.golang.org/protobuf/proto"
)

func ToDomainIntent(value *meetv2.GameplayIntent, codecs []IntentCodec, regs []gameplay.Registration) (gameplay.IntentEnvelope, error) {
	if value == nil || value.Generation == 0 || value.Generation > gameplay.MaxSafeCounter || value.Request == 0 || value.Request > gameplay.MaxSafeCounter || value.Entry > gameplay.MaxSafeCounter { return gameplay.IntentEnvelope{}, gameplay.ErrPolicy }
	message := value.ProtoReflect()
	field := message.WhichOneof(message.Descriptor().Oneofs().ByName("body"))
	if field == nil { return gameplay.IntentEnvelope{}, gameplay.ErrPolicy }
	kind := gameplay.IntentKind(field.Number())
	for _, reg := range regs {
		if reg.Kind != kind { continue }
		for _, codec := range codecs {
			if codec.Kind != kind || codec.Domain != reg.Domain || reg.Decode == nil { continue }
			bytes, err := proto.Marshal(message.Get(field).Message().Interface())
			if err != nil { return gameplay.IntentEnvelope{}, fmt.Errorf("cannot read intent body: %w", err) }
			if uint32(len(bytes)) > codec.MaxPayloadBytes { return gameplay.IntentEnvelope{}, gameplay.ErrPolicy }
			body, decodeErr := reg.Decode(bytes)
			if decodeErr != nil { return gameplay.IntentEnvelope{}, fmt.Errorf("cannot decode domain intent: %w", decodeErr) }
			if body == nil || body.Kind() != kind { return gameplay.IntentEnvelope{}, gameplay.ErrInternal }
			return gameplay.IntentEnvelope{Generation: gameplay.Generation(value.Generation), Request: gameplay.Request(value.Request), Entry: gameplay.Entry(value.Entry), Body: body}, nil
		}
		return gameplay.IntentEnvelope{}, gameplay.ErrInternal
	}
	return gameplay.IntentEnvelope{}, gameplay.ErrNotReady
}

func decodeCore(kind gameplay.IntentKind, bytes []byte) (gameplay.Intent, error) {
	frame := protowire.AppendTag(nil, protowire.Number(kind), protowire.BytesType)
	frame = protowire.AppendBytes(frame, bytes)
	value := &meetv2.GameplayIntent{}
	if err := proto.Unmarshal(frame, value); err != nil { return nil, fmt.Errorf("cannot decode core payload: %w", err) }
	switch body := value.Body.(type) {
	case *meetv2.GameplayIntent_CombatSelect:
		return gameplay.CombatSelectIntent{Slot: gameplay.CombatSlot(body.CombatSelect.Slot), Move: gameplay.CombatMove(body.CombatSelect.Move)}, nil
	case *meetv2.GameplayIntent_CombatUse:
		return gameplay.CombatUseIntent{Slot: gameplay.CombatSlot(body.CombatUse.Slot), TargetID: body.CombatUse.TargetId}, nil
	case *meetv2.GameplayIntent_Move:
		if body.Move.Direction < -1 || body.Move.Direction > 1 || (body.Move.Running && body.Move.Direction == 0) { return nil, gameplay.ErrPolicy }
		return gameplay.MoveIntent{Direction: gameplay.Direction(body.Move.Direction), Running: body.Move.Running}, nil
	case *meetv2.GameplayIntent_Jump: return gameplay.JumpIntent{}, nil
	case *meetv2.GameplayIntent_UseTarget:
		id, err := gameplay.ParseTargetID(body.UseTarget.TargetId); if err != nil { return nil, fmt.Errorf("cannot parse target: %w", err) }; return gameplay.UseTargetIntent{TargetID: id}, nil
	case *meetv2.GameplayIntent_Sit:
		seat := []gameplay.TrainSeat{"", gameplay.TrainSeatSeat1, gameplay.TrainSeatSeat2, gameplay.TrainSeatSeat3, gameplay.TrainSeatSeat4}
		if body.Sit.Seat < 1 || body.Sit.Seat > 4 { return nil, gameplay.ErrPolicy }
		return gameplay.SitIntent{Seat: seat[body.Sit.Seat]}, nil
	case *meetv2.GameplayIntent_Stand: return gameplay.StandIntent{}, nil
	case *meetv2.GameplayIntent_SelectSlot:
		if body.SelectSlot.Slot > 3 { return nil, gameplay.ErrPolicy }; return gameplay.SelectSlotIntent{Slot: uint8(body.SelectSlot.Slot)}, nil
	case *meetv2.GameplayIntent_UseSelected:
		if body.UseSelected.Action < 1 || body.UseSelected.Action > 3 { return nil, gameplay.ErrPolicy }; return gameplay.UseSelectedIntent{Action: gameplay.SelectedAction(body.UseSelected.Action)}, nil
	case *meetv2.GameplayIntent_Pause: return gameplay.PauseIntent{}, nil
	case *meetv2.GameplayIntent_Resume: return gameplay.ResumeIntent{}, nil
	case *meetv2.GameplayIntent_EditProfile:
		profile, err := toDomainProfile(body.EditProfile.Profile); if err != nil { return nil, fmt.Errorf("cannot decode profile edit: %w", err) }; return gameplay.EditProfileIntent{Profile: profile}, nil
	case *meetv2.GameplayIntent_ReturnSource:
		source, err := gameplay.ParseSourceID(body.ReturnSource.SourceId); if err != nil { return nil, fmt.Errorf("cannot parse return source: %w", err) }; return gameplay.ReturnSourceIntent{SourceID: source}, nil
	case *meetv2.GameplayIntent_GiveFive:
		if body.GiveFive.To == 0 || body.GiveFive.To > gameplay.MaxSafeCounter { return nil, gameplay.ErrPolicy }; return gameplay.GiveFiveIntent{To: body.GiveFive.To}, nil
	case *meetv2.GameplayIntent_Restaurant:
		intent := gameplay.RestaurantIntent{Action: gameplay.RestaurantAction(body.Restaurant.Action)}
		if body.Restaurant.Dish != nil { dish := gameplay.Dish(*body.Restaurant.Dish); intent.Dish = &dish }
		if intent.Action < 1 || intent.Action > 6 || (intent.Action == gameplay.RestaurantActionToggle) != (intent.Dish != nil) { return nil, gameplay.ErrPolicy }
		return intent, nil
	case *meetv2.GameplayIntent_Club:
		intent := gameplay.ClubIntent{Action: gameplay.ClubAction(body.Club.Action)}
		if body.Club.Move != nil { move := gameplay.BjjMove(*body.Club.Move); intent.Move = &move }
		if intent.Action < 1 || intent.Action > 5 || (intent.Action == gameplay.ClubActionChoose) != (intent.Move != nil) { return nil, gameplay.ErrPolicy }
		return intent, nil
	}
	return nil, gameplay.ErrPolicy
}

func toDomainProfile(value *meetv2.GameplayProfile) (gameplay.GameplayProfile, error) {
	if value == nil || value.Age > 50 || value.Floor > 5 { return gameplay.GameplayProfile{}, gameplay.ErrPolicy }
	gender := gameplay.Gender("")
	if value.Gender == meetv2.Gender_GENDER_GIRL { gender = gameplay.GenderGirl } else if value.Gender == meetv2.Gender_GENDER_BOY { gender = gameplay.GenderBoy }
	profile := gameplay.GameplayProfile{Gender: gender, Age: uint8(value.Age), Kimono: gameplay.Kimono(value.Kimono), HomeStop: gameplay.Station(value.HomeStop), Floor: uint8(value.Floor)}
	if value.Belt != nil {
		belts := []gameplay.Belt{"", gameplay.BeltNone, gameplay.BeltWhite, gameplay.BeltGreyWhite}
		if *value.Belt < 1 || *value.Belt > 3 { return gameplay.GameplayProfile{}, gameplay.ErrPolicy }
		belt := belts[*value.Belt]; profile.Belt = &belt
	}
	if err := gameplay.ValidateProfile(profile); err != nil { return gameplay.GameplayProfile{}, fmt.Errorf("cannot validate gameplay profile: %w", err) }
	return profile, nil
}

func ToDomainSeed(value *meetv2.CreateGame, codecs []OwnerCodec) (gameplay.BootstrapSeed, error) {
	if value == nil || value.Inventory == nil { return gameplay.BootstrapSeed{}, gameplay.ErrPolicy }
	profile, err := toDomainProfile(value.Profile)
	if err != nil { return gameplay.BootstrapSeed{}, fmt.Errorf("cannot decode seed profile: %w", err) }
	seed := gameplay.BootstrapSeed{SoloTimeMS: value.SoloTimeMs, Profile: profile}
	for _, slot := range value.Inventory.Slots {
		if slot == nil || slot.Index > 3 || seed.Inventory.Slots[slot.Index] != nil { return gameplay.BootstrapSeed{}, gameplay.ErrInvalidSeed }
		entry, err := toDomainEntry(slot, codecs)
		if err != nil { return gameplay.BootstrapSeed{}, fmt.Errorf("cannot decode seed entry: %w", err) }
		seed.Inventory.Slots[slot.Index] = &entry
	}
	if selected := value.Inventory.Selected; selected != nil {
		if *selected > 3 { return gameplay.BootstrapSeed{}, gameplay.ErrInvalidSeed }
		slot := uint8(*selected); seed.Inventory.Selected = &slot
	}
	if use := value.Inventory.Using; use != nil {
		if use.Slot > 3 || use.ElapsedMs >= 1500 { return gameplay.BootstrapSeed{}, gameplay.ErrInvalidSeed }
		seed.Inventory.Using = &gameplay.ItemUse{Slot: uint8(use.Slot), ElapsedMS: use.ElapsedMs}
	}
	if cache := value.Inventory.KitchenWater; cache != nil {
		if cache.RemainingSips > 11 { return gameplay.BootstrapSeed{}, gameplay.ErrInvalidSeed }
		source := "kitchen.fridge.waterBottle"
		entry, err := toDomainEntry(&meetv2.InventorySlot{Item: "waterBottle", SourceId: &source, Details: &meetv2.InventorySlot_WaterBottle{WaterBottle: &meetv2.WholeBottle{RemainingSips: cache.RemainingSips}}}, codecs)
		if err != nil { return gameplay.BootstrapSeed{}, fmt.Errorf("cannot decode returned kitchen source: %w", err) }
		seed.ReturnedSources = []gameplay.InventoryEntry{entry}
	}
	return seed, nil
}

func toDomainEntry(slot *meetv2.InventorySlot, codecs []OwnerCodec) (gameplay.InventoryEntry, error) {
	item, err := gameplay.ParseItemKind(slot.Item)
	if err != nil { return gameplay.InventoryEntry{}, fmt.Errorf("cannot parse inventory item: %w", err) }
	entry := gameplay.InventoryEntry{Item: item}
	if slot.SourceId != nil {
		source, err := gameplay.ParseSourceID(*slot.SourceId); if err != nil { return gameplay.InventoryEntry{}, fmt.Errorf("cannot parse inventory source: %w", err) }; entry.SourceID = &source
	}
	if slot.Details != nil {
		field := slot.ProtoReflect().WhichOneof(slot.ProtoReflect().Descriptor().Oneofs().ByName("details"))
		for _, codec := range codecs {
			for _, arm := range codec.EntryArms {
				if field != nil && arm == field.Number() && codec.DecodeEntry != nil {
					decoded, err := codec.DecodeEntry(slot); if err != nil { return gameplay.InventoryEntry{}, fmt.Errorf("cannot decode whole entry: %w", err) }
					if decoded.Item != entry.Item || decoded.Details == nil || decoded.Details.Domain() != codec.Domain { return gameplay.InventoryEntry{}, gameplay.ErrPolicy }
					if (decoded.SourceID == nil) != (entry.SourceID == nil) || (decoded.SourceID != nil && *decoded.SourceID != *entry.SourceID) { return gameplay.InventoryEntry{}, gameplay.ErrPolicy }
					decoded.SourceID = entry.SourceID
					return decoded, nil
				}
			}
		}
		return gameplay.InventoryEntry{}, gameplay.ErrNotReady
	}
	if entry.Item == "waterBottle" { return gameplay.InventoryEntry{}, gameplay.ErrNotReady }
	return entry, nil
}

func toWireProfile(value gameplay.GameplayProfile) *meetv2.GameplayProfile {
	gender := meetv2.Gender_GENDER_BOY
	if value.Gender == gameplay.GenderGirl { gender = meetv2.Gender_GENDER_GIRL }
	result := &meetv2.GameplayProfile{Gender: gender, Age: uint32(value.Age), Kimono: string(value.Kimono), HomeStop: string(value.HomeStop), Floor: uint32(value.Floor)}
	if value.Belt != nil {
		belt := meetv2.Belt_BELT_UNSPECIFIED
		switch *value.Belt { case gameplay.BeltNone: belt = meetv2.Belt_BELT_NONE; case gameplay.BeltWhite: belt = meetv2.Belt_BELT_WHITE; case gameplay.BeltGreyWhite: belt = meetv2.Belt_BELT_GREY_WHITE }
		result.Belt = &belt
	}
	return result
}

// a character that never walked has no side; the browser shows it facing right
func wireFacing(value gameplay.Direction) meetv2.Facing {
	switch value {
	case gameplay.DirectionLeft: return meetv2.Facing_FACING_LEFT
	case gameplay.DirectionRight: return meetv2.Facing_FACING_RIGHT
	default: return meetv2.Facing_FACING_UNSPECIFIED
	}
}

func ToWireOwner(value gameplay.OwnerSnapshot, codecs []OwnerCodec) (*meetv2.OwnerSnapshot, error) {
	result := &meetv2.OwnerSnapshot{Generation: uint64(value.Generation), Sequence: uint64(value.Sequence), AppliedRequest: uint64(value.AppliedRequest), Entry: uint64(value.Entry), GameTimeMs: value.GameTimeMS,
		Profile: toWireProfile(value.Profile), Paused: value.Paused, Place: toWirePlace(value.Place), Core: toWireCore(value.Core),
		Actor: &meetv2.ActorState{WorldX: value.Actor.WorldX, FloorY: value.Actor.FloorY, Pose: meetv2.Pose(value.Actor.Pose), Direction: int32(value.Actor.Direction), JumpMs: value.Actor.JumpMS, PushUpMs: value.Actor.PushUpMS, KimonoOn: value.Actor.KimonoOn, Running: value.Actor.Running, Facing: wireFacing(value.Actor.Facing)}, Inventory: &meetv2.InventoryState{}}
	if value.Actor.EffectiveOutfit() == gameplay.OutfitSchoolUniform { outfit := meetv2.Outfit_OUTFIT_SCHOOL_UNIFORM; result.Actor.Outfit = &outfit }
	if value.Actor.Seat != nil { seat := wireSeat(*value.Actor.Seat); result.Actor.Seat = &seat }
	for index, entry := range value.Inventory.Slots {
		if entry == nil { continue }
		slot := &meetv2.InventorySlot{Index: uint32(index), Item: entry.Item.String()}
		if entry.SourceID != nil { source := entry.SourceID.String(); slot.SourceId = &source }
		if entry.Details != nil {
			found := false
			for _, codec := range codecs {
				if codec.Domain != entry.Details.Domain() || codec.EncodeEntry == nil { continue }
				encoded, err := codec.EncodeEntry(*entry)
				if err != nil { return nil, fmt.Errorf("cannot encode whole entry: %w", err) }
				if encoded == nil || encoded.Details == nil { return nil, gameplay.ErrInternal }
				field := encoded.ProtoReflect().WhichOneof(encoded.ProtoReflect().Descriptor().Oneofs().ByName("details"))
				if field == nil || !slices.Contains(codec.EntryArms, field.Number()) { return nil, gameplay.ErrInternal }
				slot.Details = encoded.Details; found = true
			}
			if !found { return nil, gameplay.ErrNotReady }
		}
		result.Inventory.Slots = append(result.Inventory.Slots, slot)
	}
	if value.Inventory.Selected != nil { slot := uint32(*value.Inventory.Selected); result.Inventory.Selected = &slot }
	if value.Inventory.Using != nil { result.Inventory.Using = &meetv2.ItemUse{Slot: uint32(value.Inventory.Using.Slot), ElapsedMs: value.Inventory.Using.ElapsedMS} }
	for _, source := range value.Sources { result.Sources = append(result.Sources, &meetv2.SourceState{SourceId: source.SourceID.String(), Owned: source.Owned, Open: source.Open, ReadyAtGameMs: source.ReadyAtGameMS}) }
	for _, activity := range value.Activities { result.Activities = append(result.Activities, &meetv2.ActivityState{Id: activity.ID, ElapsedMs: activity.ElapsedMS, Phase: activity.Phase, Progress: activity.Progress}) }
	for _, state := range value.Domains {
		if state == nil { return nil, gameplay.ErrInternal }
		found := false
		for _, codec := range codecs {
			if codec.Domain != state.Domain() || codec.Encode == nil { continue }
			encoded, err := codec.Encode(state); if err != nil { return nil, fmt.Errorf("cannot encode private domain: %w", err) }; if encoded == nil { return nil, gameplay.ErrInternal }
			field := encoded.ProtoReflect().WhichOneof(encoded.ProtoReflect().Descriptor().Oneofs().ByName("value"))
			if field == nil || field.Number() != codec.StateArm || proto.Size(encoded) > 64 { return nil, gameplay.ErrInternal }
			result.Domains = append(result.Domains, encoded); found = true
		}
		if !found { return nil, gameplay.ErrNotReady }
	}
	return result, nil
}

func wireSeat(value gameplay.TrainSeat) meetv2.TrainSeat {
	switch value { case gameplay.TrainSeatSeat1: return meetv2.TrainSeat_TRAIN_SEAT_ONE; case gameplay.TrainSeatSeat2: return meetv2.TrainSeat_TRAIN_SEAT_TWO; case gameplay.TrainSeatSeat3: return meetv2.TrainSeat_TRAIN_SEAT_THREE; case gameplay.TrainSeatSeat4: return meetv2.TrainSeat_TRAIN_SEAT_FOUR }
	return meetv2.TrainSeat_TRAIN_SEAT_UNSPECIFIED
}
func toWirePlace(value gameplay.PlaceState) *meetv2.PlaceState {
	place := &meetv2.PlaceState{Room: value.Room.String(), Instance: value.Instance.String(), Width: value.Width, FloorY: value.FloorY, MinX: value.MinX, MaxX: value.MaxX}
	for _, target := range value.Targets {
		place.Targets = append(place.Targets, &meetv2.TargetSpec{Id: target.ID.String(), Bounds: &meetv2.Box{X: target.Bounds.X, Y: target.Bounds.Y, Width: target.Bounds.Width, Height: target.Bounds.Height}, CenterX: target.CenterX, CenterY: target.CenterY, Reach: target.Reach, ReachKind: meetv2.ReachKind(target.ReachKind), Enabled: target.Enabled})
	}
	for _, seat := range value.Seats {
		encoded := &meetv2.SeatState{Seat: wireSeat(seat.Seat), Occupant: meetv2.OccupantKind(seat.Occupant), PublicPlayerId: seat.PublicPlayerID, Npc: seat.NPC}
		if seat.Anchor != nil { encoded.Anchor = &meetv2.Anchor{WorldX: seat.Anchor.WorldX, FloorY: seat.Anchor.FloorY} }
		place.Seats = append(place.Seats, encoded)
	}
	if value.Journey != nil { place.Journey = &meetv2.JourneyState{Train: value.Journey.Train, CurrentStop: string(value.Journey.CurrentStop), DoorsOpen: value.Journey.DoorsOpen, NextEventGameMs: value.Journey.NextEventGameMS} }
	if value.Lift != nil { place.Lift = &meetv2.LiftState{Trip: value.Lift.Trip, FromFloor: int32(value.Lift.FromFloor), ToFloor: int32(value.Lift.ToFloor), CurrentFloor: int32(value.Lift.CurrentFloor), RemainingMs: value.Lift.RemainingMS, DoorsOpen: value.Lift.DoorsOpen} }
	for _, npc := range value.NPCs {
		encoded := &meetv2.NpcState{Id: npc.ID, Picture: npc.Picture, WorldX: npc.WorldX}
		if npc.Seat != nil { seat := wireSeat(*npc.Seat); encoded.Seat = &seat }
		if npc.Motion != nil { encoded.Motion = toWireMotion(*npc.Motion) }
		place.Npcs = append(place.Npcs, encoded)
	}
	return place
}

func toWireMotion(value gameplay.PublicMotion) *meetv2.PublicMotion {
	return &meetv2.PublicMotion{Kind: meetv2.MotionKind(value.Kind), ElapsedMs: value.ElapsedMS, DurationMs: value.DurationMS, FloorY: value.FloorY, SizeShare: value.SizeShare}
}

func toWireCore(value gameplay.CoreState) *meetv2.CoreState {
	core := &meetv2.CoreState{Rest: &meetv2.RestState{Kind: meetv2.RestKind(value.Rest.Kind), PreRestX: value.Rest.PreRestX, ToiletOpen: value.Rest.ToiletOpen},
		Restaurant: &meetv2.RestaurantState{Step: meetv2.RestaurantStep(value.Restaurant.Step), LeftMs: value.Restaurant.LeftMS},
		Club: &meetv2.ClubState{Phase: meetv2.ClubPhase(value.Club.Phase), PushUps: uint32(value.Club.PushUps), RepeatMs: uint32(value.Club.RepeatMS), WarmUpMs: value.Club.WarmUpMS, FromX: value.Club.FromX, GatherMs: value.Club.GatherMS, GreetingMs: value.Club.GreetingMS,
			Practice: &meetv2.PracticeState{Phase: meetv2.PracticePhase(value.Club.Practice.Phase), ElapsedMs: value.Club.Practice.ElapsedMS, CorrectCount: uint32(value.Club.Practice.CorrectCount), Feedback: meetv2.PracticeFeedback(value.Club.Practice.Feedback)}}}
	if value.Club.Practice.Move != nil { move := meetv2.BjjMove(*value.Club.Practice.Move); core.Club.Practice.Move = &move }
	for _, holder := range value.Holders {
		for index, name := range []gameplay.HolderID{gameplay.HolderIDBedsideTable, gameplay.HolderIDWardrobe, gameplay.HolderIDFridge, gameplay.HolderIDWallCabinet, gameplay.HolderIDBaseCabinet, gameplay.HolderIDWashCabinet} { if holder == name { core.Holders = append(core.Holders, meetv2.HolderId(index+1)) } }
	}
	if value.Rest.Sleep != nil { core.Rest.Sleep = &meetv2.SleepState{TargetGameMs: value.Rest.Sleep.TargetGameMS, ElapsedMs: value.Rest.Sleep.ElapsedMS, DurationMs: value.Rest.Sleep.DurationMS, Nap: value.Rest.Sleep.Nap} }
	if value.Cooking != nil { core.Cooking = &meetv2.CookingState{Dish: meetv2.CookedDish(value.Cooking.Dish), ReadyAtGameMs: value.Cooking.ReadyAtGameMS} }
	if value.Wash != nil { core.Wash = &meetv2.WashState{Part: meetv2.WashPart(value.Wash.Part), ElapsedMs: value.Wash.ElapsedMS} }
	for _, dish := range value.Restaurant.Dishes { core.Restaurant.Dishes = append(core.Restaurant.Dishes, meetv2.Dish(dish)) }
	if value.Restaurant.Eating != nil { core.Restaurant.Eating = &meetv2.TableUse{Dish: meetv2.Dish(value.Restaurant.Eating.Dish), ElapsedMs: value.Restaurant.Eating.ElapsedMS} }
	if value.Transition != nil {
		transition := value.Transition
		core.Transition = &meetv2.DoorState{Kind: meetv2.DoorKind(transition.Kind), Target: transition.Target.String(), Destination: transition.Destination.String(), ElapsedMs: transition.ElapsedMS, FromFloor: int32(transition.FromFloor), ToFloor: int32(transition.ToFloor), Late: transition.Late, Arrival: &meetv2.Anchor{WorldX: transition.Arrival.WorldX, FloorY: transition.Arrival.FloorY}}
		if transition.PortalOrigin != nil { origin := meetv2.PortalOrigin(*transition.PortalOrigin); core.Transition.PortalOrigin = &origin }
	}
	if value.Navigation != nil {
		core.Navigation = &meetv2.NavigationState{Origin: meetv2.PortalOrigin(value.Navigation.Origin)}
		if retained := value.Navigation.RetainedTrain; retained != nil { core.Navigation.RetainedTrain = &meetv2.RetainedTrainArrival{Train: string(retained.Train), OriginGameMs: retained.OriginGameMS, Stop: string(retained.Stop), RemainingOpenGameMs: retained.RemainingOpenGameMS, Publishable: retained.Publishable} }
	}
	if state := value.Combat; state != nil {
		core.Combat = &meetv2.CombatState{Attack: meetv2.CombatMove(state.Attack), Defense: meetv2.CombatMove(state.Defense)}
		if e := state.Active; e != nil {
			active := &meetv2.CombatExchange{Id: e.ID, OpponentId: e.OpponentID, Role: meetv2.CombatRole(e.Role),
				Phase: meetv2.CombatPhase(e.Phase), ElapsedMs: e.ElapsedMS, DurationMs: e.DurationMS, Result: meetv2.CombatResult(e.Result)}
			if e.Move != nil { move := meetv2.CombatMove(*e.Move); active.Move = &move }
			if e.IncomingMove != nil { move := meetv2.CombatMove(*e.IncomingMove); active.IncomingMove = &move }
			core.Combat.Active = active
		}
		if hold := state.Hold; hold != nil {
			core.Combat.Hold = &meetv2.CombatHold{Id: hold.ID, PartnerId: hold.PartnerID, Position: meetv2.CombatPosition(hold.Position), Top: hold.Top, IdleMs: hold.IdleMS}
			if hold.Attack != nil { move := meetv2.CombatMove(*hold.Attack); core.Combat.Hold.Attack = &move }
			if hold.Defense != nil { move := meetv2.CombatMove(*hold.Defense); core.Combat.Hold.Defense = &move }
		}
	}
	return core
}

func ToWireResult(value gameplay.IntentResult) (*meetv2.IntentResult, error) {
	result := &meetv2.IntentResult{Generation: uint64(value.Generation), Request: uint64(value.Request), Status: meetv2.IntentStatus(value.Status), OwnerSequence: uint64(value.OwnerSequence)}
	if value.Refusal != nil { refusal := meetv2.Refusal(*value.Refusal); result.Refusal = &refusal }
	return result, nil
}
func ToWireSession(value gameplay.SessionView) (*meetv2.Session, error) {
	return &meetv2.Session{Epoch: value.Epoch, Sequence: uint64(value.Sequence), Mode: meetv2.ClockMode(value.Mode), GameTimeMs: &value.GameTimeMS, Generation: uint64(value.Generation)}, nil
}
func ToWirePublic(value gameplay.PublicSnapshot) (*meetv2.Players, error) {
	result := &meetv2.Players{Generation: uint64(value.Generation), Sequence: uint64(value.Sequence), Entry: uint64(value.Entry)}
	if value.World != nil { result.World = toWirePlace(*value.World) }
	for _, player := range value.Players {
		profile := toWireProfile(gameplay.GameplayProfile{Gender: player.Gender, Age: player.Age, Kimono: player.Kimono, Belt: player.Belt})
		character := &meetv2.Character{X: &player.X, Pose: meetv2.Pose(player.Pose), Gender: profile.Gender, Age: profile.Age, Kimono: profile.Kimono, Belt: profile.Belt, Busy: player.Busy, PushUpMs: player.PushUpMS, Facing: wireFacing(player.Facing)}
		if player.Outfit == gameplay.OutfitSchoolUniform { outfit := meetv2.Outfit_OUTFIT_SCHOOL_UNIFORM; character.Outfit = &outfit; character.Belt = nil }
		if player.Outfit == gameplay.OutfitHome { outfit := meetv2.Outfit_OUTFIT_HOME; character.Outfit = &outfit; character.Belt = nil }
		if player.Seat != nil { seat := wireSeat(*player.Seat); character.Seat = &seat }
		if player.Motion != nil { character.Motion = toWireMotion(*player.Motion) }
		if e := player.Combat; e != nil {
			character.Combat = &meetv2.PublicCombat{Id: e.ID, Phase: meetv2.CombatPhase(e.Phase), ElapsedMs: e.ElapsedMS,
				DurationMs: e.DurationMS, Result: meetv2.CombatResult(e.Result), Role: meetv2.CombatRole(e.Role)}
			if e.Move != nil { move := meetv2.CombatMove(*e.Move); character.Combat.Move = &move }
		}
		if hold := player.CombatHold; hold != nil {
			character.CombatHold = &meetv2.PublicCombatHold{Id: hold.ID, Position: meetv2.CombatPosition(hold.Position), Top: hold.Top}
		}
		result.Players = append(result.Players, &meetv2.OtherPlayer{Id: player.ID, Character: character})
	}
	return result, nil
}
