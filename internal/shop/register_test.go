package shop_test

import (
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/hydration"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
	"github.com/sadensmol/game_gladius/internal/shop"
	"github.com/sadensmol/game_gladius/internal/world"
	"google.golang.org/protobuf/proto"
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

func shopPlace() gameplay.Place {
	return gameplay.Place{
		ID:          shop.Place,
		Room:        shop.Room,
		PeerVisible: true,
		Width:       800,
		FloorY:      580,
		MinX:        100,
		MaxX:        700,
		Targets: []gameplay.TargetSpec{
			{ID: shop.Checkout, Bounds: gameplay.Box{X: 560, Y: 200, Width: 200, Height: 350}, CenterX: 660, CenterY: 375, Reach: 75, ReachKind: gameplay.ReachKindCenter, Enabled: true},
		},
	}
}

func eligibleViews(x float64, slots [4]*gameplay.InventoryEntry) (gameplay.OwnerView, gameplay.WorldView) {
	place := shopPlace()
	owner := gameplay.OwnerView{
		ID:        "0123456789abcdef0123456789abcdef",
		Place:     place,
		Actor:     gameplay.ActorState{WorldX: x, FloorY: 580, Pose: gameplay.PoseStand},
		Inventory: gameplay.InventoryState{Slots: slots},
		Core:      gameplay.CoreState{Rest: gameplay.RestState{Kind: gameplay.RestKindNone}, Restaurant: gameplay.RestaurantState{Step: gameplay.RestaurantStepNone}, Club: gameplay.ClubState{Phase: gameplay.ClubPhaseIdle}},
	}
	worldView := gameplay.WorldView{Place: place}
	return owner, worldView
}

func submitIntent(t *testing.T, rt *gameplay.Runtime, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot, body gameplay.Intent) gameplay.IntentResult {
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

func walkTo(t *testing.T, rt *gameplay.Runtime, clock *testClock, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot, targetX float64) {
	t.Helper()
	for range 120 {
		diff := targetX - owner.Actor.WorldX
		if diff > -60 && diff < 60 {
			submitIntent(t, rt, conn, owner, gameplay.MoveIntent{Direction: gameplay.DirectionStill})
			return
		}
		dir := gameplay.DirectionRight
		if diff < 0 {
			dir = gameplay.DirectionLeft
		}
		submitIntent(t, rt, conn, owner, gameplay.MoveIntent{Direction: dir})
		clock.Advance(150 * time.Millisecond)
		submitIntent(t, rt, conn, owner, gameplay.MoveIntent{Direction: gameplay.DirectionStill})
	}
	t.Fatalf("did not reach x=%.1f from %.1f", targetX, owner.Actor.WorldX)
}

func enterDoor(t *testing.T, rt *gameplay.Runtime, clock *testClock, conn gameplay.ConnectionID, owner *gameplay.OwnerSnapshot, id gameplay.TargetID, wait time.Duration) {
	t.Helper()
	for _, tgt := range owner.Place.Targets {
		if tgt.ID == id {
			walkTo(t, rt, clock, conn, owner, tgt.CenterX)
			res := submitIntent(t, rt, conn, owner, gameplay.UseTargetIntent{TargetID: id})
			if res.Status != gameplay.IntentStatusApplied {
				t.Fatalf("door %s refused: %+v", id, res)
			}
			clock.Advance(wait)
			del, err := rt.Delivery(conn)
			if err != nil || del.Owner == nil {
				t.Fatalf("delivery after door %s: %v", id, err)
			}
			*owner = *del.Owner
			return
		}
	}
	t.Fatalf("door %s not found in %s", id, owner.Place.Room)
}

func TestShopRegisterCodecsDecodersAndRules(t *testing.T) {
	if err := shop.Register(nil); !errors.Is(err, gameplay.ErrPolicy) {
		t.Fatalf("expected ErrPolicy on nil runtime, got %v", err)
	}
	rt := gameplay.New(time.Now)
	t.Cleanup(func() { _ = rt.Close() })
	if err := hydration.Register(rt); err != nil {
		t.Fatalf("register hydration: %v", err)
	}
	if err := shop.Register(rt); err != nil {
		t.Fatalf("register shop: %v", err)
	}
	if len(shop.IntentCodecs()) != 2 {
		t.Fatalf("expected 2 shop intent codecs")
	}

	buyCases := []struct {
		wire meetv2.ShopSku
		want shop.SKU
	}{
		{meetv2.ShopSku_SHOP_SKU_WATER_BOTTLE, shop.SKUWaterBottle},
		{meetv2.ShopSku_SHOP_SKU_APPLE, shop.SKUApple},
		{meetv2.ShopSku_SHOP_SKU_COOKIES, shop.SKUCookies},
		{meetv2.ShopSku_SHOP_SKU_SOAP, shop.SKUSoap},
	}
	for _, tc := range buyCases {
		b, err := proto.Marshal(&meetv2.ShopBuy{Sku: tc.wire})
		if err != nil {
			t.Fatalf("marshal buy %v: %v", tc.wire, err)
		}
		decoded, err := shop.DecodeBuy(b)
		if err != nil {
			t.Fatalf("decode buy %v: %v", tc.wire, err)
		}
		intent, ok := decoded.(shop.BuyIntent)
		if !ok || intent.SKU != tc.want {
			t.Fatalf("decoded buy mismatch: got %+v want SKU=%v", decoded, tc.want)
		}
	}
	if _, err := shop.DecodeBuy(nil); !errors.Is(err, gameplay.ErrPolicy) {
		t.Fatalf("expected ErrPolicy on empty buy, got %v", err)
	}
	if _, err := shop.DecodeBuy([]byte{0x08, 0x09}); !errors.Is(err, gameplay.ErrPolicy) {
		t.Fatalf("expected ErrPolicy on unknown SKU, got %v", err)
	}
	for _, src := range []gameplay.SourceID{shop.SourceWater, shop.SourceApple, shop.SourceCookies, shop.SourceSoap} {
		b, err := proto.Marshal(&meetv2.ShopReturn{SourceId: src.String()})
		if err != nil {
			t.Fatalf("marshal return %s: %v", src, err)
		}
		decoded, err := shop.DecodeReturn(b)
		if err != nil {
			t.Fatalf("decode return %s: %v", src, err)
		}
		intent, ok := decoded.(shop.ReturnIntent)
		if !ok || intent.SourceID != src {
			t.Fatalf("decoded return mismatch: got %+v want %s", decoded, src)
		}
	}
	if _, err := shop.DecodeReturn([]byte{0x0a, 0x03, 'b', 'a', 'd'}); !errors.Is(err, gameplay.ErrPolicy) {
		t.Fatalf("expected ErrPolicy on unknown return source, got %v", err)
	}

	for _, reg := range shop.OrdinarySources() {
		entry, err := reg.Create(gameplay.OwnerView{})
		if err != nil {
			t.Fatalf("create %s: %v", reg.ID, err)
		}
		if err := reg.Validate(entry); err != nil {
			t.Fatalf("validate %s: %v", reg.ID, err)
		}
		if err := reg.Validate(gameplay.InventoryEntry{Item: gameplay.ItemKindPlate}); err == nil {
			t.Fatalf("expected error on mismatched entry")
		}
	}

	owner, worldView := eligibleViews(650, [4]*gameplay.InventoryEntry{})
	if r := (shop.BuyIntent{SKU: shop.SKUSoap}).Refusal(owner, worldView); r != gameplay.RefusalNone {
		t.Fatalf("expected allowed buy, got %d", r)
	}
	if r := (shop.BuyIntent{SKU: 99}).Refusal(owner, worldView); r != gameplay.RefusalBlocked {
		t.Fatalf("expected blocked invalid SKU, got %d", r)
	}
	// out of reach at boundary x=585 (|585-660| == 75)
	farOwner, farWorld := eligibleViews(585, [4]*gameplay.InventoryEntry{})
	if r := (shop.BuyIntent{SKU: shop.SKUApple}).Refusal(farOwner, farWorld); r != gameplay.RefusalOutOfReach {
		t.Fatalf("expected OutOfReach at boundary 75, got %d", r)
	}
	pausedOwner, _ := eligibleViews(650, [4]*gameplay.InventoryEntry{})
	pausedOwner.Paused = true
	if r := (shop.BuyIntent{SKU: shop.SKUCookies}).Refusal(pausedOwner, worldView); r != gameplay.RefusalBusy {
		t.Fatalf("expected Busy when paused, got %d", r)
	}
	soapSrc := shop.SourceSoap
	waterSrc := shop.SourceWater
	withItems, _ := eligibleViews(650, [4]*gameplay.InventoryEntry{
		{Item: gameplay.ItemKindSoap, SourceID: &soapSrc},
		{Item: "waterBottle", SourceID: &waterSrc, Details: hydration.BottleDetails{RemainingSips: 5}},
	})
	if r := (shop.BuyIntent{SKU: shop.SKUSoap}).Refusal(withItems, worldView); r != gameplay.RefusalBlocked {
		t.Fatalf("expected Blocked already-owned buy, got %d", r)
	}
	if r := (shop.ReturnIntent{SourceID: shop.SourceSoap}).Refusal(withItems, worldView); r != gameplay.RefusalNone {
		t.Fatalf("expected allowed soap return, got %d", r)
	}
	if r := (shop.ReturnIntent{SourceID: shop.SourceWater}).Refusal(withItems, worldView); r != gameplay.RefusalBlocked {
		t.Fatalf("expected Blocked water return, got %d", r)
	}
	if r := (shop.ReturnIntent{SourceID: shop.SourceApple}).Refusal(withItems, worldView); r != gameplay.RefusalNotOwned {
		t.Fatalf("expected NotOwned apple return, got %d", r)
	}
	if r := shop.Gate(withItems, worldView, gameplay.ReturnSourceIntent{SourceID: shop.SourceWater}); r != gameplay.RefusalBlocked {
		t.Fatalf("expected Gate Blocked on shop water, got %d", r)
	}
	if r := shop.Gate(withItems, worldView, gameplay.ReturnSourceIntent{SourceID: "kitchen.fridge.apple"}); r != gameplay.RefusalNone {
		t.Fatalf("expected Gate None on non-shop source, got %d", r)
	}
	if d := shop.Apply(nil, shop.BuyIntent{SKU: shop.SKUApple}); d.Refusal != gameplay.RefusalNotReady {
		t.Fatalf("expected NotReady on nil tx, got %+v", d)
	}
}

func TestShopRuntimeApplyBuyAndReturn(t *testing.T) {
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
	if err := shop.Register(rt); err != nil {
		t.Fatalf("register shop: %v", err)
	}
	shopWorld := world.ShopBindings()
	if err := rt.Require(gameplay.Requirements{ShopWorld: &shopWorld}); err != nil {
		t.Fatalf("require shop world: %v", err)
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
	nonce[0] = 42
	reply, err := rt.Open(conn, gameplay.CreateRequest{
		Seed: gameplay.BootstrapSeed{
			SoloTimeMS: 480_000,
			Profile: gameplay.GameplayProfile{
				Gender: gameplay.GenderGirl, Age: 20, Kimono: gameplay.KimonoBlack,
				Belt: &belt, HomeStop: gameplay.StationVarketili, Floor: 1,
			},
		},
		StartNonce: nonce,
	})
	if err != nil || reply.Owner == nil {
		t.Fatalf("open: %+v %v", reply, err)
	}
	owner := *reply.Owner

	enterDoor(t, rt, clock, conn, &owner, "toiletDoor", 500*time.Millisecond)
	walkTo(t, rt, clock, conn, &owner, 662)
	if res := submitIntent(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "wardrobe"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("wardrobe: %+v", res)
	}
	if res := submitIntent(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "kimono"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("kimono: %+v", res)
	}
	enterDoor(t, rt, clock, conn, &owner, "leftDoor", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "door", 500*time.Millisecond)
	walkTo(t, rt, clock, conn, &owner, 662)
	if res := submitIntent(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "door"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("summon lift: %+v", res)
	}
	clock.Advance(1000 * time.Millisecond)
	del, err := rt.Delivery(conn)
	if err != nil || del.Owner == nil {
		t.Fatalf("delivery lift summon: %v", err)
	}
	owner = *del.Owner
	if res := submitIntent(t, rt, conn, &owner, gameplay.UseTargetIntent{TargetID: "door"}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("ride lift: %+v", res)
	}
	clock.Advance(2000 * time.Millisecond)
	del, err = rt.Delivery(conn)
	if err != nil || del.Owner == nil {
		t.Fatalf("delivery lift ride: %v", err)
	}
	owner = *del.Owner
	enterDoor(t, rt, clock, conn, &owner, "leftDoor", 500*time.Millisecond)
	enterDoor(t, rt, clock, conn, &owner, "shop", 500*time.Millisecond)
	if owner.Place.Room != shop.Room {
		t.Fatalf("expected %s, got %s", shop.Room, owner.Place.Room)
	}

	walkTo(t, rt, clock, conn, &owner, 660)
	if res := submitIntent(t, rt, conn, &owner, shop.BuyIntent{SKU: shop.SKUSoap}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("buy soap: %+v", res)
	}
	if owner.Inventory.Slots[0] == nil || owner.Inventory.Slots[0].Item != gameplay.ItemKindSoap || *owner.Inventory.Slots[0].SourceID != shop.SourceSoap {
		t.Fatalf("expected soap in slot 0, got %+v", owner.Inventory.Slots[0])
	}
	if res := submitIntent(t, rt, conn, &owner, shop.BuyIntent{SKU: shop.SKUWaterBottle}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("buy water: %+v", res)
	}
	if owner.Inventory.Slots[1] == nil || *owner.Inventory.Slots[1].SourceID != shop.SourceWater || owner.Inventory.Slots[1].Details.(hydration.BottleDetails).RemainingSips != hydration.MaxWaterSips {
		t.Fatalf("expected full shop water bottle in slot 1, got %+v", owner.Inventory.Slots[1])
	}
	if res := submitIntent(t, rt, conn, &owner, shop.ReturnIntent{SourceID: shop.SourceWater}); res.Status != gameplay.IntentStatusRefused || *res.Refusal != gameplay.RefusalBlocked {
		t.Fatalf("expected Blocked water return, got %+v", res)
	}
	if res := submitIntent(t, rt, conn, &owner, shop.ReturnIntent{SourceID: shop.SourceSoap}); res.Status != gameplay.IntentStatusApplied {
		t.Fatalf("return soap: %+v", res)
	}
	if owner.Inventory.Slots[0] != nil {
		t.Fatalf("expected slot 0 cleared after return, got %+v", owner.Inventory.Slots[0])
	}
}
