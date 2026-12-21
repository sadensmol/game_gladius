package world

import (
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/school"
	"github.com/sadensmol/game_gladius/internal/shop"
)

var allStations = []gameplay.Station{
	gameplay.StationVarketili,
	gameplay.StationSamgori,
	gameplay.StationIsani,
	gameplay.StationAragveli300,
	gameplay.StationAvlabari,
	gameplay.StationLibertySquare,
	gameplay.StationRustaveli,
	gameplay.StationMarjanishvili,
	gameplay.StationStationSquare,
	gameplay.StationTsereteli,
	gameplay.StationTechnicalUniversity,
}

var cityStations = allStations[:10]

const (
	roomWidth   = 800.0
	streetWidth = 3200.0
	clubWidth   = 2400.0
	floorY      = 580.0
	trainSeatY  = 400.0
	publicMinX  = 100.0
	publicMaxX  = 700.0
	streetMinX  = 100.0
	streetMaxX  = 3100.0
	clubMinX    = 100.0
	clubMaxX    = 2300.0
)

type World struct{}

func New() *World { return &World{} }

func leftDoorTarget() gameplay.TargetSpec {
	return gameplay.TargetSpec{
		ID:        "leftDoor",
		Bounds:    gameplay.Box{X: 10, Y: 90, Width: 150, Height: 330},
		CenterX:   85,
		CenterY:   255,
		Reach:     75,
		ReachKind: gameplay.ReachKindCenter,
		Enabled:   true,
	}
}

func rightDoorTarget() gameplay.TargetSpec {
	return gameplay.TargetSpec{
		ID:        "door",
		Bounds:    gameplay.Box{X: 640, Y: 90, Width: 150, Height: 330},
		CenterX:   662.5,
		CenterY:   255,
		Reach:     75,
		ReachKind: gameplay.ReachKindCenter,
		Enabled:   true,
	}
}

func trainDoorTarget(enabled bool) gameplay.TargetSpec {
	return gameplay.TargetSpec{
		ID:        "trainDoor",
		Bounds:    gameplay.Box{X: 315, Y: 140, Width: 170, Height: 280},
		CenterX:   400,
		CenterY:   280,
		Reach:     75,
		ReachKind: gameplay.ReachKindCenter,
		Enabled:   enabled,
	}
}

func shopPortalTarget() gameplay.TargetSpec {
	return gameplay.TargetSpec{
		ID:        "shop",
		Bounds:    gameplay.Box{X: 2125, Y: 240, Width: 150, Height: 180},
		CenterX:   2200,
		CenterY:   330,
		Reach:     75,
		ReachKind: gameplay.ReachKindCenter,
		Enabled:   true,
	}
}

func schoolPortalTarget() gameplay.TargetSpec {
	return gameplay.TargetSpec{
		ID:        "school",
		Bounds:    gameplay.Box{X: 2158, Y: 308, Width: 84, Height: 112},
		CenterX:   2200,
		CenterY:   364,
		Reach:     75,
		ReachKind: gameplay.ReachKindCenter,
		Enabled:   true,
	}
}

func shopCheckoutTarget() gameplay.TargetSpec {
	return gameplay.TargetSpec{
		ID:        shop.Checkout,
		Bounds:    gameplay.Box{X: 560, Y: 200, Width: 200, Height: 350},
		CenterX:   660,
		CenterY:   375,
		Reach:     75,
		ReachKind: gameplay.ReachKindCenter,
		Enabled:   true,
	}
}

func shopInteriorPlace() gameplay.Place {
	return gameplay.Place{
		ID:          shop.Place,
		Room:        shop.Room,
		PeerVisible: true,
		Width:       roomWidth,
		FloorY:      floorY,
		MinX:        publicMinX,
		MaxX:        publicMaxX,
		Targets:     []gameplay.TargetSpec{leftDoorTarget(), shopCheckoutTarget()},
	}
}

