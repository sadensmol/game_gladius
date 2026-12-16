package hydration

import (
	"fmt"
	"math"
	"slices"
	"time"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
	"google.golang.org/protobuf/reflect/protoreflect"
)

const (
	WaterBottleItem    gameplay.ItemKind = "waterBottle"
	KitchenWaterSource gameplay.SourceID = "kitchen.fridge.waterBottle"
	ShopWaterSource    gameplay.SourceID = "varketiliShop.water"

	MaxWaterSips        uint8   = 12
	HydrationIntervalMS float64 = 12_000
	HydrationRecoveryMS float64 = 3_000

	PhaseTraining   uint32 = 1
	PhaseRecovering uint32 = 2
)

type BottleDetails struct {
	RemainingSips uint8
}

func (d BottleDetails) Domain() gameplay.DomainID { return gameplay.DomainIDHydration }
func (d BottleDetails) Item() gameplay.ItemKind   { return WaterBottleItem }
func (d BottleDetails) Clone() gameplay.EntryDetails {
	copy := d
	return copy
}

type State struct {
	Phase               uint32
	ElapsedGameMS       *float64
	Sips                uint32
	RemainingGameMS     *float64
	KitchenReturnedSips *uint8
	ViewSuspended       bool
	IllnessSequence     uint64
}

func (s State) Domain() gameplay.DomainID { return gameplay.DomainIDHydration }
func (s State) Clone() gameplay.DomainState {
	copy := s
	if s.ElapsedGameMS != nil {
		v := *s.ElapsedGameMS
		copy.ElapsedGameMS = &v
	}
	if s.RemainingGameMS != nil {
		v := *s.RemainingGameMS
		copy.RemainingGameMS = &v
	}
	if s.KitchenReturnedSips != nil {
		v := *s.KitchenReturnedSips
		copy.KitchenReturnedSips = &v
	}
	return copy
}

type DrinkIntent struct{}
type RefillIntent struct{}
type SuspendIntent struct{}
type ContinueIntent struct{}

func (DrinkIntent) Kind() gameplay.IntentKind    { return gameplay.IntentKindHydrationDrink }
func (RefillIntent) Kind() gameplay.IntentKind   { return gameplay.IntentKindHydrationRefill }
func (SuspendIntent) Kind() gameplay.IntentKind  { return gameplay.IntentKindHydrationSuspend }
func (ContinueIntent) Kind() gameplay.IntentKind { return gameplay.IntentKindHydrationContinue }

func stateOf(owner gameplay.OwnerView) State {
	for _, domain := range owner.Domains {
		if value, ok := domain.(State); ok {
			return value.Clone().(State)
		}
	}
	zero := 0.0
	return State{Phase: PhaseTraining, ElapsedGameMS: &zero}
}

