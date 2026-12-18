package gameplay_test

import (
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/hydration"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/world"
)

func TestAdultKitchenExceedingTwelveTargetsSucceeds(t *testing.T) {
	rt, clock := newFullRuntime(t)
	conn, owner := openPlayer(t, rt, 480_000, gameplay.StationVarketili, 20, 31)

	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	if owner.Place.Room != "kitchen" {
		t.Fatalf("expected kitchen, got %s", owner.Place.Room)
	}

	walkTo(t, rt, clock, conn, &owner, 350)
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "stove"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("cook pie: %+v", res)
	}
	clock.Advance(10 * time.Second)
	deliver(t, rt, conn, &owner)

	for _, holder := range []struct {
		id gameplay.TargetID
		x  float64
	}{
		{id: "fridge", x: 234},
		{id: "wallCabinet", x: 473},
		{id: "baseCabinet", x: 461},
	} {
		walkTo(t, rt, clock, conn, &owner, holder.x)
		if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: holder.id}); res.Status != gameplay.IntentStatusApplied {
			t.Fatalf("open %s: %+v", holder.id, res)
		}
	}

	walkTo(t, rt, clock, conn, &owner, 390)
	deliver(t, rt, conn, &owner)
	if len(owner.Place.Targets) <= 12 || len(owner.Place.Targets) > 24 {
		t.Fatalf("expected 13..24 kitchen targets for adult, got %d", len(owner.Place.Targets))
	}
	hasPie := false
	for _, tgt := range owner.Place.Targets {
		if tgt.ID == "pie" {
			hasPie = true
		}
	}
	if !hasPie {
		t.Fatalf("expected ready pie target in kitchen targets")
	}
}

func TestCreateSoloTimeOverflowCapAndDetachedGameEviction(t *testing.T) {
	rt, clock := newFullRuntime(t)
	badConn, err := rt.ReserveConnection()
	if err != nil {
		t.Fatalf("reserve badConn: %v", err)
	}
	belt := gameplay.BeltWhite
	var badNonce [32]byte
	badNonce[0] = 1
	_, err = rt.Open(badConn, gameplay.CreateRequest{
		Seed: gameplay.BootstrapSeed{
			SoloTimeMS: float64(gameplay.MaxSafeCounter),
			Profile: gameplay.GameplayProfile{
				Gender:   gameplay.GenderGirl,
				Age:      18,
				Kimono:   gameplay.KimonoBlack,
				Belt:     &belt,
				HomeStop: gameplay.StationVarketili,
				Floor:    1,
			},
		},
		StartNonce: badNonce,
	})
	if !errors.Is(err, gameplay.ErrPolicy) {
		t.Fatalf("expected ErrPolicy for MaxSafeCounter SoloTimeMS, got %v", err)
	}
	rt.Disconnect(badConn)

	creds := make([][32]byte, 100)
	for i := range 100 {
		conn, err := rt.ReserveConnection()
		if err != nil {
			t.Fatalf("reserve %d: %v", i, err)
		}
		var nonce [32]byte
		nonce[0] = byte(i + 1)
		nonce[1] = 2
		reply, err := rt.Open(conn, gameplay.CreateRequest{
			Seed: gameplay.BootstrapSeed{
				SoloTimeMS: 480_000,
				Profile: gameplay.GameplayProfile{
					Gender:   gameplay.GenderGirl,
					Age:      18,
					Kimono:   gameplay.KimonoBlack,
					Belt:     &belt,
					HomeStop: gameplay.StationVarketili,
					Floor:    1,
				},
			},
			StartNonce: nonce,
		})
		if err != nil || reply.Result.Status != gameplay.OpenStatusCreated || reply.Credential == nil {
			t.Fatalf("create detached %d failed: reply=%+v err=%v", i, reply, err)
		}
		creds[i] = *reply.Credential
		clock.Advance(10 * time.Millisecond)
		rt.Disconnect(conn)
	}

	conn101, err := rt.ReserveConnection()
	if err != nil {
		t.Fatalf("reserve 101st: %v", err)
	}
	var nonce101 [32]byte
	nonce101[0] = 201
	nonce101[1] = 2
	reply101, err := rt.Open(conn101, gameplay.CreateRequest{
		Seed: gameplay.BootstrapSeed{
			SoloTimeMS: 480_000,
			Profile: gameplay.GameplayProfile{
				Gender:   gameplay.GenderGirl,
				Age:      18,
				Kimono:   gameplay.KimonoBlack,
				Belt:     &belt,
				HomeStop: gameplay.StationVarketili,
				Floor:    1,
			},
		},
		StartNonce: nonce101,
	})
	if err != nil || reply101.Result.Status != gameplay.OpenStatusCreated {
		t.Fatalf("expected 101st create to evict oldest detached game, got reply=%+v err=%v", reply101, err)
	}

	resumeOldestConn, err := rt.ReserveConnection()
	if err != nil {
		t.Fatalf("reserve resumeOldest: %v", err)
	}
	oldestReply, err := rt.Open(resumeOldestConn, gameplay.ResumeRequest{Credential: creds[0], ConfirmedSequence: 1})
	if err != nil || oldestReply.Result.Status != gameplay.OpenStatusExpired {
		t.Fatalf("expected evicted oldest game to report expired, got reply=%+v err=%v", oldestReply, err)
	}
	rt.Disconnect(resumeOldestConn)

	resumeSecondConn, err := rt.ReserveConnection()
	if err != nil {
		t.Fatalf("reserve resumeSecond: %v", err)
	}
	secondReply, err := rt.Open(resumeSecondConn, gameplay.ResumeRequest{Credential: creds[1], ConfirmedSequence: 1})
	if err != nil || secondReply.Result.Status != gameplay.OpenStatusResumed {
		t.Fatalf("expected second detached game to remain resumable, got reply=%+v err=%v", secondReply, err)
	}
}

