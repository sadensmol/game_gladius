package world_test

import (
	"testing"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/school"
	"github.com/sadensmol/game_gladius/internal/shop"
	"github.com/sadensmol/game_gladius/internal/world"
)

func TestWorldResolveAndTransitions(t *testing.T) {
	w := world.New()
	if _, err := w.Initial(gameplay.GameplayProfile{}, "owner"); err != nil {
		t.Fatalf("initial: %v", err)
	}
	bindings := world.ShopBindings()
	if bindings.Interior.ID != shop.Place || bindings.Checkout.ID != shop.Checkout {
		t.Fatalf("unexpected shop bindings: %+v", bindings)
	}

	validPlaces := []gameplay.PlaceID{
		shop.Place, "mcdonalds", "club", "passage", "universityStreet", "clubStreet",
		school.PlaceHall, school.PlaceClassroomA, school.PlaceClassroomB, school.PlaceCafe,
		"ground-varketili", "corridor-varketili-1", "corridor-avlabari-5",
		"street-varketili", "street-avlabari", "street-technicalUniversity",
		"varketiliStreet", "avlabariStreet", "varketiliSight", "samgoriSight",
		"varketili", "samgori", "stationSquare", "stationSquare2", "tsereteli", "technicalUniversity",
		"ft-480000", "ftb-485000", "st-480000", "stb-485000",
	}
	for _, id := range validPlaces {
		place, err := w.Resolve(id)
		if err != nil || place.ID != id {
			t.Fatalf("resolve %s failed: %+v %v", id, place, err)
		}
	}
	for _, bad := range []gameplay.PlaceID{"unknown", "corridor-varketili-0", "corridor-varketili-6", "ft-485000", "ftb-480000", "xx-480000"} {
		if _, err := w.Resolve(bad); err == nil {
			t.Fatalf("expected error resolving %s", bad)
		}
	}

	cal := gameplay.WorldTime{GameTimeMS: 480_000}
	ownerAt := func(placeID gameplay.PlaceID, home gameplay.Station, origin gameplay.PortalOrigin) gameplay.OwnerView {
		place, err := w.Resolve(placeID)
		if err != nil {
			t.Fatalf("resolve %s: %v", placeID, err)
		}
		var nav *gameplay.NavigationState
		if origin != gameplay.PortalOriginNone {
			nav = &gameplay.NavigationState{Origin: origin}
		}
		return gameplay.OwnerView{
			Profile: gameplay.GameplayProfile{HomeStop: home, Floor: 2},
			Place:   place,
			Core:    gameplay.CoreState{Navigation: nav},
		}
	}

	cases := []struct {
		from     gameplay.PlaceID
		home     gameplay.Station
		origin   gameplay.PortalOrigin
		target   gameplay.TargetID
		wantRoom gameplay.RoomID
	}{
		{"corridor-varketili-2", gameplay.StationVarketili, gameplay.PortalOriginNone, "door", "ground"},
		{"ground-varketili", gameplay.StationVarketili, gameplay.PortalOriginNone, "door", "corridor"},
		{"ground-varketili", gameplay.StationVarketili, gameplay.PortalOriginNone, "leftDoor", "street"},
		{"street-varketili", gameplay.StationVarketili, gameplay.PortalOriginNone, "leftDoor", "ground"},
		{"street-varketili", gameplay.StationVarketili, gameplay.PortalOriginNone, "door", "varketili"},
		{"street-varketili", gameplay.StationVarketili, gameplay.PortalOriginNone, "shop", shop.Room},
		{shop.Place, gameplay.StationVarketili, gameplay.PortalOriginVarketiliHomeStreet, "leftDoor", "street"},
		{shop.Place, gameplay.StationSamgori, gameplay.PortalOriginVarketiliVisitorStreet, "leftDoor", "varketiliStreet"},
		{"varketiliStreet", gameplay.StationSamgori, gameplay.PortalOriginNone, "leftDoor", "varketili"},
		{"varketiliStreet", gameplay.StationSamgori, gameplay.PortalOriginNone, "door", "varketiliSight"},
		{"varketiliSight", gameplay.StationSamgori, gameplay.PortalOriginNone, "leftDoor", "varketiliStreet"},
		{"street-avlabari", gameplay.StationAvlabari, gameplay.PortalOriginNone, "school", school.RoomHall},
		{school.PlaceHall, gameplay.StationAvlabari, gameplay.PortalOriginAvlabariHomeStreet, "leftDoor", "street"},
		{school.PlaceHall, gameplay.StationAvlabari, gameplay.PortalOriginAvlabariHomeStreet, "classroomA", school.RoomClassroomA},
		{school.PlaceHall, gameplay.StationAvlabari, gameplay.PortalOriginAvlabariHomeStreet, "classroomB", school.RoomClassroomB},
		{school.PlaceHall, gameplay.StationAvlabari, gameplay.PortalOriginAvlabariHomeStreet, "cafe", school.RoomCafe},
		{school.PlaceClassroomA, gameplay.StationAvlabari, gameplay.PortalOriginAvlabariHomeStreet, "hall", school.RoomHall},
		{"stationSquare", gameplay.StationVarketili, gameplay.PortalOriginNone, "door", "passage"},
		{"passage", gameplay.StationVarketili, gameplay.PortalOriginNone, "leftDoor", "stationSquare"},
		{"passage", gameplay.StationVarketili, gameplay.PortalOriginNone, "door", "stationSquare2"},
		{"stationSquare2", gameplay.StationVarketili, gameplay.PortalOriginNone, "leftDoor", "passage"},
		{"technicalUniversity", gameplay.StationVarketili, gameplay.PortalOriginNone, "door", "universityStreet"},
		{"universityStreet", gameplay.StationVarketili, gameplay.PortalOriginNone, "leftDoor", "technicalUniversity"},
		{"universityStreet", gameplay.StationVarketili, gameplay.PortalOriginNone, "door", "clubStreet"},
		{"clubStreet", gameplay.StationVarketili, gameplay.PortalOriginNone, "door", "universityStreet"},
		{"clubStreet", gameplay.StationVarketili, gameplay.PortalOriginNone, "restaurant", "mcdonalds"},
		{"clubStreet", gameplay.StationVarketili, gameplay.PortalOriginNone, "leftDoor", "club"},
		{"mcdonalds", gameplay.StationVarketili, gameplay.PortalOriginNone, "leftDoor", "clubStreet"},
		{"club", gameplay.StationVarketili, gameplay.PortalOriginNone, "door", "clubStreet"},
		{"varketili", gameplay.StationVarketili, gameplay.PortalOriginNone, "trainDoor", "firstTrain"},
		{"ft-480000", gameplay.StationVarketili, gameplay.PortalOriginNone, "trainDoor", "varketili"},
		{"varketili", gameplay.StationSamgori, gameplay.PortalOriginNone, "leftDoor", "varketiliStreet"},
		{"varketili", gameplay.StationVarketili, gameplay.PortalOriginNone, "leftDoor", "street"},
	}
	for _, tc := range cases {
		tr, err := w.Transition(ownerAt(tc.from, tc.home, tc.origin), tc.target, cal)
		if err != nil || tr.Destination.Room != tc.wantRoom {
			t.Fatalf("transition %s -[%s]-> want %s, got %+v err=%v", tc.from, tc.target, tc.wantRoom, tr.Destination.Room, err)
		}
	}
	kitchenOwner := gameplay.OwnerView{
		Profile: gameplay.GameplayProfile{HomeStop: gameplay.StationVarketili, Floor: 3},
		Place:   gameplay.Place{ID: "pr-1", Room: "kitchen"},
	}
	if tr, err := w.Transition(kitchenOwner, "door", cal); err != nil || tr.Destination.Room != "corridor" {
		t.Fatalf("kitchen->corridor failed: %+v %v", tr, err)
	}
	if _, err := w.Transition(ownerAt("passage", gameplay.StationVarketili, gameplay.PortalOriginNone), "shop", cal); err == nil {
		t.Fatalf("expected error on invalid transition")
	}
	if _, err := w.Transition(ownerAt("technicalUniversity", gameplay.StationVarketili, gameplay.PortalOriginNone), "leftDoor", cal); err == nil {
		t.Fatalf("expected error leaving technicalUniversity via leftDoor for non-home player")
	}
	if tr, err := w.Transition(ownerAt("technicalUniversity", gameplay.StationTechnicalUniversity, gameplay.PortalOriginNone), "leftDoor", cal); err != nil || tr.Destination.Room != "street" {
		t.Fatalf("technicalUniversity home leftDoor failed: %+v %v", tr, err)
	}
}

