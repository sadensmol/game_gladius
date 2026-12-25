package gameplay

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
)

var ErrPolicy = errors.New("invalid gameplay input")
var ErrInternal = errors.New("gameplay operation failed")
var ErrNotReady = errors.New("gameplay bindings unavailable")
var ErrInvalidSeed = errors.New("invalid inventory seed")

type candidateFailure struct { cause error }
func (e candidateFailure) Error() string { return "cannot complete gameplay operation" }
func (e candidateFailure) Unwrap() error { return e.cause }
func (e candidateFailure) Is(target error) bool { return target == ErrInternal }

var identifierPattern = regexp.MustCompile(`^[A-Za-z0-9_.-]+$`)
var ownerPattern = regexp.MustCompile(`^[0-9a-f]{32}$`)

func validIdentifier(value string, limit int) bool {
	return len(value) > 0 && len(value) <= limit && identifierPattern.MatchString(value)
}

func finite(value float64) bool { return !math.IsNaN(value) && !math.IsInf(value, 0) }

func ValidateProfile(value GameplayProfile) error {
	if (value.Gender != GenderGirl && value.Gender != GenderBoy) || value.Age < 3 || value.Age > 50 || value.Floor < 1 || value.Floor > 5 {
		return ErrPolicy
	}
	if !slices.Contains([]Kimono{KimonoNone, KimonoWhite, KimonoBlue, KimonoLightBlue, KimonoBlack, KimonoGrey, KimonoYellow, KimonoOrange, KimonoRed, KimonoGreen, KimonoPink}, value.Kimono) {
		return ErrPolicy
	}
	if value.Belt != nil && !slices.Contains([]Belt{BeltNone, BeltWhite, BeltGreyWhite}, *value.Belt) { return ErrPolicy }
	if !slices.Contains([]Station{StationVarketili, StationSamgori, StationIsani, StationAragveli300, StationAvlabari, StationLibertySquare, StationRustaveli, StationMarjanishvili, StationStationSquare, StationTsereteli, StationTechnicalUniversity}, value.HomeStop) { return ErrPolicy }
	return nil
}

func validateCoreIntent(intent Intent) error {
	switch value := intent.(type) {
	case MoveIntent:
		if value.Direction < -1 || value.Direction > 1 || (value.Running && value.Direction == DirectionStill) { return ErrPolicy }
	case UseTargetIntent:
		if !validIdentifier(value.TargetID.String(), 24) { return ErrPolicy }
	case SitIntent:
		if !slices.Contains([]TrainSeat{TrainSeatSeat1, TrainSeatSeat2, TrainSeatSeat3, TrainSeatSeat4}, value.Seat) { return ErrPolicy }
	case SelectSlotIntent:
		if value.Slot > 3 { return ErrPolicy }
	case UseSelectedIntent:
		if value.Action < SelectedActionEat || value.Action > SelectedActionWashHands { return ErrPolicy }
	case EditProfileIntent:
		return ValidateProfile(value.Profile)
	case ReturnSourceIntent:
		if !validIdentifier(value.SourceID.String(), 40) { return ErrPolicy }
	case GiveFiveIntent:
		if value.To == 0 || value.To > MaxSafeCounter { return ErrPolicy }
	case RestaurantIntent:
		if value.Action < RestaurantActionOpen || value.Action > RestaurantActionTakeaway || (value.Action == RestaurantActionToggle) != (value.Dish != nil) { return ErrPolicy }
		if value.Dish != nil && (*value.Dish < DishBurger || *value.Dish > DishApplePie) { return ErrPolicy }
	case ClubIntent:
		if value.Action < ClubActionPushUp || value.Action > ClubActionChoose || (value.Action == ClubActionChoose) != (value.Move != nil) { return ErrPolicy }
		if value.Move != nil && (*value.Move < BjjMoveFrame || *value.Move > BjjMoveHipSwitch) { return ErrPolicy }
	case CombatSelectIntent:
		if (value.Slot != CombatSlotAttack && value.Slot != CombatSlotDefense) ||
			(value.Slot == CombatSlotAttack && !value.Move.attacks()) || (value.Slot == CombatSlotDefense && !value.Move.defends()) { return ErrPolicy }
	case CombatUseIntent:
		if (value.Slot != CombatSlotAttack && value.Slot != CombatSlotDefense) ||
			(value.TargetID != nil && (*value.TargetID == 0 || *value.TargetID > MaxSafeCounter)) { return ErrPolicy }
	case JumpIntent, StandIntent, PauseIntent, ResumeIntent:
	default:
		if intent == nil { return ErrPolicy }
	}
	return nil
}