func WaterSource(id gameplay.SourceID) (gameplay.SourceRegistration, error) {
	switch id {
	case KitchenWaterSource:
		return gameplay.SourceRegistration{
			ID:         KitchenWaterSource,
			Item:       WaterBottleItem,
			Domain:     gameplay.DomainIDHydration,
			Returnable: true,
			Policy:     gameplay.SourcePolicyExclusive,
			Create: func(owner gameplay.OwnerView) (gameplay.InventoryEntry, error) {
				sips := MaxWaterSips
				if current := stateOf(owner); current.KitchenReturnedSips != nil {
					sips = *current.KitchenReturnedSips
				}
				src := KitchenWaterSource
				return gameplay.InventoryEntry{
					Item:     WaterBottleItem,
					SourceID: &src,
					Details:  BottleDetails{RemainingSips: sips},
				}, nil
			},
			Validate: func(entry gameplay.InventoryEntry) error {
				return validateBottleEntry(KitchenWaterSource, entry)
			},
			AfterTake: func(tx *gameplay.Transaction, _ gameplay.InventoryEntry) error {
				current := stateOf(tx.Owner())
				if current.KitchenReturnedSips == nil {
					return nil
				}
				current.KitchenReturnedSips = nil
				if decision := tx.SetDomain(current); !decision.Applied {
					return gameplay.ErrInternal
				}
				return nil
			},
			BeforeReturn: func(tx *gameplay.Transaction, entry gameplay.InventoryEntry) error {
				details, ok := entry.Details.(BottleDetails)
				if !ok || details.RemainingSips > MaxWaterSips {
					return gameplay.ErrInvalidSeed
				}
				current := stateOf(tx.Owner())
				if details.RemainingSips < MaxWaterSips {
					v := details.RemainingSips
					current.KitchenReturnedSips = &v
				} else {
					current.KitchenReturnedSips = nil
				}
				if decision := tx.SetDomain(current); !decision.Applied {
					return gameplay.ErrInternal
				}
				return nil
			},
			RestoreReturned: func(tx *gameplay.Transaction, entry gameplay.InventoryEntry) error {
				if err := validateBottleEntry(KitchenWaterSource, entry); err != nil {
					return err
				}
				details := entry.Details.(BottleDetails)
				current := stateOf(tx.Owner())
				if details.RemainingSips < MaxWaterSips {
					v := details.RemainingSips
					current.KitchenReturnedSips = &v
				} else {
					current.KitchenReturnedSips = nil
				}
				if decision := tx.SetDomain(current); !decision.Applied {
					return gameplay.ErrInternal
				}
				return nil
			},
		}, nil
	case ShopWaterSource:
		return gameplay.SourceRegistration{
			ID:         ShopWaterSource,
			Item:       WaterBottleItem,
			Domain:     gameplay.DomainIDHydration,
			Returnable: false,
			Policy:     gameplay.SourcePolicyExclusive,
			Create: func(_ gameplay.OwnerView) (gameplay.InventoryEntry, error) {
				src := ShopWaterSource
				return gameplay.InventoryEntry{
					Item:     WaterBottleItem,
					SourceID: &src,
					Details:  BottleDetails{RemainingSips: MaxWaterSips},
				}, nil
			},
			Validate: func(entry gameplay.InventoryEntry) error {
				return validateBottleEntry(ShopWaterSource, entry)
			},
		}, nil
	default:
		return gameplay.SourceRegistration{}, fmt.Errorf("cannot bind unknown hydration water source %s: %w", id, gameplay.ErrPolicy)
	}
}

func validateBottleEntry(expected gameplay.SourceID, entry gameplay.InventoryEntry) error {
	if entry.Item != WaterBottleItem || entry.SourceID == nil || *entry.SourceID != expected {
		return gameplay.ErrInvalidSeed
	}
	details, ok := entry.Details.(BottleDetails)
	if !ok || details.RemainingSips > MaxWaterSips {
		return gameplay.ErrInvalidSeed
	}
	return nil
}

func Register(runtime *gameplay.Runtime) error {
	if runtime == nil {
		return gameplay.ErrPolicy
	}
	kitchenSource, err := WaterSource(KitchenWaterSource)
	if err != nil {
		return fmt.Errorf("cannot build kitchen water source: %w", err)
	}
	if err := runtime.RegisterSource(kitchenSource); err != nil {
		return fmt.Errorf("cannot register kitchen water source: %w", err)
	}
	if err := runtime.RegisterTarget(gameplay.TargetRegistration{
		Domain: gameplay.DomainIDHydration,
		Room:   "kitchen",
		ID:     "waterBottle",
		Apply:  applyKitchenBottleTarget,
	}); err != nil {
		return fmt.Errorf("cannot register kitchen water target: %w", err)
	}
	if err := runtime.RegisterDomain(gameplay.DomainRegistration{
		ID:            gameplay.DomainIDHydration,
		Validate:      validateState,
		ValidateOwner: validateOwner,
		Initialize: func(_ gameplay.OwnerView) (gameplay.DomainState, error) {
			zero := 0.0
			return State{Phase: PhaseTraining, ElapsedGameMS: &zero}, nil
		},
		Advance:   advanceHydration,
		Lifecycle: lifecycleHydration,
	}); err != nil {
		return fmt.Errorf("cannot register hydration domain: %w", err)
	}
	if err := runtime.RegisterClubPolicy(gameplay.ClubPolicyRegistration{
		Domain: gameplay.DomainIDHydration,
		Allow: func(owner gameplay.OwnerView, action gameplay.ClubAction) gameplay.Decision {
			if owner.Place.Room == "club" && stateOf(owner).Phase == PhaseRecovering && action != gameplay.ClubActionClose {
				return gameplay.Decision{Refusal: gameplay.RefusalBusy}
			}
			return gameplay.Decision{Applied: true}
		},
		Busy: func(owner gameplay.OwnerView) bool {
			return owner.Place.Room == "club" && stateOf(owner).Phase == PhaseRecovering
		},
		Resting: func(owner gameplay.OwnerView) bool {
			return owner.Place.Room == "club" && stateOf(owner).Phase == PhaseRecovering
		},
	}); err != nil {
		return fmt.Errorf("cannot register hydration club policy: %w", err)
	}
	regs := []gameplay.Registration{
		{Domain: gameplay.DomainIDHydration, Kind: gameplay.IntentKindHydrationDrink, Decode: decodeEmpty(DrinkIntent{}), Apply: applyIntent},
		{Domain: gameplay.DomainIDHydration, Kind: gameplay.IntentKindHydrationRefill, Decode: decodeEmpty(RefillIntent{}), Apply: applyIntent},
		{Domain: gameplay.DomainIDHydration, Kind: gameplay.IntentKindHydrationSuspend, Decode: decodeEmpty(SuspendIntent{}), Apply: applyIntent},
		{Domain: gameplay.DomainIDHydration, Kind: gameplay.IntentKindHydrationContinue, Decode: decodeEmpty(ContinueIntent{}), Apply: applyIntent},
	}
	for _, reg := range regs {
		if err := runtime.Register(reg); err != nil {
			return fmt.Errorf("cannot register hydration intent %d: %w", reg.Kind, err)
		}
	}
	return nil
}

