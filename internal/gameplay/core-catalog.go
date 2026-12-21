package gameplay

import (
	"fmt"
	"math"
)

type coreSource struct { id SourceID; item ItemKind; room RoomID; holder HolderID; target TargetID }

var coreSources = []coreSource{
	{id: "bedroom.bedsideTable.cookies", item: ItemKindCookies, room: "bedroom", holder: HolderIDBedsideTable, target: "bedsideCookies"},
	{id: "bedroom.bedsideTable.phone", item: ItemKindPhone, room: "bedroom", holder: HolderIDBedsideTable, target: "phone"},
	{id: "kitchen.wallCabinet.plate", item: ItemKindPlate, room: "kitchen", holder: HolderIDWallCabinet, target: "plate"},
	{id: "kitchen.baseCabinet.mug", item: ItemKindMug, room: "kitchen", holder: HolderIDBaseCabinet, target: "mug"},
	{id: "kitchen.fridge.pasta", item: ItemKindPasta, room: "kitchen", holder: HolderIDFridge, target: "pasta"},
	{id: "kitchen.fridge.apple", item: ItemKindApple, room: "kitchen", holder: HolderIDFridge, target: "apple"},
	{id: "kitchen.fridge.milk", item: ItemKindMilk, room: "kitchen", holder: HolderIDFridge, target: "milk"},
	{id: "kitchen.fridge.cake", item: ItemKindCake, room: "kitchen", holder: HolderIDFridge, target: "cake"},
	{id: "kitchen.wallCabinet.cookies", item: ItemKindCookies, room: "kitchen", holder: HolderIDWallCabinet, target: "cookies"},
	{id: "kitchen.baseCabinet.jam", item: ItemKindJam, room: "kitchen", holder: HolderIDBaseCabinet, target: "jam"},
	{id: "kitchen.stove.pie", item: ItemKindPie, room: "kitchen", target: "pie"},
	{id: "kitchen.stove.cookedPasta", item: ItemKindCookedPasta, room: "kitchen", target: "cookedPasta"},
	{id: "toilet.washCabinet.soap", item: ItemKindSoap, room: "toilet", holder: HolderIDWashCabinet, target: "soap"},
	{id: "toilet.washCabinet.shampoo", item: ItemKindShampoo, room: "toilet", holder: HolderIDWashCabinet, target: "shampoo"},
	{id: "toilet.washCabinet.toothbrush", item: ItemKindToothbrush, room: "toilet", holder: HolderIDWashCabinet, target: "toothbrush"},
	{id: "toilet.wardrobe.towel", item: ItemKindTowel, room: "toilet", holder: HolderIDWardrobe, target: "towel"},
	{id: "street.apple", item: ItemKindApple, room: "street", target: "streetApple"},
}

func CoreSources() []SourceRegistration {
	registrations := make([]SourceRegistration, 0, len(coreSources)+2)
	for _, source := range coreSources {
		registrations = append(registrations, SourceRegistration{ID: source.id, Item: source.item, Domain: DomainIDCore, Returnable: true, Policy: SourcePolicyExclusive,
			Create: func(owner OwnerView) (InventoryEntry, error) { id := source.id; return InventoryEntry{Item: source.item, SourceID: &id}, nil },
			Validate: func(entry InventoryEntry) error {
				if entry.Item != source.item || entry.SourceID == nil || *entry.SourceID != source.id || entry.Details != nil { return ErrInvalidSeed }
				return nil
			}})
	}
	for _, portion := range []struct { id SourceID; item ItemKind }{
		{id: "isaniShopping.apple", item: ItemKindApple},
		{id: "isaniShopping.milk", item: ItemKindMilk},
	} {
		item := portion.item
		registrations = append(registrations, SourceRegistration{ID: portion.id, Item: item, Domain: DomainIDCore, Policy: SourcePolicyPortion,
			Create: func(owner OwnerView) (InventoryEntry, error) { return InventoryEntry{Item: item}, nil },
			Validate: func(entry InventoryEntry) error {
				if entry.Item != item || entry.SourceID != nil || entry.Details != nil { return ErrInvalidSeed }
				return nil
			}})
	}
	return registrations
}