func TestCookedDishClearsCookingStateForSecondCook(t *testing.T) {
	rt, clock := newFullRuntime(t)
	conn, owner := openPlayer(t, rt, 480_000, gameplay.StationVarketili, 20, 41)

	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)

	walkTo(t, rt, clock, conn, &owner, 350)
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "stove"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("cook pie: %+v", res)
	}
	clock.Advance(10 * time.Second)
	deliver(t, rt, conn, &owner)
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "pie"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("take pie: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseSelectedIntent{Action: gameplay.SelectedActionEat}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("eat pie: %+v", res)
	}
	clock.Advance(2000 * time.Millisecond)
	deliver(t, rt, conn, &owner)
	if owner.Core.Cooking != nil {
		t.Fatalf("expected cooking cleared after eating pie, got %+v", owner.Core.Cooking)
	}

	walkTo(t, rt, clock, conn, &owner, 234)
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "fridge"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("open fridge: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "pasta"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("take pasta: %+v", res)
	}
	walkTo(t, rt, clock, conn, &owner, 350)
	if res := submit(t, rt, conn, &owner, gameplay.UseSelectedIntent{Action: gameplay.SelectedActionCook}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("cook pasta after eating pie: %+v", res)
	}
	if owner.Core.Cooking == nil || owner.Core.Cooking.Dish != gameplay.CookedDishCookedPasta {
		t.Fatalf("expected cookedPasta cooking state, got %+v", owner.Core.Cooking)
	}
	clock.Advance(10 * time.Second)
	deliver(t, rt, conn, &owner)
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "cookedPasta"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("take cookedPasta: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseSelectedIntent{Action: gameplay.SelectedActionEat}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("eat cookedPasta: %+v", res)
	}
	clock.Advance(2000 * time.Millisecond)
	deliver(t, rt, conn, &owner)
	if owner.Core.Cooking != nil {
		t.Fatalf("expected cooking cleared after eating cookedPasta, got %+v", owner.Core.Cooking)
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "stove"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("second cook after cookedPasta: %+v", res)
	}
}