func decodeEmpty(intent gameplay.Intent) func([]byte) (gameplay.Intent, error) {
	return func(body []byte) (gameplay.Intent, error) {
		if len(body) != 0 {
			return nil, gameplay.ErrPolicy
		}
		return intent, nil
	}
}

func applyKitchenBottleTarget(tx *gameplay.Transaction) gameplay.Decision {
	owner := tx.Owner()
	if owner.Place.Room != "kitchen" {
		return gameplay.Decision{Refusal: gameplay.RefusalWrongPlace}
	}
	if !slices.Contains(owner.Core.Holders, gameplay.HolderIDFridge) {
		return gameplay.Decision{Refusal: gameplay.RefusalBlocked}
	}
	for _, entry := range owner.Inventory.Slots {
		if entry != nil && entry.SourceID != nil && *entry.SourceID == KitchenWaterSource {
			return tx.Return(KitchenWaterSource)
		}
	}
	return tx.Take(KitchenWaterSource)
}

func applyIntent(tx *gameplay.Transaction, intent gameplay.Intent) gameplay.Decision {
	if tx == nil {
		return gameplay.Decision{Refusal: gameplay.RefusalNotReady}
	}
	owner := tx.Owner()
	switch intent.(type) {
	case SuspendIntent:
		current := stateOf(owner)
		current.ViewSuspended = true
		return tx.SetDomain(current)
	case ContinueIntent:
		current := stateOf(owner)
		current.ViewSuspended = false
		return tx.SetDomain(current)
	case DrinkIntent:
		if owner.Paused || owner.Inventory.Using != nil || owner.Core.Transition != nil || owner.Core.Restaurant.Step == gameplay.RestaurantStepChoosing ||
			owner.Core.Rest.Kind == gameplay.RestKindBed || owner.Core.Rest.Kind == gameplay.RestKindBath {
			return gameplay.Decision{Refusal: gameplay.RefusalBusy}
		}
		current := stateOf(owner)
		inTraining := owner.Place.Room == "club" && (owner.Core.Club.Phase == gameplay.ClubPhasePractice || current.Phase == PhaseRecovering)
		if owner.Place.Room == "club" && !inTraining && owner.Core.Club.Phase != gameplay.ClubPhaseIdle && owner.Core.Club.Phase != gameplay.ClubPhaseReady {
			return gameplay.Decision{Refusal: gameplay.RefusalBusy}
		}
		slot, found := bottleSlot(owner, inTraining)
		if !found {
			return gameplay.Decision{Refusal: gameplay.RefusalNotOwned}
		}
		entry := owner.Inventory.Slots[slot]
		details, ok := entry.Details.(BottleDetails)
		if !ok {
			return gameplay.Decision{Refusal: gameplay.RefusalBlocked}
		}
		if details.RemainingSips == 0 {
			return gameplay.Decision{Refusal: gameplay.RefusalBlocked}
		}
		decision := tx.UpdateEntry(slot, func(existing gameplay.InventoryEntry) (gameplay.InventoryEntry, error) {
			d, ok := existing.Details.(BottleDetails)
			if !ok || d.RemainingSips == 0 {
				return gameplay.InventoryEntry{}, gameplay.ErrPolicy
			}
			d.RemainingSips--
			existing.Details = d
			return existing, nil
		})
		if !decision.Applied {
			return decision
		}
		if inTraining && current.Sips < 3 {
			current.Sips++
			return tx.SetDomain(current)
		}
		return gameplay.Decision{Applied: true}
	case RefillIntent:
		if owner.Place.Room != "kitchen" {
			return gameplay.Decision{Refusal: gameplay.RefusalWrongPlace}
		}
		if owner.Paused || owner.Inventory.Using != nil || owner.Core.Transition != nil || owner.Core.Rest.Kind != gameplay.RestKindNone {
			return gameplay.Decision{Refusal: gameplay.RefusalBusy}
		}
		if !reachesSink(owner) {
			return gameplay.Decision{Refusal: gameplay.RefusalOutOfReach}
		}
		slot, found := bottleSlot(owner, false)
		if !found {
			return gameplay.Decision{Refusal: gameplay.RefusalNotOwned}
		}
		entry := owner.Inventory.Slots[slot]
		details, ok := entry.Details.(BottleDetails)
		if !ok || details.RemainingSips >= MaxWaterSips {
			return gameplay.Decision{Refusal: gameplay.RefusalBlocked}
		}
		return tx.UpdateEntry(slot, func(existing gameplay.InventoryEntry) (gameplay.InventoryEntry, error) {
			d, ok := existing.Details.(BottleDetails)
			if !ok {
				return gameplay.InventoryEntry{}, gameplay.ErrPolicy
			}
			d.RemainingSips = MaxWaterSips
			existing.Details = d
			return existing, nil
		})
	}
	return gameplay.Decision{Refusal: gameplay.RefusalBlocked}
}