func target(id TargetID, box Box) TargetSpec {
	x, y := .5, .5
	switch id {
	case "door": x = .15
	case "bedsideTable": y = .15
	case "bed": x, y = .6, .62
	case "sofa": x, y = .8, .65
	case "wallCabinet", "baseCabinet": x = .25
	case "wardrobe": x, y = .15, .63
	case "fridge": y = .155
	case "stove": y = .66
	case "sink": y = .36
	case "chair1": x, y = .44, .28
	case "chair2": x, y = .34, .28
	case "chair3": x, y = .215, .28
	case "toilet": x, y = .52, .44
	case "washbasin": y = .3
	case "washCabinet": x = .12
	case "bath": x, y = .52, .2
	}
	return TargetSpec{ID: id, Bounds: box, CenterX: box.X + box.Width*x, CenterY: box.Y + box.Height*y, Reach: 75, ReachKind: ReachKindCenter, Enabled: true}
}

func storedTarget(source coreSource, place Place) TargetSpec {
	x, y, size := .5, .5, 60.0
	switch source.item {
	case ItemKindPlate: x, y = .6, .52
	case ItemKindCookies: x, y = .897, .51
	case ItemKindMug: x, y = .66, .65
	case ItemKindJam: x, y = .5, .238
	case ItemKindPasta: x, y = .518, .69
	case ItemKindApple: x, y = .214, .469
	case ItemKindMilk: x, y = .768, .469
	case ItemKindCake: x, y, size = .5, .9, 52
	case ItemKindPie, ItemKindCookedPasta: x, y = .5, .1
	case ItemKindSoap: x, y = .49, .58
	case ItemKindShampoo: x, y = .86, .58
	case ItemKindToothbrush: x, y, size = .12, .9, 44
	case ItemKindTowel: x, y = .3, .48
	case ItemKindPhone: x, y, size = .35, .77, 40
	case "waterBottle": x, y, size = .5, .34, 44
	case "kimono": x, y, size = .5, .33, 120
	case "schoolUniform": x, y, size = .7, .67, 64
	}
	if source.target == "bedsideCookies" { x, y = .65, .5 }
	parent := TargetID(source.holder)
	if parent == "" { parent = "stove" }
	for _, holder := range place.Targets {
		if holder.ID != parent { continue }
		middleX, middleY := holder.Bounds.X+holder.Bounds.Width*x, holder.Bounds.Y+holder.Bounds.Height*y
		point := TargetSpec{ID: source.target, Bounds: Box{X: middleX-size/2, Y: middleY-size/2, Width: size, Height: size}, CenterX: middleX, CenterY: middleY, Reach: 75, ReachKind: ReachKindDrawnEdge, Enabled: true}
		if source.item == "kimono" { point.CenterX = holder.Bounds.X + holder.Bounds.Width*.15 }
		return point
	}
	return TargetSpec{}
}