func TestSavedPhoneAndToothbrushSeedPickupAndReturn(t *testing.T) {
	phoneSource := gameplay.SourceID("bedroom.bedsideTable.phone")
	brushSource := gameplay.SourceID("toilet.washCabinet.toothbrush")
	_, _, _, seeded := openCoreRuntime(t, 480_000, [4]*gameplay.InventoryEntry{
		{Item: gameplay.ItemKindPhone, SourceID: &phoneSource},
		{Item: gameplay.ItemKindToothbrush, SourceID: &brushSource},
	})
	if seeded.Inventory.Slots[0] == nil || seeded.Inventory.Slots[0].Item != gameplay.ItemKindPhone ||
		seeded.Inventory.Slots[1] == nil || seeded.Inventory.Slots[1].Item != gameplay.ItemKindToothbrush {
		t.Fatalf("expected seeded phone and toothbrush preserved, got %+v", seeded.Inventory.Slots)
	}

	rt, clock, conn, owner := openCoreRuntime(t, 480_000, [4]*gameplay.InventoryEntry{})
	walkTo(t, rt, clock, conn, &owner, 106)
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "bedsideTable"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("open bedsideTable: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "phone"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("take phone: %+v", res)
	}
	if owner.Inventory.Slots[0] == nil || owner.Inventory.Slots[0].Item != gameplay.ItemKindPhone {
		t.Fatalf("expected phone in slot 0, got %+v", owner.Inventory.Slots[0])
	}
	if res := submit(t, rt, conn, &owner, gameplay.ReturnSourceIntent{SourceID: phoneSource}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("return phone: %+v", res)
	}
	if owner.Inventory.Slots[0] != nil {
		t.Fatalf("expected slot 0 empty after phone return, got %+v", owner.Inventory.Slots[0])
	}

	enterDoor(t, rt, clock, conn, &owner, "toiletDoor", 500*time.Millisecond)
	walkTo(t, rt, clock, conn, &owner, 294)
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "washCabinet"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("open washCabinet: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "toothbrush"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("take toothbrush: %+v", res)
	}
	if owner.Inventory.Slots[0] == nil || owner.Inventory.Slots[0].Item != gameplay.ItemKindToothbrush {
		t.Fatalf("expected toothbrush in slot 0, got %+v", owner.Inventory.Slots[0])
	}
	if res := submit(t, rt, conn, &owner, gameplay.ReturnSourceIntent{SourceID: brushSource}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("return toothbrush: %+v", res)
	}
	if owner.Inventory.Slots[0] != nil {
		t.Fatalf("expected slot 0 empty after toothbrush return, got %+v", owner.Inventory.Slots[0])
	}
}

type wrappedErrorWorld struct {
	base gameplay.IWorld
	err  error
}

func (w wrappedErrorWorld) Initial(p gameplay.GameplayProfile, id gameplay.OwnerID) (gameplay.WorldSpawn, error) {
	return w.base.Initial(p, id)
}

func (w wrappedErrorWorld) Resolve(id gameplay.PlaceID) (gameplay.Place, error) {
	return w.base.Resolve(id)
}

func (w wrappedErrorWorld) Transition(owner gameplay.OwnerView, target gameplay.TargetID, cal gameplay.WorldTime) (gameplay.WorldTransition, error) {
	if owner.Place.Room == "kitchen" && target == "door" && w.err != nil {
		return gameplay.WorldTransition{}, w.err
	}
	return w.base.Transition(owner, target, cal)
}