func ShopBindings() gameplay.ShopWorldBindings {
	return gameplay.ShopWorldBindings{
		Origins: [2]gameplay.ShopOriginBinding{
			{
				Origin:        gameplay.PortalOriginVarketiliHomeStreet,
				Source:        "varketiliStreet",
				Portal:        "shop",
				ReturnArrival: gameplay.ArrivalRule{Kind: gameplay.ArrivalKindRightOfTarget, Target: "shop", Gap: 76},
			},
			{
				Origin:        gameplay.PortalOriginVarketiliVisitorStreet,
				Source:        "varketiliStreet",
				Portal:        "shop",
				ReturnArrival: gameplay.ArrivalRule{Kind: gameplay.ArrivalKindRightOfTarget, Target: "shop", Gap: 76},
			},
		},
		Interior:     shopInteriorPlace(),
		Checkout:     shopCheckoutTarget(),
		EnterArrival: gameplay.ArrivalRule{Kind: gameplay.ArrivalKindRightOfTarget, Target: "leftDoor", Gap: 76},
	}
}

func (w *World) Initial(_ gameplay.GameplayProfile, _ gameplay.OwnerID) (gameplay.WorldSpawn, error) {
	return gameplay.WorldSpawn{Arrival: gameplay.Anchor{WorldX: 465, FloorY: floorY}}, nil
}