func privatePlace(room RoomID, id PlaceID, owner OwnerID, profile GameplayProfile) Place {
	height := math.Min(1, .6+.4*float64(profile.Age-3)/15)
	half := 460 * .6 * height / 2
	place := Place{ID: id, Room: room, PrivateOwner: &owner, Width: 800, FloorY: 580, MinX: half, MaxX: 800-half}
	right := target("door", Box{X: 640, Y: 90, Width: 150, Height: 330})
	left := target("leftDoor", Box{X: 10, Y: 90, Width: 150, Height: 330})
	switch room {
	case "bedroom":
		place.Targets = []TargetSpec{right, target("toiletDoor", Box{X: 525, Y: 120, Width: 110, Height: 300}), target("bed", Box{X: 195, Y: 280, Width: 540, Height: 270}), target("bedsideTable", Box{X: 24, Y: 370, Width: 165, Height: 180})}
	case "hall":
		place.Targets = []TargetSpec{left, right, target("sofa", Box{X: 180, Y: 320, Width: 440, Height: 230}), target("pet", Box{X: 315, Y: 304.1, Width: 170, Height: 170})}
	case "kitchen":
		place.Targets = []TargetSpec{left, right,
			target("fridge", Box{X: 178, Y: 252, Width: 112, Height: 290}),
			target("stove", Box{X: 298, Y: 350, Width: 104, Height: 196}),
			target("sink", Box{X: 458, Y: 342, Width: 116, Height: 78}),
			target("wallCabinet", Box{X: 422, Y: 246, Width: 204, Height: 92}),
			target("baseCabinet", Box{X: 406, Y: 410, Width: 220, Height: 126}),
			target("chair1", Box{X: 581, Y: 370, Width: 62, Height: 180}),
			target("chair2", Box{X: 649, Y: 370, Width: 62, Height: 180}),
			target("chair3", Box{X: 717, Y: 370, Width: 62, Height: 180})}
	case "toilet":
		place.Targets = []TargetSpec{left,
			target("wardrobe", Box{X: 640, Y: 150, Width: 150, Height: 400}),
			target("toilet", Box{X: 173, Y: 378, Width: 100, Height: 140}),
			target("washbasin", Box{X: 266, Y: 386, Width: 180, Height: 64}),
			target("washCabinet", Box{X: 274, Y: 446, Width: 164, Height: 92}),
			target("bath", Box{X: 438, Y: 420, Width: 200, Height: 130})}
	}
	return place
}

func projectPlace(value Place) PlaceState {
	return PlaceState{Room: value.Room, Instance: value.ID, Width: value.Width, FloorY: value.FloorY, MinX: value.MinX, MaxX: value.MaxX, Targets: append([]TargetSpec{}, value.Targets...)}
}

func (r *Runtime) validateShopWorld(binding ShopWorldBindings) error {
	if r.world == nil { return nil }
	seen := map[PortalOrigin]bool{}
	for _, origin := range binding.Origins {
		if (origin.Origin != PortalOriginVarketiliHomeStreet && origin.Origin != PortalOriginVarketiliVisitorStreet) || seen[origin.Origin] || origin.Source != "varketiliStreet" || origin.Portal != "shop" { return ErrPolicy }
		seen[origin.Origin] = true
		place, err := r.world.Resolve(origin.Source)
		if err != nil { return fmt.Errorf("cannot resolve shop source: %w", err) }
		found := false
		for _, portal := range place.Targets { if portal.ID == origin.Portal && portal.ReachKind == ReachKindCenter && portal.Reach == 75 { found = true } }
		if !found { return ErrPolicy }
		if err := validateArrival(origin.ReturnArrival); err != nil { return fmt.Errorf("cannot validate shop return: %w", err) }
	}
	if binding.Interior.ID != "varketiliShop" || binding.Interior.Room != "varketiliShop" || binding.Interior.Width != 800 || !binding.Interior.PeerVisible || binding.Checkout.ID != "shopCounter" || binding.Checkout.CenterX != 660 || binding.Checkout.CenterY != 375 || binding.Checkout.Reach != 75 || binding.Checkout.ReachKind != ReachKindCenter { return ErrPolicy }
	return validateArrival(binding.EnterArrival)
}

func validateArrival(rule ArrivalRule) error {
	switch rule.Kind {
	case ArrivalKindLiteral:
		if !finite(rule.Anchor.WorldX) || !finite(rule.Anchor.FloorY) || rule.Target != "" || rule.Gap != 0 { return ErrPolicy }
	case ArrivalKindRightOfTarget:
		if !validIdentifier(rule.Target.String(), 24) || rule.Gap != 76 || rule.Anchor != (Anchor{}) { return ErrPolicy }
	default: return ErrPolicy
	}
	return nil
}