func bottleSlot(owner gameplay.OwnerView, anySlot bool) (uint8, bool) {
	if owner.Inventory.Selected != nil {
		slot := *owner.Inventory.Selected
		if slot <= 3 && owner.Inventory.Slots[slot] != nil && owner.Inventory.Slots[slot].Item == WaterBottleItem {
			return slot, true
		}
	}
	if !anySlot {
		return 0, false
	}
	for index, entry := range owner.Inventory.Slots {
		if entry != nil && entry.Item == WaterBottleItem {
			return uint8(index), true
		}
	}
	return 0, false
}

func reachesSink(owner gameplay.OwnerView) bool {
	for _, target := range owner.Place.Targets {
		if target.ID == "sink" && target.Enabled {
			return math.Abs(owner.Actor.WorldX-target.CenterX) < target.Reach
		}
	}
	return false
}

func validateState(value gameplay.DomainState) error {
	state, ok := value.(State)
	if !ok {
		return gameplay.ErrInternal
	}
	if (state.Phase != PhaseTraining && state.Phase != PhaseRecovering) || state.Sips > 3 {
		return gameplay.ErrInternal
	}
	if state.KitchenReturnedSips != nil && *state.KitchenReturnedSips >= MaxWaterSips {
		return gameplay.ErrInternal
	}
	if state.Phase == PhaseTraining {
		if state.ElapsedGameMS == nil || math.IsNaN(*state.ElapsedGameMS) || math.IsInf(*state.ElapsedGameMS, 0) || *state.ElapsedGameMS < 0 || *state.ElapsedGameMS >= HydrationIntervalMS || state.RemainingGameMS != nil {
			return gameplay.ErrInternal
		}
	} else {
		if state.RemainingGameMS == nil || math.IsNaN(*state.RemainingGameMS) || math.IsInf(*state.RemainingGameMS, 0) || *state.RemainingGameMS <= 0 || *state.RemainingGameMS > HydrationRecoveryMS || state.ElapsedGameMS != nil {
			return gameplay.ErrInternal
		}
	}
	return nil
}

