package shop_test

import (
	"errors"
	"testing"
	"time"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/hydration"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
	"github.com/sadensmol/game_gladius/internal/shop"
	"google.golang.org/protobuf/proto"
)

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
	world := gameplay.WorldView{Place: place}
	return owner, world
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

	// decoders valid + invalid
	for _, sku := range []meetv2.ShopSku{meetv2.ShopSku_SHOP_SKU_WATER_BOTTLE, meetv2.ShopSku_SHOP_SKU_APPLE, meetv2.ShopSku_SHOP_SKU_COOKIES, meetv2.ShopSku_SHOP_SKU_SOAP} {
		b, _ := proto.Marshal(&meetv2.ShopBuy{Sku: sku})
		if _, err := shop.DecodeBuy(b); err != nil {
			t.Fatalf("decode buy %v: %v", sku, err)
		}
	}
	if _, err := shop.DecodeBuy(nil); err == nil {
		t.Fatalf("expected error on empty buy")
	}
	for _, src := range []gameplay.SourceID{shop.SourceWater, shop.SourceApple, shop.SourceCookies, shop.SourceSoap} {
		b, _ := proto.Marshal(&meetv2.ShopReturn{SourceId: src.String()})
		if _, err := shop.DecodeReturn(b); err != nil {
			t.Fatalf("decode return %s: %v", src, err)
		}
	}
	if _, err := shop.DecodeReturn([]byte{0x0a, 0x03, 'b', 'a', 'd'}); err == nil {
		t.Fatalf("expected error on unknown return source")
	}

	// ordinary sources create + validate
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

	// BuyIntent & ReturnIntent & Gate refusals
	owner, world := eligibleViews(650, [4]*gameplay.InventoryEntry{})
	if r := (shop.BuyIntent{SKU: shop.SKUSoap}).Refusal(owner, world); r != gameplay.RefusalNone {
		t.Fatalf("expected allowed buy, got %d", r)
	}
	if r := (shop.BuyIntent{SKU: 99}).Refusal(owner, world); r != gameplay.RefusalBlocked {
		t.Fatalf("expected blocked invalid SKU, got %d", r)
	}
	// out of reach at boundary x=585 (|585-660| == 75)
	farOwner, farWorld := eligibleViews(585, [4]*gameplay.InventoryEntry{})
	if r := (shop.BuyIntent{SKU: shop.SKUApple}).Refusal(farOwner, farWorld); r != gameplay.RefusalOutOfReach {
		t.Fatalf("expected OutOfReach at boundary 75, got %d", r)
	}
	// paused -> busy
	pausedOwner, _ := eligibleViews(650, [4]*gameplay.InventoryEntry{})
	pausedOwner.Paused = true
	if r := (shop.BuyIntent{SKU: shop.SKUCookies}).Refusal(pausedOwner, world); r != gameplay.RefusalBusy {
		t.Fatalf("expected Busy when paused, got %d", r)
	}
	// owned soap -> buy blocked, return allowed, Gate allows return
	soapSrc := shop.SourceSoap
	waterSrc := shop.SourceWater
	withItems, _ := eligibleViews(650, [4]*gameplay.InventoryEntry{
		{Item: gameplay.ItemKindSoap, SourceID: &soapSrc},
		{Item: "waterBottle", SourceID: &waterSrc, Details: hydration.BottleDetails{RemainingSips: 5}},
	})
	if r := (shop.BuyIntent{SKU: shop.SKUSoap}).Refusal(withItems, world); r != gameplay.RefusalBlocked {
		t.Fatalf("expected Blocked already-owned buy, got %d", r)
	}
	if r := (shop.ReturnIntent{SourceID: shop.SourceSoap}).Refusal(withItems, world); r != gameplay.RefusalNone {
		t.Fatalf("expected allowed soap return, got %d", r)
	}
	if r := (shop.ReturnIntent{SourceID: shop.SourceWater}).Refusal(withItems, world); r != gameplay.RefusalBlocked {
		t.Fatalf("expected Blocked water return, got %d", r)
	}
	if r := (shop.ReturnIntent{SourceID: shop.SourceApple}).Refusal(withItems, world); r != gameplay.RefusalNotOwned {
		t.Fatalf("expected NotOwned apple return, got %d", r)
	}
	if r := shop.Gate(withItems, world, gameplay.ReturnSourceIntent{SourceID: shop.SourceWater}); r != gameplay.RefusalBlocked {
		t.Fatalf("expected Gate Blocked on shop water, got %d", r)
	}
	if r := shop.Gate(withItems, world, gameplay.ReturnSourceIntent{SourceID: "kitchen.fridge.apple"}); r != gameplay.RefusalNone {
		t.Fatalf("expected Gate None on non-shop source, got %d", r)
	}
	if d := shop.Apply(nil, shop.BuyIntent{SKU: shop.SKUApple}); d.Refusal != gameplay.RefusalNotReady {
		t.Fatalf("expected NotReady on nil tx, got %+v", d)
	}
}