func TestNonHomeTechnicalUniversityLeftDoorAndWrappedErrorsRefuseWithoutFault(t *testing.T) {
	rt, clock := newFullRuntime(t)
	conn, owner := openPlayer(t, rt, 480_000, gameplay.StationTsereteli, 20, 51)
	travelHomeToStreet(t, rt, clock, conn, &owner)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	if owner.Place.Room != "tsereteli" {
		t.Fatalf("expected tsereteli station, got %s", owner.Place.Room)
	}

	boarded := false
	for range 600 {
		j, _ := gameplay.PlatformTrain(owner.Place.Room, owner.GameTimeMS)
		if j != nil && j.DoorsOpen && j.Train == string(gameplay.TrainRouteSecondTrain) {
			for _, tgt := range owner.Place.Targets {
				if tgt.ID == "trainDoor" {
					walkTo(t, rt, clock, conn, &owner, tgt.CenterX)
				}
			}
			if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "trainDoor"}); res.Status == gameplay.IntentStatusApplied {
				clock.Advance(500 * time.Millisecond)
				deliver(t, rt, conn, &owner)
				boarded = true
				break
			}
		}
		clock.Advance(250 * time.Millisecond)
		deliver(t, rt, conn, &owner)
	}
	if !boarded || owner.Place.Journey == nil {
		t.Fatalf("expected to board secondTrain from tsereteli, room=%s", owner.Place.Room)
	}

	arrived := false
	for range 600 {
		if j := owner.Place.Journey; j != nil && j.DoorsOpen && j.CurrentStop == gameplay.StationTechnicalUniversity {
			for _, tgt := range owner.Place.Targets {
				if tgt.ID == "trainDoor" {
					walkTo(t, rt, clock, conn, &owner, tgt.CenterX)
				}
			}
			if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "trainDoor"}); res.Status == gameplay.IntentStatusApplied {
				clock.Advance(500 * time.Millisecond)
				deliver(t, rt, conn, &owner)
				arrived = true
				break
			}
		}
		clock.Advance(250 * time.Millisecond)
		deliver(t, rt, conn, &owner)
	}
	if !arrived || owner.Place.Room != "technicalUniversity" {
		t.Fatalf("expected arrival at technicalUniversity, got %s", owner.Place.Room)
	}

	for _, tgt := range owner.Place.Targets {
		if tgt.ID == "leftDoor" {
			walkTo(t, rt, clock, conn, &owner, tgt.CenterX)
		}
	}
	res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "leftDoor"})
	if res.Status != gameplay.IntentStatusRefused || res.Refusal == nil || *res.Refusal != gameplay.RefusalBlocked {
		t.Fatalf("expected RefusalBlocked on non-home technicalUniversity leftDoor, got %+v", res)
	}
	deliver(t, rt, conn, &owner)

	clock2 := newTestClock()
	rt2 := gameplay.NewWithClock(clock2)
	t.Cleanup(func() { _ = rt2.Close() })
	if err := meet.RegisterCore(rt2); err != nil {
		t.Fatalf("register core: %v", err)
	}
	if err := rt2.SetWorld(wrappedErrorWorld{base: world.New(), err: fmt.Errorf("world unavailable: %w", gameplay.ErrNotReady)}); err != nil {
		t.Fatalf("set world: %v", err)
	}
	if err := rt2.Seal(); err != nil {
		t.Fatalf("seal: %v", err)
	}
	conn2, owner2 := openPlayer(t, rt2, 480_000, gameplay.StationVarketili, 20, 52)
	enterDoor(t, rt2, clock2, conn2, &owner2, "toiletDoor", 500*time.Millisecond)
	walkTo(t, rt2, clock2, conn2, &owner2, 662)
	submit(t, rt2, conn2, &owner2, gameplay.UseTargetIntent{TargetID: "wardrobe"})
	submit(t, rt2, conn2, &owner2, gameplay.UseTargetIntent{TargetID: "kimono"})
	enterDoor(t, rt2, clock2, conn2, &owner2, "leftDoor", 500*time.Millisecond)
	enterDoor(t, rt2, clock2, conn2, &owner2, "door", 500*time.Millisecond)
	enterDoor(t, rt2, clock2, conn2, &owner2, "door", 500*time.Millisecond)
	for _, tgt := range owner2.Place.Targets {
		if tgt.ID == "door" {
			walkTo(t, rt2, clock2, conn2, &owner2, tgt.CenterX)
		}
	}
	res2 := submit(t, rt2, conn2, &owner2, gameplay.UseTargetIntent{TargetID: "door"})
	if res2.Status != gameplay.IntentStatusRefused || res2.Refusal == nil || *res2.Refusal != gameplay.RefusalNotReady {
		t.Fatalf("expected RefusalNotReady for wrapped ErrNotReady, got %+v", res2)
	}
}

