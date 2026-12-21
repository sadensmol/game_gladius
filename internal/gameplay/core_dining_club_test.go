package gameplay_test

import (
	"sync"
	"testing"
	"time"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/world"
)

type testClock struct {
	mu  sync.Mutex
	now time.Time
	ch  chan time.Time
}

func newTestClock() *testClock {
	return &testClock{now: time.Unix(1_800_000_000, 0), ch: make(chan time.Time)}
}

func (c *testClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *testClock) Ticks() <-chan time.Time { return c.ch }

func (c *testClock) Advance(d time.Duration) {
	c.mu.Lock()
	c.now = c.now.Add(d)
	c.mu.Unlock()
}

func openCoreRuntime(t *testing.T, soloTimeMS float64, slots [4]*gameplay.InventoryEntry) (*gameplay.Runtime, *testClock, gameplay.ConnectionID, gameplay.OwnerSnapshot) {
	t.Helper()
	clock := newTestClock()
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
	conn, err := rt.ReserveConnection()
	if err != nil {
		t.Fatalf("reserve: %v", err)
	}
	belt := gameplay.BeltWhite
	var nonce [32]byte
	nonce[0] = 7
	reply, err := rt.Open(conn, gameplay.CreateRequest{
		Seed: gameplay.BootstrapSeed{
			SoloTimeMS: soloTimeMS,
			Profile: gameplay.GameplayProfile{
				Gender:   gameplay.GenderGirl,
				Age:      20,
				Kimono:   gameplay.KimonoBlack,
				Belt:     &belt,
				HomeStop: gameplay.StationTechnicalUniversity,
				Floor:    1,
			},
			Inventory: gameplay.InventoryState{Slots: slots},
		},
		StartNonce: nonce,
	})
	if err != nil || reply.Result.Status != gameplay.OpenStatusCreated || reply.Owner == nil {
		t.Fatalf("open failed: reply=%+v err=%v", reply, err)
	}
	return rt, clock, conn, *reply.Owner
}

func submit(t *testing.T, rt *gameplay.Runtime, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot, body gameplay.Intent) gameplay.IntentResult {
	t.Helper()
	commit, err := rt.Submit(conn, gameplay.IntentEnvelope{
		Generation: owner.Generation,
		Request:    owner.AppliedRequest + 1,
		Entry:      owner.Entry,
		Body:       body,
	})
	if err != nil {
		t.Fatalf("submit %T: %v", body, err)
	}
	*owner = commit.Owner
	return commit.Result
}

func deliver(t *testing.T, rt *gameplay.Runtime, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot) {
	t.Helper()
	del, err := rt.Delivery(conn)
	if err != nil || del.Owner == nil {
		t.Fatalf("delivery failed: del=%+v err=%v", del, err)
	}
	*owner = *del.Owner
}

func walkTo(t *testing.T, rt *gameplay.Runtime, clock *testClock, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot, targetX float64) {
	t.Helper()
	for range 120 {
		diff := targetX - owner.Actor.WorldX
		if diff > -60 && diff < 60 {
			submit(t, rt, conn, owner, gameplay.MoveIntent{Direction: gameplay.DirectionStill})
			return
		}
		dir := gameplay.DirectionRight
		if diff < 0 {
			dir = gameplay.DirectionLeft
		}
		submit(t, rt, conn, owner, gameplay.MoveIntent{Direction: dir})
		clock.Advance(150 * time.Millisecond)
		submit(t, rt, conn, owner, gameplay.MoveIntent{Direction: gameplay.DirectionStill})
	}
	t.Fatalf("did not reach %.1f from %.1f", targetX, owner.Actor.WorldX)
}

func enterDoor(t *testing.T, rt *gameplay.Runtime, clock *testClock, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot, id gameplay.TargetID, wait time.Duration) {
	t.Helper()
	for _, tgt := range owner.Place.Targets {
		if tgt.ID == id {
			walkTo(t, rt, clock, conn, owner, tgt.CenterX)
			if res := submit(t, rt, conn, owner, gameplay.UseTargetIntent{TargetID: id}); res.Status != gameplay.IntentStatusApplied {
				t.Fatalf("door %s refused: %+v", id, res)
			}
			clock.Advance(wait)
			deliver(t, rt, conn, owner)
			return
		}
	}
	t.Fatalf("door %s not found in %s", id, owner.Place.Room)
}