func (r *Runtime) validateInventory(value InventoryState) error {
	seen := map[SourceID]bool{}
	for _, entry := range value.Slots {
		if entry == nil { continue }
		if entry.SourceID != nil {
			if seen[*entry.SourceID] { return ErrInvalidSeed }
			seen[*entry.SourceID] = true
			reg, ok := r.sources[*entry.SourceID]
			if !ok { return ErrInvalidSeed }
			if reg.Item != entry.Item || reg.Policy != SourcePolicyExclusive { return ErrInvalidSeed }
			if err := reg.Validate(*entry); err != nil { return fmt.Errorf("cannot validate entry: %w", ErrInvalidSeed) }
		} else if entry.Details != nil || !isCoreFood(entry.Item) { return ErrInvalidSeed }
	}
	if value.Selected != nil && (*value.Selected > 3 || value.Slots[*value.Selected] == nil) { return ErrInvalidSeed }
	if value.Using != nil {
		if value.Using.Slot > 3 || value.Selected == nil || *value.Selected != value.Using.Slot || value.Slots[value.Using.Slot] == nil || !isCoreFood(value.Slots[value.Using.Slot].Item) || value.Using.ElapsedMS >= 1500 { return ErrInvalidSeed }
	}
	return nil
}

func (r *Runtime) validateOwner(value OwnerSnapshot) error {
	if err := validateCombat(value.Core.Combat); err != nil { return err }
	if value.Actor.Outfit > OutfitSchoolUniform || (value.Actor.Outfit != OutfitUnspecified && value.Actor.KimonoOn != (value.Actor.Outfit == OutfitKimono)) { return ErrInternal }
	if err := r.validateInventory(value.Inventory); err != nil { return fmt.Errorf("cannot validate candidate inventory: %w", err) }
	if err := ValidateProfile(value.Profile); err != nil { return fmt.Errorf("cannot validate candidate profile: %w", err) }
	if !finite(value.GameTimeMS) || value.GameTimeMS < 480000 || value.GameTimeMS > float64(MaxSafeCounter) || !finite(value.Actor.WorldX) || !finite(value.Actor.FloorY) || value.Actor.WorldX < value.Place.MinX || value.Actor.WorldX > value.Place.MaxX || value.Actor.FloorY != value.Place.FloorY || value.Actor.Direction < -1 || value.Actor.Direction > 1 || value.Actor.Facing < -1 || value.Actor.Facing > 1 || (value.Actor.Running && value.Actor.Direction == DirectionStill) || value.Actor.Pose < PoseStand || value.Actor.Pose > PoseSit || (value.Actor.Pose != PosePushUp && value.Actor.PushUpMS != 0) || value.Actor.PushUpMS > 600 || value.Actor.JumpMS > jumpDuration(value.Profile) { return ErrInternal }
	if len(value.Domains) > 3 || len(value.Activities) > 4 || len(value.Core.Holders) > 6 || len(value.Core.Restaurant.Dishes) > 6 || value.Core.Club.PushUps > 100 || value.Core.Club.RepeatMS > 600 { return ErrInternal }
	seen := map[DomainID]bool{}
	for _, state := range value.Domains {
		if state == nil { return ErrInternal }
		if seen[state.Domain()] { return ErrInternal }; seen[state.Domain()] = true
		reg, ok := r.domains[state.Domain()]
		if !ok || reg.Validate == nil { return ErrInternal }
		if err := reg.Validate(state); err != nil { return fmt.Errorf("cannot validate candidate domain: %w", err) }
	}
	for _, activity := range value.Activities { if !validIdentifier(activity.ID, 16) || activity.ElapsedMS > 604800000 || activity.Phase > 65535 || activity.Progress > 65535 { return ErrInternal } }
	return nil
}