func TestIsaniShoppingTakeRefusalsAndPersistAcrossExit(t *testing.T) {
	rt, clock := newFullRuntime(t)
	conn, owner := openPlayer(t, rt, 480_000, gameplay.StationSamgori, 20, 61)

	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "shopApple"}); res.Status != gameplay.IntentStatusRefused || res.Refusal == nil || *res.Refusal != gameplay.RefusalWrongPlace {
		t.Fatalf("expected RefusalWrongPlace outside isaniShopping, got %+v", res)
	}

	travelHomeToStreet(t, rt, clock, conn, &owner)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	if owner.Place.Room != "samgori" {
		t.Fatalf("expected samgori station, got %s", owner.Place.Room)
	}

	boarded := false
	for range 600 {
		j, _ := gameplay.PlatformTrain(owner.Place.Room, owner.GameTimeMS)
		if j != nil && j.DoorsOpen && j.Train == string(gameplay.TrainRouteFirstTrain) {
			for _, tgt := range owner.Place.Targets {
				if tgt.ID == "trainDoor" {
					walkTo(t, rt, clock, conn, &owner, tgt.CenterX)
				}
			}
			if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "trainDoor"}); res.Status == gameplay.IntentStatusApplied {
				clock.Advance(500 * time.Millisecond)
				deliver(t, rt, conn, &owner)
				boarded = true
				break
			}
		}
		clock.Advance(250 * time.Millisecond)
		deliver(t, rt, conn, &owner)
	}
	if !boarded || owner.Place.Journey == nil {
		t.Fatalf("expected to board firstTrain from samgori, room=%s", owner.Place.Room)
	}

	arrived := false
	for range 600 {
		if j := owner.Place.Journey; j != nil && j.DoorsOpen && j.CurrentStop == gameplay.StationIsani {
			for _, tgt := range owner.Place.Targets {
				if tgt.ID == "trainDoor" {
					walkTo(t, rt, clock, conn, &owner, tgt.CenterX)
				}
			}
			if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "trainDoor"}); res.Status == gameplay.IntentStatusApplied {
				clock.Advance(500 * time.Millisecond)
				deliver(t, rt, conn, &owner)
				arrived = true
				break
			}
		}
		clock.Advance(250 * time.Millisecond)
		deliver(t, rt, conn, &owner)
	}
	if !arrived || owner.Place.Room != "isani" {
		t.Fatalf("expected arrival at isani, got %s", owner.Place.Room)
	}

	enterDoor(t, rt, clock, conn, &owner, "leftDoor", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "shopping", 500*time.Millisecond)
	if owner.Place.Room != "isaniShopping" {
		t.Fatalf("expected isaniShopping, got %s", owner.Place.Room)
	}

	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "shopApple"}); res.Status != gameplay.IntentStatusRefused || res.Refusal == nil || *res.Refusal != gameplay.RefusalOutOfReach {
		t.Fatalf("expected RefusalOutOfReach away from counter, got %+v", res)
	}

	walkTo(t, rt, clock, conn, &owner, 350)
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "shopApple"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("take shopApple: %+v", res)
	}
	if owner.Inventory.Slots[0] == nil || owner.Inventory.Slots[0].Item != gameplay.ItemKindApple || owner.Inventory.Slots[0].SourceID != nil {
		t.Fatalf("expected portion apple in slot 0, got %+v", owner.Inventory.Slots[0])
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "shopMilk"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("take shopMilk: %+v", res)
	}
	if owner.Inventory.Slots[1] == nil || owner.Inventory.Slots[1].Item != gameplay.ItemKindMilk || owner.Inventory.Slots[1].SourceID != nil {
		t.Fatalf("expected portion milk in slot 1, got %+v", owner.Inventory.Slots[1])
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "shopApple"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("take second apple: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "shopMilk"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("take second milk: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "shopApple"}); res.Status != gameplay.IntentStatusRefused || res.Refusal == nil || *res.Refusal != gameplay.RefusalFull {
		t.Fatalf("expected RefusalFull when bag is full, got %+v", res)
	}

	if res := submit(t, rt, conn, &owner, gameplay.UseSelectedIntent{Action: gameplay.SelectedActionEat}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("start eating milk: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "shopApple"}); res.Status != gameplay.IntentStatusRefused || res.Refusal == nil || *res.Refusal != gameplay.RefusalBusy {
		t.Fatalf("expected RefusalBusy while using item, got %+v", res)
	}
	clock.Advance(2000 * time.Millisecond)
	deliver(t, rt, conn, &owner)

	enterDoor(t, rt, clock, conn, &owner, "leftDoor", 500*time.Millisecond)
	if owner.Place.Room != "isaniSight" {
		t.Fatalf("expected isaniSight after leaving isaniShopping, got %s", owner.Place.Room)
	}
	if owner.Inventory.Slots[0] == nil || owner.Inventory.Slots[0].Item != gameplay.ItemKindApple ||
		owner.Inventory.Slots[1] == nil || owner.Inventory.Slots[1].Item != gameplay.ItemKindMilk ||
		owner.Inventory.Slots[2] == nil || owner.Inventory.Slots[2].Item != gameplay.ItemKindApple {
		t.Fatalf("expected acquired items preserved across room exit, got %+v", owner.Inventory.Slots)
	}
}