func (w *World) Resolve(id gameplay.PlaceID) (gameplay.Place, error) {
	value := id.String()
	switch value {
	case shop.Place.String():
		return shopInteriorPlace(), nil
	case "mcdonalds":
		return gameplay.Place{
			ID:          "mcdonalds",
			Room:        "mcdonalds",
			PeerVisible: true,
			Width:       roomWidth,
			FloorY:      floorY,
			MinX:        publicMinX,
			MaxX:        publicMaxX,
			Targets: []gameplay.TargetSpec{
				leftDoorTarget(),
				{ID: "counter", Bounds: gameplay.Box{X: 225, Y: 240, Width: 350, Height: 310}, CenterX: 400, CenterY: 395, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
				{ID: "table", Bounds: gameplay.Box{X: 585, Y: 410, Width: 205, Height: 170}, CenterX: 687.5, CenterY: 495, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
			},
		}, nil
	case "club":
		return gameplay.Place{
			ID:          "club",
			Room:        "club",
			PeerVisible: true,
			Width:       clubWidth,
			FloorY:      floorY,
			MinX:        clubMinX,
			MaxX:        clubMaxX,
			Targets: []gameplay.TargetSpec{
				{ID: "door", Bounds: gameplay.Box{X: 2240, Y: 90, Width: 150, Height: 330}, CenterX: 2262.5, CenterY: 255, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
			},
		}, nil
	case "passage":
		return gameplay.Place{
			ID:          "passage",
			Room:        "passage",
			PeerVisible: true,
			Width:       roomWidth,
			FloorY:      floorY,
			MinX:        publicMinX,
			MaxX:        publicMaxX,
			Targets:     []gameplay.TargetSpec{leftDoorTarget(), rightDoorTarget()},
		}, nil
	case "universityStreet":
		return gameplay.Place{
			ID:          "universityStreet",
			Room:        "universityStreet",
			PeerVisible: true,
			Width:       streetWidth,
			FloorY:      floorY,
			MinX:        streetMinX,
			MaxX:        streetMaxX,
			Targets: []gameplay.TargetSpec{
				{ID: "leftDoor", Bounds: gameplay.Box{X: 1125, Y: 240, Width: 150, Height: 180}, CenterX: 1200, CenterY: 330, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
				{ID: "door", Bounds: gameplay.Box{X: 2725, Y: 90, Width: 150, Height: 330}, CenterX: 2800, CenterY: 255, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
			},
		}, nil
	case "clubStreet":
		return gameplay.Place{
			ID:          "clubStreet",
			Room:        "clubStreet",
			PeerVisible: true,
			Width:       streetWidth,
			FloorY:      floorY,
			MinX:        streetMinX,
			MaxX:        streetMaxX,
			Targets: []gameplay.TargetSpec{
				{ID: "leftDoor", Bounds: gameplay.Box{X: 325, Y: 90, Width: 150, Height: 330}, CenterX: 400, CenterY: 255, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
				{ID: "restaurant", Bounds: gameplay.Box{X: 1556, Y: 318, Width: 88, Height: 102}, CenterX: 1600, CenterY: 369, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
				{ID: "door", Bounds: gameplay.Box{X: 2725, Y: 90, Width: 150, Height: 330}, CenterX: 2800, CenterY: 255, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
			},
		}, nil
	case school.PlaceHall.String():
		return gameplay.Place{
			ID:          school.PlaceHall,
			Room:        school.RoomHall,
			PeerVisible: true,
			Width:       roomWidth,
			FloorY:      floorY,
			MinX:        publicMinX,
			MaxX:        publicMaxX,
			Targets: []gameplay.TargetSpec{
				leftDoorTarget(),
				{ID: "classroomA", Bounds: gameplay.Box{X: 245, Y: 200, Width: 110, Height: 220}, CenterX: 300, CenterY: 310, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
				{ID: "classroomB", Bounds: gameplay.Box{X: 445, Y: 200, Width: 110, Height: 220}, CenterX: 500, CenterY: 310, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
				{ID: "cafe", Bounds: gameplay.Box{X: 645, Y: 200, Width: 110, Height: 220}, CenterX: 700, CenterY: 310, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
			},
		}, nil
	case school.PlaceClassroomA.String():
		return gameplay.Place{
			ID:          school.PlaceClassroomA,
			Room:        school.RoomClassroomA,
			PeerVisible: true,
			Width:       roomWidth,
			FloorY:      floorY,
			MinX:        publicMinX,
			MaxX:        publicMaxX,
			Targets: []gameplay.TargetSpec{
				{ID: "hall", Bounds: gameplay.Box{X: 10, Y: 90, Width: 150, Height: 330}, CenterX: 85, CenterY: 255, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
				{ID: "teacher", Bounds: gameplay.Box{X: 460, Y: 210, Width: 240, Height: 240}, CenterX: 580, CenterY: 330, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
			},
		}, nil
	case school.PlaceClassroomB.String():
		return gameplay.Place{
			ID:          school.PlaceClassroomB,
			Room:        school.RoomClassroomB,
			PeerVisible: true,
			Width:       roomWidth,
			FloorY:      floorY,
			MinX:        publicMinX,
			MaxX:        publicMaxX,
			Targets: []gameplay.TargetSpec{
				{ID: "hall", Bounds: gameplay.Box{X: 10, Y: 90, Width: 150, Height: 330}, CenterX: 85, CenterY: 255, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
				{ID: "teacher", Bounds: gameplay.Box{X: 460, Y: 210, Width: 240, Height: 240}, CenterX: 580, CenterY: 330, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
			},
		}, nil
	case school.PlaceCafe.String():
		return gameplay.Place{
			ID:          school.PlaceCafe,
			Room:        school.RoomCafe,
			PeerVisible: true,
			Width:       roomWidth,
			FloorY:      floorY,
			MinX:        publicMinX,
			MaxX:        publicMaxX,
			Targets: []gameplay.TargetSpec{
				{ID: "hall", Bounds: gameplay.Box{X: 10, Y: 90, Width: 150, Height: 330}, CenterX: 85, CenterY: 255, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
				{ID: "counter", Bounds: gameplay.Box{X: 250, Y: 320, Width: 190, Height: 140}, CenterX: 345, CenterY: 390, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
				{ID: "seat", Bounds: gameplay.Box{X: 510, Y: 405, Width: 90, Height: 150}, CenterX: 555, CenterY: 480, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
				{ID: "sink", Bounds: gameplay.Box{X: 670, Y: 320, Width: 100, Height: 140}, CenterX: 720, CenterY: 390, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
			},
		}, nil
	}

	if station, ok := parsePrefixedStation(value, "lift-"); ok {
		return gameplay.Place{
			ID:          id,
			Room:        "lift",
			PeerVisible: true,
			Width:       roomWidth,
			FloorY:      floorY,
			MinX:        publicMinX,
			MaxX:        publicMaxX,
			Lift:        &gameplay.LiftSpec{Station: station, FloorCount: 5, FloorRealMS: 1000, BoardRealMS: 500},
		}, nil
	}
	if station, ok := parsePrefixedStation(value, "ground-"); ok {
		return gameplay.Place{
			ID:          id,
			Room:        "ground",
			PeerVisible: true,
			Width:       roomWidth,
			FloorY:      floorY,
			MinX:        publicMinX,
			MaxX:        publicMaxX,
			Targets:     []gameplay.TargetSpec{leftDoorTarget(), rightDoorTarget()},
			Lift:        &gameplay.LiftSpec{Station: station, InitialFloor: 0, FloorCount: 5, FloorRealMS: 1000, BoardRealMS: 500},
		}, nil
	}
	if station, _, ok := parseCorridor(value); ok {
		return gameplay.Place{
			ID:          id,
			Room:        "corridor",
			PeerVisible: true,
			Width:       roomWidth,
			FloorY:      floorY,
			MinX:        publicMinX,
			MaxX:        publicMaxX,
			Targets:     []gameplay.TargetSpec{leftDoorTarget(), rightDoorTarget()},
			Lift:        &gameplay.LiftSpec{Station: station, InitialFloor: 0, FloorCount: 5, FloorRealMS: 1000, BoardRealMS: 500},
		}, nil
	}
	if station, ok := parsePrefixedStation(value, "street-"); ok {
		targets := []gameplay.TargetSpec{
			{ID: "leftDoor", Bounds: gameplay.Box{X: 325, Y: 90, Width: 150, Height: 330}, CenterX: 400, CenterY: 255, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
			{ID: "door", Bounds: gameplay.Box{X: 1125, Y: 240, Width: 150, Height: 180}, CenterX: 1200, CenterY: 330, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
			{ID: "streetApple", Bounds: gameplay.Box{X: 770, Y: 490, Width: 60, Height: 60}, CenterX: 800, CenterY: 520, Reach: 75, ReachKind: gameplay.ReachKindDrawnEdge, Enabled: true},
		}
		if station == gameplay.StationAvlabari {
			targets = append(targets, schoolPortalTarget())
		}
		if station == gameplay.StationVarketili {
			targets = append(targets, shopPortalTarget())
		}
		return gameplay.Place{
			ID:          id,
			Room:        "street",
			PeerVisible: true,
			Width:       streetWidth,
			FloorY:      floorY,
			MinX:        streetMinX,
			MaxX:        streetMaxX,
			Targets:     targets,
		}, nil
	}

	for _, station := range cityStations {
		if value == fmt.Sprintf("%sStreet", station) {
			targets := []gameplay.TargetSpec{
				{ID: "leftDoor", Bounds: gameplay.Box{X: 1125, Y: 240, Width: 150, Height: 180}, CenterX: 1200, CenterY: 330, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
				{ID: "door", Bounds: gameplay.Box{X: 2725, Y: 90, Width: 150, Height: 330}, CenterX: 2800, CenterY: 255, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
			}
			if station == gameplay.StationAvlabari {
				targets = append(targets, schoolPortalTarget())
			}
			if station == gameplay.StationVarketili {
				targets = append(targets, shopPortalTarget())
			}
			return gameplay.Place{
				ID:          id,
				Room:        gameplay.RoomID(value),
				PeerVisible: true,
				Width:       streetWidth,
				FloorY:      floorY,
				MinX:        streetMinX,
				MaxX:        streetMaxX,
				Targets:     targets,
			}, nil
		}
		if value == fmt.Sprintf("%sSight", station) {
			targets := []gameplay.TargetSpec{
				{ID: "leftDoor", Bounds: gameplay.Box{X: 325, Y: 90, Width: 150, Height: 330}, CenterX: 400, CenterY: 255, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
			}
			if station == gameplay.StationIsani {
				targets = append(targets, gameplay.TargetSpec{ID: "shopping", Bounds: gameplay.Box{X: 1668, Y: 312, Width: 104, Height: 66}, CenterX: 1720, CenterY: 345, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true})
			}
			return gameplay.Place{
				ID:          id,
				Room:        gameplay.RoomID(value),
				PeerVisible: true,
				Width:       streetWidth,
				FloorY:      floorY,
				MinX:        streetMinX,
				MaxX:        streetMaxX,
				Targets:     targets,
			}, nil
		}
	}

	if value == "isaniShopping" {
		return gameplay.Place{
			ID:          id,
			Room:        "isaniShopping",
			PeerVisible: false,
			Width:       roomWidth,
			FloorY:      floorY,
			MinX:        publicMinX,
			MaxX:        publicMaxX,
			Targets: []gameplay.TargetSpec{
				leftDoorTarget(),
				{ID: "shopCounter", Bounds: gameplay.Box{X: 190, Y: 280, Width: 320, Height: 270}, CenterX: 350, CenterY: 415, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
			},
		}, nil
	}

	if value == "stationSquare2" || slices.Contains(allStations, gameplay.Station(value)) {
		targets := []gameplay.TargetSpec{leftDoorTarget(), trainDoorTarget(false)}
		if value == "stationSquare" || value == "technicalUniversity" {
			targets = append(targets, rightDoorTarget())
		}
		return gameplay.Place{
			ID:          id,
			Room:        gameplay.RoomID(value),
			PeerVisible: true,
			Width:       roomWidth,
			FloorY:      floorY,
			MinX:        publicMinX,
			MaxX:        publicMaxX,
			Targets:     targets,
		}, nil
	}

	if route, origin, ok := parseTrainInstance(value); ok {
		seat2 := gameplay.TrainSeatSeat2
		seat3 := gameplay.TrainSeatSeat3
		return gameplay.Place{
			ID:          id,
			Room:        gameplay.RoomID(route),
			PeerVisible: true,
			Width:       roomWidth,
			FloorY:      floorY,
			MinX:        publicMinX,
			MaxX:        publicMaxX,
			Targets:     []gameplay.TargetSpec{trainDoorTarget(false)},
			SeatAnchors: []gameplay.SeatAnchor{
				{Seat: gameplay.TrainSeatSeat1, Anchor: gameplay.Anchor{WorldX: 122.5, FloorY: trainSeatY}},
				{Seat: gameplay.TrainSeatSeat2, Anchor: gameplay.Anchor{WorldX: 247.5, FloorY: trainSeatY}},
				{Seat: gameplay.TrainSeatSeat3, Anchor: gameplay.Anchor{WorldX: 552.5, FloorY: trainSeatY}},
				{Seat: gameplay.TrainSeatSeat4, Anchor: gameplay.Anchor{WorldX: 677.5, FloorY: trainSeatY}},
			},
			Train: &gameplay.TrainSpec{
				Route:        route,
				OriginGameMS: origin,
				PeriodGameMS: 10000,
				LegGameMS:    3000,
				DwellGameMS:  2000,
			},
			NpcPrototypes: []gameplay.NpcPrototype{
				{ID: 1, Picture: "passenger-woman", Spawn: gameplay.Anchor{WorldX: 247.5, FloorY: floorY}, Seat: &seat2, Gender: gameplay.GenderGirl, Age: 25, DrawingScale: 1},
				{ID: 2, Picture: "passenger-man", Spawn: gameplay.Anchor{WorldX: 552.5, FloorY: floorY}, Seat: &seat3, Gender: gameplay.GenderBoy, Age: 40, DrawingScale: 1},
			},
		}, nil
	}

	return gameplay.Place{}, fmt.Errorf("cannot resolve unknown place %s: %w", value, gameplay.ErrPolicy)
}

func (w *World) Transition(owner gameplay.OwnerView, target gameplay.TargetID, calendar gameplay.WorldTime) (gameplay.WorldTransition, error) {
	room := owner.Place.Room
	home := owner.Profile.HomeStop
	floor := int8(owner.Profile.Floor)

	switch {
	case room == "kitchen" && target == "door":
		dest, err := w.Resolve(gameplay.PlaceID(fmt.Sprintf("corridor-%s-%d", home, floor)))
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 246), nil

	case room == "corridor" && target == "door":
		station := home
		if owner.Place.Lift != nil {
			station = owner.Place.Lift.Station
		}
		dest, err := w.Resolve(gameplay.PlaceID(fmt.Sprintf("ground-%s", station)))
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return gameplay.WorldTransition{
			Destination: dest,
			Arrival:     gameplay.Anchor{WorldX: 560, FloorY: floorY},
			Kind:        gameplay.DoorKindLift,
			DurationMS:  uint32(floor)*1000 + 500,
			FromFloor:   floor,
			ToFloor:     0,
		}, nil

	case room == "ground" && target == "door":
		station := home
		if owner.Place.Lift != nil {
			station = owner.Place.Lift.Station
		}
		dest, err := w.Resolve(gameplay.PlaceID(fmt.Sprintf("corridor-%s-%d", station, floor)))
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return gameplay.WorldTransition{
			Destination: dest,
			Arrival:     gameplay.Anchor{WorldX: 560, FloorY: floorY},
			Kind:        gameplay.DoorKindLift,
			DurationMS:  uint32(floor)*1000 + 500,
			FromFloor:   0,
			ToFloor:     floor,
		}, nil

	case room == "ground" && target == "leftDoor":
		station := home
		if owner.Place.Lift != nil {
			station = owner.Place.Lift.Station
		}
		dest, err := w.Resolve(gameplay.PlaceID(fmt.Sprintf("street-%s", station)))
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 560), nil

	case room == "street" && target == "leftDoor":
		station, ok := parsePrefixedStation(owner.Place.ID.String(), "street-")
		if !ok {
			station = home
		}
		dest, err := w.Resolve(gameplay.PlaceID(fmt.Sprintf("ground-%s", station)))
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 246), nil

	case room == "street" && target == "door":
		station, ok := parsePrefixedStation(owner.Place.ID.String(), "street-")
		if !ok {
			station = home
		}
		dest, err := w.Resolve(gameplay.PlaceID(station))
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 246), nil

	case (room == "street" || room == "avlabariStreet") && target == "school":
		dest, err := w.Resolve(school.PlaceHall)
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		origin := gameplay.PortalOriginAvlabariVisitorStreet
		if room == "street" {
			origin = gameplay.PortalOriginAvlabariHomeStreet
		}
		tr := doorTransition(dest, 246)
		tr.PortalOrigin = origin
		return tr, nil

	case (room == "street" || room == "varketiliStreet") && target == "shop":
		dest, err := w.Resolve(shop.Place)
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		origin := gameplay.PortalOriginVarketiliVisitorStreet
		if room == "street" {
			origin = gameplay.PortalOriginVarketiliHomeStreet
		}
		tr := doorTransition(dest, 246)
		tr.PortalOrigin = origin
		return tr, nil

	case room == shop.Room && target == "leftDoor":
		destID := gameplay.PlaceID("varketiliStreet")
		if owner.Core.Navigation != nil && owner.Core.Navigation.Origin == gameplay.PortalOriginVarketiliHomeStreet {
			destID = "street-varketili"
		}
		dest, err := w.Resolve(destID)
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 2351), nil

	case room == school.RoomHall && target == "leftDoor":
		destID := gameplay.PlaceID("avlabariStreet")
		if owner.Core.Navigation != nil && owner.Core.Navigation.Origin == gameplay.PortalOriginAvlabariHomeStreet {
			destID = "street-avlabari"
		}
		dest, err := w.Resolve(destID)
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 2320), nil

	case room == school.RoomHall && (target == "classroomA" || target == "classroomB" || target == "cafe"):
		placeID := school.PlaceClassroomA
		if target == "classroomB" {
			placeID = school.PlaceClassroomB
		} else if target == "cafe" {
			placeID = school.PlaceCafe
		}
		dest, err := w.Resolve(placeID)
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 246), nil

	case (room == school.RoomClassroomA || room == school.RoomClassroomB || room == school.RoomCafe) && target == "hall":
		dest, err := w.Resolve(school.PlaceHall)
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 246), nil

	case room == "passage" && target == "leftDoor":
		dest, err := w.Resolve("stationSquare")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 560), nil

	case room == "passage" && target == "door":
		dest, err := w.Resolve("stationSquare2")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 246), nil

	case room == "stationSquare" && target == "door":
		dest, err := w.Resolve("passage")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 246), nil

	case room == "stationSquare2" && target == "leftDoor":
		dest, err := w.Resolve("passage")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 560), nil

	case room == "technicalUniversity" && target == "door":
		dest, err := w.Resolve("universityStreet")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 1360), nil

	case room == "universityStreet" && target == "leftDoor":
		dest, err := w.Resolve("technicalUniversity")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 560), nil

	case room == "universityStreet" && target == "door":
		dest, err := w.Resolve("clubStreet")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 2600), nil

	case room == "clubStreet" && target == "door":
		dest, err := w.Resolve("universityStreet")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 2600), nil

	case room == "clubStreet" && target == "restaurant":
		dest, err := w.Resolve("mcdonalds")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 246), nil

	case room == "clubStreet" && target == "leftDoor":
		dest, err := w.Resolve("club")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 2100), nil

	case room == "mcdonalds" && target == "leftDoor":
		dest, err := w.Resolve("clubStreet")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 1480), nil

	case room == "club" && target == "door":
		dest, err := w.Resolve("clubStreet")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 560), nil
	}

	if target == "trainDoor" {
		if owner.Place.Train != nil {
			journey := gameplay.TrainJourney(*owner.Place.Train, calendar.GameTimeMS)
			if journey == nil || !journey.DoorsOpen {
				return gameplay.WorldTransition{}, gameplay.ErrPolicy
			}
			destID := gameplay.PlaceID(journey.CurrentStop)
			if (owner.Place.Train.Route == gameplay.TrainRouteSecondTrain || owner.Place.Train.Route == gameplay.TrainRouteSecondTrainBack) && journey.CurrentStop == gameplay.StationStationSquare {
				destID = "stationSquare2"
			}
			dest, err := w.Resolve(destID)
			if err != nil {
				return gameplay.WorldTransition{}, err
			}
			return doorTransition(dest, 400), nil
		}
		journey, origin := gameplay.PlatformTrain(room, calendar.GameTimeMS)
		if journey == nil || !journey.DoorsOpen {
			return gameplay.WorldTransition{}, gameplay.ErrPolicy
		}
		route := gameplay.TrainRoute(journey.Train)
		trainID := gameplay.PlaceID(fmt.Sprintf("%s-%d", gameplay.TrainPrefix(route), origin))
		dest, err := w.Resolve(trainID)
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 400), nil
	}

	if slices.Contains(allStations, gameplay.Station(room)) && target == "leftDoor" {
		station := gameplay.Station(room)
		if station == gameplay.StationTechnicalUniversity && station != home {
			return gameplay.WorldTransition{}, fmt.Errorf("cannot leave technicalUniversity via leftDoor for non-home player: %w", gameplay.ErrPolicy)
		}
		destID := gameplay.PlaceID(fmt.Sprintf("%sStreet", station))
		if station == home {
			destID = gameplay.PlaceID(fmt.Sprintf("street-%s", station))
		}
		dest, err := w.Resolve(destID)
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 1360), nil
	}

	for _, station := range cityStations {
		if room == gameplay.RoomID(fmt.Sprintf("%sStreet", station)) {
			if target == "leftDoor" {
				dest, err := w.Resolve(gameplay.PlaceID(station))
				if err != nil {
					return gameplay.WorldTransition{}, err
				}
				return doorTransition(dest, 246), nil
			}
			if target == "door" {
				dest, err := w.Resolve(gameplay.PlaceID(fmt.Sprintf("%sSight", station)))
				if err != nil {
					return gameplay.WorldTransition{}, err
				}
				return doorTransition(dest, 560), nil
			}
		}
		if room == gameplay.RoomID(fmt.Sprintf("%sSight", station)) && target == "leftDoor" {
			dest, err := w.Resolve(gameplay.PlaceID(fmt.Sprintf("%sStreet", station)))
			if err != nil {
				return gameplay.WorldTransition{}, err
			}
			return doorTransition(dest, 2600), nil
		}
	}

	if room == "isaniSight" && target == "shopping" {
		dest, err := w.Resolve("isaniShopping")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 246), nil
	}
	if room == "isaniShopping" && target == "leftDoor" {
		dest, err := w.Resolve("isaniSight")
		if err != nil {
			return gameplay.WorldTransition{}, err
		}
		return doorTransition(dest, 1575), nil
	}

	return gameplay.WorldTransition{}, fmt.Errorf("cannot resolve transition from %s via %s: %w", room, target, gameplay.ErrPolicy)
}

func doorTransition(dest gameplay.Place, arrivalX float64) gameplay.WorldTransition {
	return gameplay.WorldTransition{
		Destination: dest,
		Arrival:     gameplay.Anchor{WorldX: arrivalX, FloorY: dest.FloorY},
		Kind:        gameplay.DoorKindDoor,
		DurationMS:  500,
	}
}

func parsePrefixedStation(value, prefix string) (gameplay.Station, bool) {
	if !strings.HasPrefix(value, prefix) {
		return "", false
	}
	station := gameplay.Station(strings.TrimPrefix(value, prefix))
	return station, slices.Contains(allStations, station)
}

func parseCorridor(value string) (gameplay.Station, uint8, bool) {
	parts := strings.Split(value, "-")
	if len(parts) != 3 || parts[0] != "corridor" {
		return "", 0, false
	}
	station := gameplay.Station(parts[1])
	if !slices.Contains(allStations, station) {
		return "", 0, false
	}
	floor, err := strconv.Atoi(parts[2])
	if err != nil || floor < 1 || floor > 5 {
		return "", 0, false
	}
	return station, uint8(floor), true
}

func parseTrainInstance(value string) (gameplay.TrainRoute, uint64, bool) {
	parts := strings.Split(value, "-")
	if len(parts) != 2 {
		return "", 0, false
	}
	var route gameplay.TrainRoute
	switch parts[0] {
	case "ft":
		route = gameplay.TrainRouteFirstTrain
	case "ftb":
		route = gameplay.TrainRouteFirstTrainBack
	case "st":
		route = gameplay.TrainRouteSecondTrain
	case "stb":
		route = gameplay.TrainRouteSecondTrainBack
	default:
		return "", 0, false
	}
	origin, err := strconv.ParseUint(parts[1], 10, 64)
	if err != nil || origin > gameplay.MaxSafeCounter || strconv.FormatUint(origin, 10) != parts[1] {
		return "", 0, false
	}
	if route == gameplay.TrainRouteFirstTrainBack || route == gameplay.TrainRouteSecondTrainBack {
		if origin%10000 != 5000 {
			return "", 0, false
		}
	} else if origin%10000 != 0 {
		return "", 0, false
	}
	return route, origin, true
}