// prevents seated train players from receiving walking-floor contacts instead of cushion contacts.
func TestTrainSeatContactAnchors(t *testing.T) {
	const cushionY = 400
	const walkingFloorY = 580

	for _, id := range []gameplay.PlaceID{"ft-480000", "ftb-485000", "st-480000", "stb-485000"} {
		t.Run(id.String(), func(t *testing.T) {
			t.Parallel()

			place, err := world.New().Resolve(id)
			if err != nil {
				t.Fatalf("resolve %s: %v", id, err)
			}
			if place.FloorY != walkingFloorY {
				t.Errorf("walking floor = %v, want %v", place.FloorY, walkingFloorY)
			}
			want := map[gameplay.TrainSeat]gameplay.Anchor{
				gameplay.TrainSeatSeat1: {WorldX: 122.5, FloorY: cushionY},
				gameplay.TrainSeatSeat2: {WorldX: 247.5, FloorY: cushionY},
				gameplay.TrainSeatSeat3: {WorldX: 552.5, FloorY: cushionY},
				gameplay.TrainSeatSeat4: {WorldX: 677.5, FloorY: cushionY},
			}
			if len(place.SeatAnchors) != len(want) {
				t.Fatalf("seat count = %d, want %d", len(place.SeatAnchors), len(want))
			}
			for _, seat := range place.SeatAnchors {
				anchor, ok := want[seat.Seat]
				if !ok {
					t.Errorf("unexpected or duplicate seat %s", seat.Seat)
					continue
				}
				if seat.Anchor != anchor {
					t.Errorf("seat %s contact = %+v, want %+v", seat.Seat, seat.Anchor, anchor)
				}
				delete(want, seat.Seat)
			}
		})
	}
}