func TestRunningMoveIntegratesAtOnePointSevenFiveWalkSpeedAndClearsOnStop(t *testing.T) {
	rt, clock := newFullRuntime(t)
	conn, owner := openPlayer(t, rt, 480_000, gameplay.StationVarketili, 20, 62)

	if _, err := rt.Submit(conn, gameplay.IntentEnvelope{
		Generation: owner.Generation,
		Request:    owner.AppliedRequest + 1,
		Entry:      owner.Entry,
		Body:       gameplay.MoveIntent{Direction: gameplay.DirectionStill, Running: true},
	}); !errors.Is(err, gameplay.ErrPolicy) {
		t.Fatalf("expected ErrPolicy for still running move, got %v", err)
	}

	startX := owner.Actor.WorldX
	if res := submit(t, rt, conn, &owner, gameplay.MoveIntent{Direction: gameplay.DirectionLeft}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("walk left: %+v", res)
	}
	if owner.Actor.Running {
		t.Fatalf("expected walking actor not running")
	}
	clock.Advance(150 * time.Millisecond)
	deliver(t, rt, conn, &owner)
	walkDelta := startX - owner.Actor.WorldX
	if walkDelta <= 0 {
		t.Fatalf("expected positive walk distance, got %f", walkDelta)
	}

	runStartX := owner.Actor.WorldX
	if res := submit(t, rt, conn, &owner, gameplay.MoveIntent{Direction: gameplay.DirectionRight, Running: true}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("run right: %+v", res)
	}
	if !owner.Actor.Running {
		t.Fatalf("expected actor running after running move intent")
	}
	clock.Advance(150 * time.Millisecond)
	deliver(t, rt, conn, &owner)
	runDelta := owner.Actor.WorldX - runStartX
	ratio := runDelta / walkDelta
	if ratio < 1.749 || ratio > 1.751 {
		t.Fatalf("expected run/walk ratio 1.75, got %.6f (walk=%.3f run=%.3f)", ratio, walkDelta, runDelta)
	}

	clock.Advance(200 * time.Millisecond)
	deliver(t, rt, conn, &owner)
	if owner.Actor.Direction != gameplay.DirectionStill || owner.Actor.Running {
		t.Fatalf("expected direction still and running cleared after lease expiry, got dir=%d running=%v", owner.Actor.Direction, owner.Actor.Running)
	}
}