func isCoreFood(item ItemKind) bool {
	return slices.Contains([]ItemKind{ItemKindApple, ItemKindMilk, ItemKindCookies, ItemKindJam, ItemKindPie, ItemKindCake, ItemKindCookedPasta, ItemKindBurger, ItemKindFries, ItemKindNuggets, ItemKindCola, ItemKindIceCream, ItemKindApplePie}, item)
}

func copyValue[T any](value *T) *T {
	if value == nil { return nil }
	copy := *value
	return &copy
}

func cloneEntry(value *InventoryEntry) *InventoryEntry {
	if value == nil { return nil }
	copy := *value
	copy.SourceID = copyValue(value.SourceID)
	if value.Details != nil { copy.Details = value.Details.Clone() }
	return &copy
}

func cloneOwner(value OwnerSnapshot) OwnerSnapshot {
	value.Core.Combat = copyValue(value.Core.Combat)
	if value.Core.Combat != nil {
		value.Core.Combat.Active = copyValue(value.Core.Combat.Active)
		if active := value.Core.Combat.Active; active != nil {
			active.Move = copyValue(active.Move)
			active.IncomingMove = copyValue(active.IncomingMove)
			active.OpponentID = copyValue(active.OpponentID)
		}
		if hold := copyValue(value.Core.Combat.Hold); hold != nil {
			hold.Attack, hold.Defense = copyValue(hold.Attack), copyValue(hold.Defense)
			value.Core.Combat.Hold = hold
		}
	}
	value.Profile.Belt = copyValue(value.Profile.Belt)
	value.Actor.Seat = copyValue(value.Actor.Seat)
	for index, entry := range value.Inventory.Slots { value.Inventory.Slots[index] = cloneEntry(entry) }
	value.Inventory.Selected = copyValue(value.Inventory.Selected)
	value.Inventory.Using = copyValue(value.Inventory.Using)
	value.Place.Targets = slices.Clone(value.Place.Targets)
	value.Place.Seats = slices.Clone(value.Place.Seats)
	for index := range value.Place.Seats {
		value.Place.Seats[index].Anchor = copyValue(value.Place.Seats[index].Anchor)
		value.Place.Seats[index].NPC = copyValue(value.Place.Seats[index].NPC)
		value.Place.Seats[index].PublicPlayerID = copyValue(value.Place.Seats[index].PublicPlayerID)
	}
	value.Place.NPCs = slices.Clone(value.Place.NPCs)
	for index := range value.Place.NPCs {
		value.Place.NPCs[index].Seat = copyValue(value.Place.NPCs[index].Seat)
		value.Place.NPCs[index].Motion = copyValue(value.Place.NPCs[index].Motion)
	}
	value.Place.Journey = copyValue(value.Place.Journey)
	value.Place.Lift = copyValue(value.Place.Lift)
	value.Sources = slices.Clone(value.Sources)
	for index := range value.Sources { value.Sources[index].ReadyAtGameMS = copyValue(value.Sources[index].ReadyAtGameMS) }
	value.Activities = slices.Clone(value.Activities)
	value.Domains = slices.Clone(value.Domains)
	for index, state := range value.Domains { if state != nil { value.Domains[index] = state.Clone() } }
	value.Core.Holders = slices.Clone(value.Core.Holders)
	value.Core.Rest.Sleep = copyValue(value.Core.Rest.Sleep)
	value.Core.Cooking = copyValue(value.Core.Cooking)
	value.Core.Restaurant.Dishes = slices.Clone(value.Core.Restaurant.Dishes)
	value.Core.Restaurant.Eating = copyValue(value.Core.Restaurant.Eating)
	value.Core.Club.Practice.Move = copyValue(value.Core.Club.Practice.Move)
	value.Core.Wash = copyValue(value.Core.Wash)
	value.Core.Transition = copyValue(value.Core.Transition)
	if value.Core.Transition != nil { value.Core.Transition.PortalOrigin = copyValue(value.Core.Transition.PortalOrigin) }
	value.Core.Navigation = copyValue(value.Core.Navigation)
	if value.Core.Navigation != nil { value.Core.Navigation.RetainedTrain = copyValue(value.Core.Navigation.RetainedTrain) }
	return value
}