func travelToClubStreet(t *testing.T, rt *gameplay.Runtime, clock *testClock, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot) {
	t.Helper()
	enterDoor(t, rt, clock, conn, owner, "toiletDoor", 500*time.Millisecond)
	walkTo(t, rt, clock, conn, owner, 662)
	if res := submit(t, rt, conn, owner, gameplay.UseTargetIntent{TargetID: "wardrobe"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("wardrobe: %+v", res)
	}
	if res := submit(t, rt, conn, owner, gameplay.UseTargetIntent{TargetID: "kimono"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("kimono: %+v", res)
	}
	enterDoor(t, rt, clock, conn, owner, "leftDoor", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, owner, "door", 500*time.Millisecond)
	walkTo(t, rt, clock, conn, owner, 662)
	if res := submit(t, rt, conn, owner, gameplay.UseTargetIntent{TargetID: "door"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("summon lift: %+v", res)
	}
	clock.Advance(1000 * time.Millisecond)
	deliver(t, rt, conn, owner)
	if res := submit(t, rt, conn, owner, gameplay.UseTargetIntent{TargetID: "door"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("ride lift: %+v", res)
	}
	clock.Advance(2000 * time.Millisecond)
	deliver(t, rt, conn, owner)
	enterDoor(t, rt, clock, conn, owner, "leftDoor", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, owner, "door", 500*time.Millisecond)
	if owner.Place.Room != "clubStreet" {
		t.Fatalf("expected clubStreet, got %s", owner.Place.Room)
	}
}

func TestActorClothingFightingEligibility(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name     string
		actor    gameplay.ActorState
		canFight bool
	}{
		{name: "home", actor: gameplay.ActorState{Outfit: gameplay.OutfitHome}},
		{name: "kimono", actor: gameplay.ActorState{Outfit: gameplay.OutfitKimono, KimonoOn: true}, canFight: true},
		{name: "school-uniform", actor: gameplay.ActorState{Outfit: gameplay.OutfitSchoolUniform}},
		{name: "legacy-home"},
		{name: "legacy-kimono", actor: gameplay.ActorState{KimonoOn: true}, canFight: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			if got := tc.actor.EffectiveOutfit().CanFight(); got != tc.canFight {
				t.Errorf("actor %+v: fighting allowed = %t, want %t", tc.actor, got, tc.canFight)
			}
		})
	}
}

func TestRestaurantIntentLifecycleAndFullBagRefusal(t *testing.T) {
	rt, clock, conn, owner := openCoreRuntime(t, 480_000, [4]*gameplay.InventoryEntry{
		{Item: gameplay.ItemKindApple},
		{Item: gameplay.ItemKindMilk},
		{Item: gameplay.ItemKindCookies},
	})
	travelToClubStreet(t, rt, clock, conn, &owner)
	enterDoor(t, rt, clock, conn, &owner, "restaurant", 500*time.Millisecond)
	if owner.Place.Room != "mcdonalds" {
		t.Fatalf("expected mcdonalds, got %s", owner.Place.Room)
	}

	walkTo(t, rt, clock, conn, &owner, 400)
	if res := submit(t, rt, conn, &owner, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionOpen}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("open menu: %+v", res)
	}
	if owner.Core.Restaurant.Step != gameplay.RestaurantStepChoosing {
		t.Fatalf("expected choosing step, got %d", owner.Core.Restaurant.Step)
	}
	if res := submit(t, rt, conn, &owner, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionOrder}); res.Status != gameplay.IntentStatusRefused || *res.Refusal != gameplay.RefusalBlocked {
		t.Fatalf("expected empty order blocked, got %+v", res)
	}
	burger := gameplay.DishBurger
	fries := gameplay.DishFries
	cola := gameplay.DishCola
	if res := submit(t, rt, conn, &owner, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionToggle, Dish: &burger}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("toggle burger on: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionToggle, Dish: &burger}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("toggle burger off: %+v", res)
	}
	if len(owner.Core.Restaurant.Dishes) != 0 {
		t.Fatalf("expected burger untoggled, got %+v", owner.Core.Restaurant.Dishes)
	}
	if res := submit(t, rt, conn, &owner, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionClose}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("close menu: %+v", res)
	}
	if owner.Core.Restaurant.Step != gameplay.RestaurantStepNone {
		t.Fatalf("expected none step after close, got %d", owner.Core.Restaurant.Step)
	}

	if res := submit(t, rt, conn, &owner, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionOpen}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("reopen menu: %+v", res)
	}
	for _, dish := range []gameplay.Dish{burger, fries, cola} {
		d := dish
		if res := submit(t, rt, conn, &owner, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionToggle, Dish: &d}); res.Status != gameplay.IntentStatusApplied {
			t.Fatalf("toggle dish %d: %+v", dish, res)
		}
	}
	if res := submit(t, rt, conn, &owner, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionOrder}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("order: %+v", res)
	}
	if owner.Core.Restaurant.Step != gameplay.RestaurantStepCooking {
		t.Fatalf("expected cooking step, got %d", owner.Core.Restaurant.Step)
	}
	clock.Advance(10 * time.Second)
	deliver(t, rt, conn, &owner)
	if owner.Core.Restaurant.Step != gameplay.RestaurantStepServed || len(owner.Core.Restaurant.Dishes) != 3 {
		t.Fatalf("expected served with 3 dishes, got %+v", owner.Core.Restaurant)
	}

	walkTo(t, rt, clock, conn, &owner, 687.5)
	if res := submit(t, rt, conn, &owner, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionEatNext}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("eatNext: %+v", res)
	}
	if owner.Core.Restaurant.Eating == nil || owner.Core.Restaurant.Eating.Dish != burger {
		t.Fatalf("expected eating burger, got %+v", owner.Core.Restaurant.Eating)
	}
	clock.Advance(1500 * time.Millisecond)
	deliver(t, rt, conn, &owner)
	if owner.Core.Restaurant.Eating != nil || len(owner.Core.Restaurant.Dishes) != 2 {
		t.Fatalf("expected burger eaten and 2 dishes left, got %+v", owner.Core.Restaurant)
	}

	if res := submit(t, rt, conn, &owner, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionTakeaway}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("first takeaway: %+v", res)
	}
	if owner.Inventory.Slots[3] == nil || owner.Inventory.Slots[3].Item != gameplay.ItemKindFries {
		t.Fatalf("expected fries in slot 3, got %+v", owner.Inventory.Slots[3])
	}
	if res := submit(t, rt, conn, &owner, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionTakeaway}); res.Status != gameplay.IntentStatusRefused || *res.Refusal != gameplay.RefusalFull {
		t.Fatalf("expected full-bag takeaway refusal, got %+v", res)
	}
	if len(owner.Core.Restaurant.Dishes) != 1 || owner.Core.Restaurant.Dishes[0] != cola {
		t.Fatalf("expected cola kept on tray after full refusal, got %+v", owner.Core.Restaurant.Dishes)
	}
	if res := submit(t, rt, conn, &owner, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionEatNext}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("eat last dish: %+v", res)
	}
	clock.Advance(1500 * time.Millisecond)
	deliver(t, rt, conn, &owner)
	if owner.Core.Restaurant.Step != gameplay.RestaurantStepNone || len(owner.Core.Restaurant.Dishes) != 0 || owner.Core.Restaurant.Eating != nil {
		t.Fatalf("expected restaurant reset after eating last dish, got %+v", owner.Core.Restaurant)
	}
	walkTo(t, rt, clock, conn, &owner, 400)
	if res := submit(t, rt, conn, &owner, gameplay.RestaurantIntent{Action: gameplay.RestaurantActionOpen}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("reopen menu after last dish: %+v", res)
	}
	if owner.Core.Restaurant.Step != gameplay.RestaurantStepChoosing {
		t.Fatalf("expected choosing step after reopen, got %d", owner.Core.Restaurant.Step)
	}
}