func TestSelectSlotTogglesOffSelectedOccupiedSlotAndRefusesWhileBusy(t *testing.T) {
	rt, clock := newFullRuntime(t)
	conn, err := rt.ReserveConnection()
	if err != nil {
		t.Fatalf("reserve: %v", err)
	}
	belt := gameplay.BeltWhite
	waterSource := gameplay.SourceID("kitchen.fridge.waterBottle")
	selected := uint8(0)
	var nonce [32]byte
	nonce[0] = 77
	reply, err := rt.Open(conn, gameplay.CreateRequest{
		Seed: gameplay.BootstrapSeed{
			SoloTimeMS: 480_000,
			Profile: gameplay.GameplayProfile{
				Gender:   gameplay.GenderGirl,
				Age:      20,
				Kimono:   gameplay.KimonoBlack,
				Belt:     &belt,
				HomeStop: gameplay.StationVarketili,
				Floor:    1,
			},
			Inventory: gameplay.InventoryState{
				Slots: [4]*gameplay.InventoryEntry{
					{Item: "waterBottle", SourceID: &waterSource, Details: hydration.BottleDetails{RemainingSips: 9}},
					{Item: gameplay.ItemKindApple},
					{Item: gameplay.ItemKindMilk},
					{Item: gameplay.ItemKindCookies},
				},
				Selected: &selected,
			},
		},
		StartNonce: nonce,
	})
	if err != nil || reply.Result.Status != gameplay.OpenStatusCreated || reply.Owner == nil {
		t.Fatalf("open failed: reply=%+v err=%v", reply, err)
	}
	owner := *reply.Owner

	if res := submit(t, rt, conn, &owner, gameplay.SelectSlotIntent{Slot: 0}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("re-select slot 0 to clear hand: %+v", res)
	}
	if owner.Inventory.Selected != nil {
		t.Fatalf("expected Selected cleared to nil, got %v", *owner.Inventory.Selected)
	}
	details, ok := owner.Inventory.Slots[0].Details.(hydration.BottleDetails)
	if !ok || details.RemainingSips != 9 || owner.Inventory.Slots[1] == nil || owner.Inventory.Slots[2] == nil || owner.Inventory.Slots[3] == nil {
		t.Fatalf("expected all 4 slots and water sips=9 preserved, got %+v", owner.Inventory.Slots)
	}

	if res := submit(t, rt, conn, &owner, gameplay.SelectSlotIntent{Slot: 1}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("select apple slot 1: %+v", res)
	}
	if owner.Inventory.Selected == nil || *owner.Inventory.Selected != 1 {
		t.Fatalf("expected slot 1 selected, got %v", owner.Inventory.Selected)
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseSelectedIntent{Action: gameplay.SelectedActionEat}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("start eating apple: %+v", res)
	}
	res := submit(t, rt, conn, &owner, gameplay.SelectSlotIntent{Slot: 1})
	if res.Status != gameplay.IntentStatusRefused || res.Refusal == nil || *res.Refusal != gameplay.RefusalBusy {
		t.Fatalf("expected RefusalBusy while eating, got %+v", res)
	}
	if owner.Inventory.Selected == nil || *owner.Inventory.Selected != 1 || owner.Inventory.Using == nil {
		t.Fatalf("expected selection and unfinished use preserved after busy refusal, got %+v", owner.Inventory)
	}
	clock.Advance(2000 * time.Millisecond)
	deliver(t, rt, conn, &owner)
}

