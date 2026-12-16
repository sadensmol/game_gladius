package hydration_test

import (
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/hydration"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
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

func baseProfile() gameplay.GameplayProfile {
	belt := gameplay.BeltWhite
	return gameplay.GameplayProfile{
		Gender:   gameplay.GenderGirl,
		Age:      20,
		Kimono:   gameplay.KimonoBlack,
		Belt:     &belt,
		HomeStop: gameplay.StationVarketili,
		Floor:    1,
	}
}

func openHydrationRuntime(t *testing.T, seed gameplay.BootstrapSeed) (*gameplay.Runtime, *testClock, gameplay.ConnectionID, gameplay.OwnerSnapshot) {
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
	if err := hydration.Register(rt); err != nil {
		t.Fatalf("register hydration: %v", err)
	}
	if err := rt.Seal(); err != nil {
		t.Fatalf("seal: %v", err)
	}
	conn, err := rt.ReserveConnection()
	if err != nil {
		t.Fatalf("reserve: %v", err)
	}
	var nonce [32]byte
	nonce[0] = 1
	reply, err := rt.Open(conn, gameplay.CreateRequest{Seed: seed, StartNonce: nonce})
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
		t.Fatalf("submit %T failed: %v", body, err)
	}
	*owner = commit.Owner
	return commit.Result
}

func walkTo(t *testing.T, rt *gameplay.Runtime, clock *testClock, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot, targetX float64) {
	t.Helper()
	for i := 0; i < 100; i++ {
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
	t.Fatalf("did not reach x=%.1f from %.1f", targetX, owner.Actor.WorldX)
}

func enterDoor(t *testing.T, rt *gameplay.Runtime, clock *testClock, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot, id gameplay.TargetID, wait time.Duration) {
	t.Helper()
	var centerX float64
	found := false
	for _, tgt := range owner.Place.Targets {
		if tgt.ID == id {
			centerX, found = tgt.CenterX, true
			break
		}
	}
	if !found {
		t.Fatalf("target %s not found in %s", id, owner.Place.Room)
	}
	walkTo(t, rt, clock, conn, owner, centerX)
	res := submit(t, rt, conn, owner, gameplay.UseTargetIntent{TargetID: id})
	if res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("use door %s refused: %+v", id, res)
	}
	clock.Advance(wait)
	del, err := rt.Delivery(conn)
	if err != nil || del.Owner == nil {
		t.Fatalf("delivery after door %s: %v", id, err)
	}
	*owner = *del.Owner
}

func TestWaterSourceAndCodecs(t *testing.T) {
	if _, err := hydration.WaterSource("unknown.source"); !errors.Is(err, gameplay.ErrPolicy) {
		t.Fatalf("expected ErrPolicy for unknown source, got %v", err)
	}
	if err := hydration.Register(nil); !errors.Is(err, gameplay.ErrPolicy) {
		t.Fatalf("expected ErrPolicy for nil runtime, got %v", err)
	}
	kitchenSrc, err := hydration.WaterSource(hydration.KitchenWaterSource)
	if err != nil || !kitchenSrc.Returnable {
		t.Fatalf("kitchen water source invalid: %+v %v", kitchenSrc, err)
	}
	shopSrc, err := hydration.WaterSource(hydration.ShopWaterSource)
	if err != nil || shopSrc.Returnable {
		t.Fatalf("shop water source invalid: %+v %v", shopSrc, err)
	}
	entry, err := shopSrc.Create(gameplay.OwnerView{})
	if err != nil {
		t.Fatalf("shop create: %v", err)
	}
	if err := shopSrc.Validate(entry); err != nil {
		t.Fatalf("shop validate: %v", err)
	}
	if err := shopSrc.Validate(gameplay.InventoryEntry{Item: gameplay.ItemKindApple}); !errors.Is(err, gameplay.ErrInvalidSeed) {
		t.Fatalf("expected ErrInvalidSeed for bad entry, got %v", err)
	}

	intentCodecs := hydration.IntentCodecs()
	if len(intentCodecs) != 4 {
		t.Fatalf("expected 4 intent codecs, got %d", len(intentCodecs))
	}
	ownerCodecs := hydration.OwnerCodecs()
	if len(ownerCodecs) != 1 {
		t.Fatalf("expected 1 owner codec, got %d", len(ownerCodecs))
	}
	codec := ownerCodecs[0]

	elapsed := 1200.0
	returned := uint8(5)
	st := hydration.State{Phase: hydration.PhaseTraining, ElapsedGameMS: &elapsed, Sips: 2, KitchenReturnedSips: &returned, ViewSuspended: true, IllnessSequence: 1}
	wireState, err := codec.Encode(st)
	if err != nil {
		t.Fatalf("encode state: %v", err)
	}
	decodedState, err := codec.Decode(wireState)
	if err != nil {
		t.Fatalf("decode state: %v", err)
	}
	if decodedState.Domain() != gameplay.DomainIDHydration {
		t.Fatalf("wrong decoded domain: %s", decodedState.Domain())
	}
	if _, err := codec.Decode(nil); !errors.Is(err, gameplay.ErrPolicy) {
		t.Fatalf("expected ErrPolicy on nil state, got %v", err)
	}
	badRet := uint32(12)
	if _, err := codec.Decode(&meetv2.DomainState{Value: &meetv2.DomainState_Hydration{Hydration: &meetv2.HydrationState{Phase: meetv2.HydrationPhase_HYDRATION_PHASE_TRAINING, KitchenReturnedSips: &badRet}}}); !errors.Is(err, gameplay.ErrInvalidSeed) {
		t.Fatalf("expected ErrInvalidSeed on returned>=12, got %v", err)
	}

	wireSlot, err := codec.EncodeEntry(entry)
	if err != nil {
		t.Fatalf("encode entry: %v", err)
	}
	srcStr := hydration.ShopWaterSource.String()
	wireSlot.Item = hydration.WaterBottleItem.String()
	wireSlot.SourceId = &srcStr
	decEntry, err := codec.DecodeEntry(wireSlot)
	if err != nil {
		t.Fatalf("decode entry: %v", err)
	}
	if decEntry.Details.(hydration.BottleDetails).RemainingSips != hydration.MaxWaterSips {
		t.Fatalf("unexpected sips: %+v", decEntry.Details)
	}
	overSlot := &meetv2.InventorySlot{
		Item:     hydration.WaterBottleItem.String(),
		SourceId: &srcStr,
		Details:  &meetv2.InventorySlot_WaterBottle{WaterBottle: &meetv2.WholeBottle{RemainingSips: 13}},
	}
	if _, err := codec.DecodeEntry(overSlot); !errors.Is(err, gameplay.ErrInvalidSeed) {
		t.Fatalf("expected ErrInvalidSeed on 13 sips, got %v", err)
	}
}