func validateOwner(owner gameplay.OwnerView) error {
	current := stateOf(owner)
	if err := validateState(current); err != nil {
		return err
	}
	for _, entry := range owner.Inventory.Slots {
		if entry == nil || entry.Item != WaterBottleItem {
			continue
		}
		if entry.SourceID == nil {
			return gameplay.ErrInvalidSeed
		}
		if err := validateBottleEntry(*entry.SourceID, *entry); err != nil {
			return err
		}
		if *entry.SourceID == KitchenWaterSource && current.KitchenReturnedSips != nil {
			return gameplay.ErrInvalidSeed
		}
	}
	return nil
}

func advanceHydration(tx *gameplay.Transaction, _ time.Duration) gameplay.Decision {
	owner := tx.Owner()
	current := stateOf(owner)
	if owner.Place.Room != "club" || current.ViewSuspended {
		return gameplay.Decision{Applied: true}
	}
	inPractice := owner.Core.Club.Phase == gameplay.ClubPhasePractice
	if !inPractice && current.Phase != PhaseRecovering {
		return gameplay.Decision{Applied: true}
	}
	worldMS := tx.ActiveTime().WorldMS
	if math.IsNaN(worldMS) || math.IsInf(worldMS, 0) || worldMS <= 0 {
		return gameplay.Decision{Applied: true}
	}
	remaining := worldMS
	if current.Phase == PhaseRecovering && !inPractice && current.RemainingGameMS != nil {
		remaining = math.Min(remaining, *current.RemainingGameMS)
	}
	missed := 0.0
	for remaining > 0 {
		if current.Phase == PhaseRecovering {
			rem := 0.0
			if current.RemainingGameMS != nil {
				rem = *current.RemainingGameMS
			}
			step := math.Min(remaining, rem)
			missed += step
			remaining -= step
			if step < rem {
				next := rem - step
				current.RemainingGameMS = &next
			} else {
				zero := 0.0
				current.Phase = PhaseTraining
				current.ElapsedGameMS = &zero
				current.RemainingGameMS = nil
			}
		} else {
			elapsed := 0.0
			if current.ElapsedGameMS != nil {
				elapsed = *current.ElapsedGameMS
			}
			trained := math.Min(remaining, HydrationIntervalMS-elapsed)
			remaining -= trained
			if elapsed+trained < HydrationIntervalMS {
				next := elapsed + trained
				current.ElapsedGameMS = &next
			} else if current.Sips >= 3 {
				zero := 0.0
				current.ElapsedGameMS = &zero
				current.Sips = 0
			} else {
				rec := HydrationRecoveryMS
				current.Phase = PhaseRecovering
				current.ElapsedGameMS = nil
				current.RemainingGameMS = &rec
				current.Sips = 0
				current.IllnessSequence++
			}
		}
	}
	if missed > 0 && worldMS > 0 {
		activeFraction := math.Max(0, 1-missed/worldMS)
		allowed := time.Duration(float64(tx.ActiveTime().Real) * activeFraction)
		if decision := tx.RestrictClub(allowed); !decision.Applied {
			return decision
		}
	}
	return tx.SetDomain(current)
}

func lifecycleHydration(tx *gameplay.Transaction, event gameplay.DomainLifecycle) gameplay.Decision {
	if event.Kind == gameplay.LifecycleKindPlaceCommitted {
		owner := tx.Owner()
		current := stateOf(owner)
		if owner.Place.Room != "club" && current.ViewSuspended {
			current.ViewSuspended = false
			return tx.SetDomain(current)
		}
	}
	return gameplay.Decision{Applied: true}
}

func IntentCodecs() []meet.IntentCodec {
	fields := (&meetv2.GameplayIntent{}).ProtoReflect().Descriptor().Fields()
	kinds := []gameplay.IntentKind{
		gameplay.IntentKindHydrationDrink,
		gameplay.IntentKindHydrationRefill,
		gameplay.IntentKindHydrationSuspend,
		gameplay.IntentKindHydrationContinue,
	}
	codecs := make([]meet.IntentCodec, 0, len(kinds))
	for _, kind := range kinds {
		codecs = append(codecs, meet.IntentCodec{
			Domain:          gameplay.DomainIDHydration,
			Kind:            kind,
			Descriptor:      fields.ByNumber(protoreflect.FieldNumber(kind)).Message(),
			MaxPayloadBytes: 0,
		})
	}
	return codecs
}