type steppingClock struct {
	mu   sync.Mutex
	now  time.Time
	step time.Duration
	ch   chan time.Time
}

func (c *steppingClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.now = c.now.Add(c.step)
	return c.now
}

func (c *steppingClock) Ticks() <-chan time.Time { return c.ch }

func (c *steppingClock) Advance(d time.Duration) {
	c.mu.Lock()
	c.now = c.now.Add(d)
	c.mu.Unlock()
}

// fails when Delivery self-wakes Changes or sub-millisecond deltas truncate timers to zero
func TestDeliveryDoesNotSelfWakeAndPreservesSubMillisecondTimers(t *testing.T) {
	clock := &steppingClock{
		now:  time.Unix(1_800_000_000, 0),
		step: 500 * time.Microsecond,
		ch:   make(chan time.Time),
	}
	rt := gameplay.NewWithClock(clock)
	t.Cleanup(func() { _ = rt.Close() })
	if err := meet.RegisterCore(rt); err != nil {
		t.Fatalf("register core: %v", err)
	}
	if err := rt.SetWorld(world.New()); err != nil {
		t.Fatalf("set world: %v", err)
	}
	if err := rt.Seal(); err != nil {
		t.Fatalf("seal: %v", err)
	}

	conn1, owner1 := openPlayer(t, rt, 480_000, gameplay.StationVarketili, 20, 81)
	conn2, _ := openPlayer(t, rt, 480_000, gameplay.StationVarketili, 20, 82)

	drainChanges := func() {
		for {
			select {
			case <-rt.Changes():
			default:
				return
			}
		}
	}
	t.Run("delivery does not self-wake changes", func(t *testing.T) {
		drainChanges()
		if _, err := rt.Delivery(conn1); err != nil {
			t.Fatalf("delivery conn1: %v", err)
		}
		if _, err := rt.Delivery(conn2); err != nil {
			t.Fatalf("delivery conn2: %v", err)
		}
		select {
		case id := <-rt.Changes():
			t.Fatalf("expected Changes not to re-fire after Delivery, got connection %d", id)
		default:
		}
	})

	t.Run("sub-millisecond advances preserve millisecond timers", func(t *testing.T) {
		var doorX float64
		for _, tgt := range owner1.Place.Targets {
			if tgt.ID == "door" {
				doorX = tgt.CenterX
			}
		}
		for range 30 {
			if owner1.Actor.WorldX >= doorX-20 {
				break
			}
			if res := submit(t, rt, conn1, &owner1, gameplay.MoveIntent{Direction: gameplay.DirectionRight}); res.Status != gameplay.IntentStatusApplied {
				t.Fatalf("walk toward door: %+v", res)
			}
			clock.Advance(150 * time.Millisecond)
			deliver(t, rt, conn1, &owner1)
		}
		if res := submit(t, rt, conn1, &owner1, gameplay.UseTargetIntent{TargetID: "door"}); res.Status != gameplay.IntentStatusApplied {
			t.Fatalf("start door transition: %+v", res)
		}
		if owner1.Core.Transition == nil || owner1.Core.Transition.ElapsedMS != 0 {
			t.Fatalf("expected fresh door transition at 0ms, got %+v", owner1.Core.Transition)
		}
		drainChanges()

		for i := range 100 {
			delivery, err := rt.Delivery(conn1)
			if err != nil {
				t.Fatalf("sub-ms delivery %d: %v", i, err)
			}
			if delivery.Owner != nil {
				owner1 = *delivery.Owner
			}
		}
		if owner1.Core.Transition == nil || owner1.Core.Transition.ElapsedMS != 50 {
			t.Fatalf("expected door transition ElapsedMS == 50 after 100x500us advances, got %+v", owner1.Core.Transition)
		}
		select {
		case id := <-rt.Changes():
			t.Fatalf("expected Changes to stay quiet across sub-ms deliveries, got connection %d", id)
		default:
		}
	})
}