func TestKitchenPickupDrinkRefillReturnAndRestore(t *testing.T) {
	seed := gameplay.BootstrapSeed{SoloTimeMS: 480_000, Profile: baseProfile()}
	rt, clock, conn, owner := openHydrationRuntime(t, seed)

	if res := submit(t, rt, conn, &owner, hydration.DrinkIntent{}); res.Status != gameplay.IntentStatusRefused || *res.Refusal != gameplay.RefusalNotOwned {
		t.Fatalf("expected NotOwned drink, got %+v", res)
	}
	if res := submit(t, rt, conn, &owner, hydration.RefillIntent{}); res.Status != gameplay.IntentStatusRefused || *res.Refusal != gameplay.RefusalWrongPlace {
		t.Fatalf("expected WrongPlace refill, got %+v", res)
	}
	if res := submit(t, rt, conn, &owner, hydration.SuspendIntent{}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("suspend failed: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, hydration.ContinueIntent{}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("continue failed: %+v", res)
	}

	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	if owner.Place.Room != "kitchen" {
		t.Fatalf("expected kitchen, got %s", owner.Place.Room)
	}

	walkTo(t, rt, clock, conn, &owner, 234)
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "fridge"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("open fridge: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "waterBottle"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("take waterBottle: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, hydration.DrinkIntent{}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("drink failed: %+v", res)
	}
	if owner.Inventory.Slots[0].Details.(hydration.BottleDetails).RemainingSips != 11 {
		t.Fatalf("expected 11 sips")
	}

	// return partial bottle to fridge, then re-take preserves 11 sips
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "waterBottle"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("return waterBottle: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "waterBottle"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("retake waterBottle: %+v", res)
	}
	if owner.Inventory.Slots[0].Details.(hydration.BottleDetails).RemainingSips != 11 {
		t.Fatalf("expected persisted 11 sips after return/retake")
	}

	// refill out of reach refused, then approach sink and refill
	if res := submit(t, rt, conn, &owner, hydration.RefillIntent{}); res.Status != gameplay.IntentStatusRefused || *res.Refusal != gameplay.RefusalOutOfReach {
		t.Fatalf("expected OutOfReach refill, got %+v", res)
	}
	walkTo(t, rt, clock, conn, &owner, 516)
	if res := submit(t, rt, conn, &owner, hydration.RefillIntent{}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("refill failed: %+v", res)
	}
	if owner.Inventory.Slots[0].Details.(hydration.BottleDetails).RemainingSips != 12 {
		t.Fatalf("expected 12 sips after refill")
	}
	// refill already full refused
	if res := submit(t, rt, conn, &owner, hydration.RefillIntent{}); res.Status != gameplay.IntentStatusRefused || *res.Refusal != gameplay.RefusalBlocked {
		t.Fatalf("expected Blocked full refill, got %+v", res)
	}

	// test returned-source bootstrap restore
	src := hydration.KitchenWaterSource
	seedReturned := gameplay.BootstrapSeed{
		SoloTimeMS:      480_000,
		Profile:         baseProfile(),
		ReturnedSources: []gameplay.InventoryEntry{{Item: hydration.WaterBottleItem, SourceID: &src, Details: hydration.BottleDetails{RemainingSips: 4}}},
	}
	_, _, _, owner2 := openHydrationRuntime(t, seedReturned)
	foundCache := false
	for _, d := range owner2.Domains {
		if h, ok := d.(hydration.State); ok && h.KitchenReturnedSips != nil && *h.KitchenReturnedSips == 4 {
			foundCache = true
		}
	}
	if !foundCache {
		t.Fatalf("expected restored KitchenReturnedSips=4")
	}
}

func TestClubHydrationDehydrationAndRecovery(t *testing.T) {
	prof := baseProfile()
	prof.HomeStop = gameplay.StationTechnicalUniversity
	src := hydration.KitchenWaterSource
	sel := uint8(0)
	seed := gameplay.BootstrapSeed{
		SoloTimeMS: 1_920_000, // Tuesday 08:00 (training day)
		Profile:    prof,
		Inventory: gameplay.InventoryState{
			Slots:    [4]*gameplay.InventoryEntry{{Item: hydration.WaterBottleItem, SourceID: &src, Details: hydration.BottleDetails{RemainingSips: 12}}},
			Selected: &sel,
		},
	}
	rt, clock, conn, owner := openHydrationRuntime(t, seed)

	// put on kimono and travel to club
	enterDoor(t, rt, clock, conn, &owner, "toiletDoor", 500*time.Millisecond)
	walkTo(t, rt, clock, conn, &owner, 662)
	submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "wardrobe"})
	submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "kimono"})
	enterDoor(t, rt, clock, conn, &owner, "leftDoor", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	// corridor -> summon lift -> ride down to ground
	walkTo(t, rt, clock, conn, &owner, 662)
	submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "door"})
	clock.Advance(1000 * time.Millisecond)
	del, _ := rt.Delivery(conn)
	owner = *del.Owner
	submit(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "door"})
	clock.Advance(1500 * time.Millisecond)
	del, _ = rt.Delivery(conn)
	owner = *del.Owner
	enterDoor(t, rt, clock, conn, &owner, "leftDoor", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "leftDoor", 500*time.Millisecond)
	if owner.Place.Room != "club" {
		t.Fatalf("expected club, got %s", owner.Place.Room)
	}
	// finish warmup/gathering to ClubPhaseReady
	clock.Advance(60 * time.Second)
	del, _ = rt.Delivery(conn)
	owner = *del.Owner
	if owner.Core.Club.Phase != gameplay.ClubPhaseReady {
		t.Fatalf("expected ClubPhaseReady, got %d", owner.Core.Club.Phase)
	}
	// start practice, drink one sip, then advance 36 real seconds (12 game minutes) to trigger dehydration
	if res := submit(t, rt, conn, &owner, gameplay.ClubIntent{Action: gameplay.ClubActionBegin}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("club begin: %+v", res)
	}
	if res := submit(t, rt, conn, &owner, hydration.DrinkIntent{}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("club drink: %+v", res)
	}
	clock.Advance(37 * time.Second)
	del, _ = rt.Delivery(conn)
	owner = *del.Owner
	var hState hydration.State
	for _, d := range owner.Domains {
		if h, ok := d.(hydration.State); ok {
			hState = h
		}
	}
	if hState.Phase != hydration.PhaseRecovering || hState.IllnessSequence == 0 {
		t.Fatalf("expected dehydration recovering phase, got %+v", hState)
	}
	// club actions refused while recovering
	if res := submit(t, rt, conn, &owner, gameplay.ClubIntent{Action: gameplay.ClubActionReplay}); res.Status != gameplay.IntentStatusRefused {
		t.Fatalf("expected refusal while recovering, got %+v", res)
	}
	// advance 10 real seconds (>3 game minutes) to recover back to training
	clock.Advance(10 * time.Second)
	del, _ = rt.Delivery(conn)
	owner = *del.Owner
	for _, d := range owner.Domains {
		if h, ok := d.(hydration.State); ok {
			hState = h
		}
	}
	if hState.Phase != hydration.PhaseTraining {
		t.Fatalf("expected recovered training phase, got %+v", hState)
	}
}
