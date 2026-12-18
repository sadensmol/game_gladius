package shop

import (
	"math"

	"github.com/sadensmol/game_gladius/internal/gameplay"
)

func eligibility(owner gameplay.OwnerView, world gameplay.WorldView) gameplay.Refusal {
	if owner.ID == "" {
		return gameplay.RefusalNotReady
	}
	if owner.Place.Room != Room || owner.Place.ID != Place || world.Place.Room != Room || world.Place.ID != Place {
		return gameplay.RefusalWrongPlace
	}
	if owner.Place.PrivateOwner != nil || world.Place.PrivateOwner != nil || !owner.Place.PeerVisible || !world.Place.PeerVisible ||
		owner.Place.Width != 800 || world.Place.Width != 800 ||
		math.IsNaN(world.Place.FloorY) || math.IsInf(world.Place.FloorY, 0) || world.Place.FloorY <= 0 || world.Place.FloorY > 600 ||
		owner.Place.FloorY != world.Place.FloorY || owner.Place.MinX != world.Place.MinX || owner.Place.MaxX != world.Place.MaxX ||
		math.IsNaN(world.Place.MinX) || math.IsInf(world.Place.MinX, 0) || math.IsNaN(world.Place.MaxX) || math.IsInf(world.Place.MaxX, 0) ||
		world.Place.MinX < 0 || world.Place.MaxX > 800 || world.Place.MinX >= world.Place.MaxX ||
		math.IsNaN(owner.Actor.WorldX) || math.IsInf(owner.Actor.WorldX, 0) || owner.Actor.FloorY != world.Place.FloorY ||
		owner.Actor.WorldX < world.Place.MinX || owner.Actor.WorldX > world.Place.MaxX ||
		owner.Actor.Direction < gameplay.DirectionLeft || owner.Actor.Direction > gameplay.DirectionRight {
		return gameplay.RefusalNotReady
	}
	if owner.Paused || owner.Inventory.Using != nil || len(owner.Activities) != 0 || owner.Core.Transition != nil ||
		owner.Core.Wash != nil || owner.Core.Rest.Kind != gameplay.RestKindNone || owner.Core.Rest.Sleep != nil ||
		owner.Core.Restaurant.Step == gameplay.RestaurantStepChoosing || owner.Core.Restaurant.Eating != nil ||
		owner.Core.Club.Phase == gameplay.ClubPhasePenalty || owner.Core.Club.Phase == gameplay.ClubPhaseGreeting ||
		owner.Core.Club.Phase == gameplay.ClubPhaseWarmup || owner.Core.Club.Phase == gameplay.ClubPhaseGathering ||
		owner.Core.Club.Phase == gameplay.ClubPhasePractice ||
		owner.Actor.Pose != gameplay.PoseStand || owner.Actor.Seat != nil || owner.Actor.JumpMS != 0 || owner.Actor.PushUpMS != 0 ||
		owner.Actor.Direction != gameplay.DirectionStill {
		return gameplay.RefusalBusy
	}
	var checkout *gameplay.TargetSpec
	for index := range world.Place.Targets {
		target := &world.Place.Targets[index]
		if target.ID != Checkout {
			continue
		}
		if checkout != nil {
			return gameplay.RefusalNotReady
		}
		checkout = target
	}
	if checkout == nil || checkout.Bounds != (gameplay.Box{X: 560, Y: 200, Width: 200, Height: 350}) ||
		checkout.CenterX != 660 || checkout.CenterY != 375 || checkout.ReachKind != gameplay.ReachKindCenter || checkout.Reach != 75 {
		return gameplay.RefusalNotReady
	}
	if !checkout.Enabled {
		return gameplay.RefusalBlocked
	}
	if math.Abs(owner.Actor.WorldX-checkout.CenterX) >= checkout.Reach {
		return gameplay.RefusalOutOfReach
	}
	return gameplay.RefusalNone
}

func (i BuyIntent) Refusal(owner gameplay.OwnerView, world gameplay.WorldView) gameplay.Refusal {
	p := i.SKU.product()
	if p.source == "" {
		return gameplay.RefusalBlocked
	}
	if refusal := eligibility(owner, world); refusal != gameplay.RefusalNone {
		return refusal
	}
	free := false
	for _, entry := range owner.Inventory.Slots {
		if entry == nil {
			free = true
		} else if entry.SourceID != nil && *entry.SourceID == p.source {
			return gameplay.RefusalBlocked
		}
	}
	if !free {
		return gameplay.RefusalFull
	}
	return gameplay.RefusalNone
}

func (i ReturnIntent) Refusal(owner gameplay.OwnerView, world gameplay.WorldView) gameplay.Refusal {
	p := productForSource(i.SourceID)
	if p.source == "" {
		return gameplay.RefusalBlocked
	}
	if refusal := eligibility(owner, world); refusal != gameplay.RefusalNone {
		return refusal
	}
	owned := false
	for _, entry := range owner.Inventory.Slots {
		if entry == nil || entry.SourceID == nil || *entry.SourceID != p.source {
			continue
		}
		if owned || entry.Item != p.item || (p.source != SourceWater && entry.Details != nil) {
			return gameplay.RefusalBlocked
		}
		owned = true
	}
	if !owned {
		return gameplay.RefusalNotOwned
	}
	if p.source == SourceWater {
		return gameplay.RefusalBlocked
	}
	return gameplay.RefusalNone
}

func Gate(owner gameplay.OwnerView, world gameplay.WorldView, intent gameplay.Intent) gameplay.Refusal {
	var source gameplay.SourceID
	switch value := intent.(type) {
	case gameplay.ReturnSourceIntent:
		source = value.SourceID
	case *gameplay.ReturnSourceIntent:
		if value == nil {
			return gameplay.RefusalNone
		}
		source = value.SourceID
	default:
		return gameplay.RefusalNone
	}
	if productForSource(source).source == "" {
		return gameplay.RefusalNone
	}
	return (ReturnIntent{SourceID: source}).Refusal(owner, world)
}

func Apply(tx *gameplay.Transaction, intent gameplay.Intent) gameplay.Decision {
	if tx == nil {
		return gameplay.Decision{Refusal: gameplay.RefusalNotReady}
	}
	switch value := intent.(type) {
	case BuyIntent:
		if refusal := value.Refusal(tx.Owner(), tx.World()); refusal != gameplay.RefusalNone {
			return gameplay.Decision{Refusal: refusal}
		}
		return tx.Take(value.SKU.product().source)
	case ReturnIntent:
		if refusal := value.Refusal(tx.Owner(), tx.World()); refusal != gameplay.RefusalNone {
			return gameplay.Decision{Refusal: refusal}
		}
		return tx.Return(value.SourceID)
	}
	return gameplay.Decision{Refusal: gameplay.RefusalBlocked}
}