func TestClubLatePenaltyPushUpsAndPracticeLifecycle(t *testing.T) {
	// tuesday 10:05 (after 10:00 training start)
	rt, clock, conn, owner := openCoreRuntime(t, 2_045_000, [4]*gameplay.InventoryEntry{})
	travelToClubStreet(t, rt, clock, conn, &owner)
	enterDoor(t, rt, clock, conn, &owner, "leftDoor", 1400*time.Millisecond)
	if owner.Place.Room != "club" || owner.Core.Club.Phase != gameplay.ClubPhasePenalty {
		t.Fatalf("expected late club penalty phase, got room=%s phase=%d", owner.Place.Room, owner.Core.Club.Phase)
	}

	for i := range 100 {
		if res := submit(t, rt, conn, &owner, gameplay.ClubIntent{Action: gameplay.ClubActionPushUp}); res.Status != gameplay.IntentStatusApplied {
			t.Fatalf("pushUp %d: %+v", i+1, res)
		}
	}
	if owner.Core.Club.PushUps != 100 {
		t.Fatalf("expected 100 push-ups, got %d", owner.Core.Club.PushUps)
	}
	clock.Advance(600 * time.Millisecond)
	deliver(t, rt, conn, &owner)
	if owner.Core.Club.Phase == gameplay.ClubPhasePenalty {
		t.Fatalf("expected penalty to end after 100 push-ups and repeat completion")
	}

	clock.Advance(60 * time.Second)
	deliver(t, rt, conn, &owner)
	if owner.Core.Club.Phase != gameplay.ClubPhaseReady {
		t.Fatalf("expected ClubPhaseReady, got %d", owner.Core.Club.Phase)
	}

	if res := submit(t, rt, conn, &owner, gameplay.ClubIntent{Action: gameplay.ClubActionBegin}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("club begin: %+v", res)
	}
	clock.Advance(5400 * time.Millisecond)
	deliver(t, rt, conn, &owner)
	if owner.Core.Club.Practice.Phase != gameplay.PracticePhaseChoosing {
		t.Fatalf("expected PracticePhaseChoosing, got %d", owner.Core.Club.Practice.Phase)
	}

	wrong := gameplay.BjjMoveBridge
	if res := submit(t, rt, conn, &owner, gameplay.ClubIntent{Action: gameplay.ClubActionChoose, Move: &wrong}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("wrong choose: %+v", res)
	}
	if owner.Core.Club.Practice.Feedback != gameplay.PracticeFeedbackRetry || owner.Core.Club.Practice.CorrectCount != 0 {
		t.Fatalf("expected retry feedback with count 0, got %+v", owner.Core.Club.Practice)
	}

	for _, mv := range []gameplay.BjjMove{gameplay.BjjMoveFrame, gameplay.BjjMoveHipEscape, gameplay.BjjMoveTechnicalStandUp} {
		move := mv
		if res := submit(t, rt, conn, &owner, gameplay.ClubIntent{Action: gameplay.ClubActionChoose, Move: &move}); res.Status != gameplay.IntentStatusApplied {
			t.Fatalf("choose move %d: %+v", mv, res)
		}
		clock.Advance(1500 * time.Millisecond)
		deliver(t, rt, conn, &owner)
	}
	if owner.Core.Club.Practice.Phase != gameplay.PracticePhaseComplete || owner.Core.Club.Practice.CorrectCount != 3 {
		t.Fatalf("expected PracticePhaseComplete with 3 moves, got %+v", owner.Core.Club.Practice)
	}

	if res := submit(t, rt, conn, &owner, gameplay.ClubIntent{Action: gameplay.ClubActionClose}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("club close: %+v", res)
	}
	if owner.Core.Club.Phase != gameplay.ClubPhaseReady || owner.Core.Club.Practice.Phase != gameplay.PracticePhaseIdle {
		t.Fatalf("expected ClubPhaseReady and PracticePhaseIdle after close, got %+v", owner.Core.Club)
	}
}