func OwnerCodecs() []meet.OwnerCodec {
	return []meet.OwnerCodec{
		{
			Domain:      gameplay.DomainIDHydration,
			StateArm:    70,
			EntryArms:   []protoreflect.FieldNumber{70},
			Encode:      encodeState,
			Decode:      decodeState,
			EncodeEntry: encodeEntry,
			DecodeEntry: decodeEntry,
		},
	}
}

func encodeState(value gameplay.DomainState) (*meetv2.DomainState, error) {
	state, ok := value.(State)
	if !ok {
		return nil, gameplay.ErrInternal
	}
	wire := &meetv2.HydrationState{
		Phase:           meetv2.HydrationPhase(state.Phase),
		ElapsedGameMs:   state.ElapsedGameMS,
		Sips:            state.Sips,
		RemainingGameMs: state.RemainingGameMS,
		ViewSuspended:   state.ViewSuspended,
		IllnessSequence: state.IllnessSequence,
	}
	if state.KitchenReturnedSips != nil {
		v := uint32(*state.KitchenReturnedSips)
		wire.KitchenReturnedSips = &v
	}
	return &meetv2.DomainState{Value: &meetv2.DomainState_Hydration{Hydration: wire}}, nil
}

func decodeState(value *meetv2.DomainState) (gameplay.DomainState, error) {
	if value == nil {
		return nil, gameplay.ErrPolicy
	}
	wire := value.GetHydration()
	if wire == nil {
		return nil, gameplay.ErrPolicy
	}
	state := State{
		Phase:           uint32(wire.Phase),
		ElapsedGameMS:   wire.ElapsedGameMs,
		Sips:            wire.Sips,
		RemainingGameMS: wire.RemainingGameMs,
		ViewSuspended:   wire.ViewSuspended,
		IllnessSequence: wire.IllnessSequence,
	}
	if wire.KitchenReturnedSips != nil {
		if *wire.KitchenReturnedSips >= uint32(MaxWaterSips) {
			return nil, gameplay.ErrInvalidSeed
		}
		v := uint8(*wire.KitchenReturnedSips)
		state.KitchenReturnedSips = &v
	}
	if err := validateState(state); err != nil {
		return nil, err
	}
	return state, nil
}

func encodeEntry(entry gameplay.InventoryEntry) (*meetv2.InventorySlot, error) {
	details, ok := entry.Details.(BottleDetails)
	if !ok || details.RemainingSips > MaxWaterSips {
		return nil, gameplay.ErrInternal
	}
	return &meetv2.InventorySlot{
		Details: &meetv2.InventorySlot_WaterBottle{
			WaterBottle: &meetv2.WholeBottle{RemainingSips: uint32(details.RemainingSips)},
		},
	}, nil
}

func decodeEntry(slot *meetv2.InventorySlot) (gameplay.InventoryEntry, error) {
	if slot == nil || slot.Item != WaterBottleItem.String() || slot.SourceId == nil {
		return gameplay.InventoryEntry{}, fmt.Errorf("cannot decode water bottle slot: %w", gameplay.ErrInvalidSeed)
	}
	src := gameplay.SourceID(*slot.SourceId)
	if src != KitchenWaterSource && src != ShopWaterSource {
		return gameplay.InventoryEntry{}, fmt.Errorf("cannot decode unknown water bottle source: %w", gameplay.ErrInvalidSeed)
	}
	bottle := slot.GetWaterBottle()
	if bottle == nil || bottle.RemainingSips > uint32(MaxWaterSips) {
		return gameplay.InventoryEntry{}, fmt.Errorf("cannot decode water bottle sips: %w", gameplay.ErrInvalidSeed)
	}
	return gameplay.InventoryEntry{
		Item:     WaterBottleItem,
		SourceID: &src,
		Details:  BottleDetails{RemainingSips: uint8(bottle.RemainingSips)},
	}, nil
}
