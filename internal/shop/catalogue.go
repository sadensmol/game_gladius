package shop

import "github.com/sadensmol/game_gladius/internal/gameplay"

type SKU uint8

const (
	SKUWaterBottle SKU = 1
	SKUApple       SKU = 2
	SKUCookies     SKU = 3
	SKUSoap        SKU = 4

	SourceWater   gameplay.SourceID = "varketiliShop.water"
	SourceApple   gameplay.SourceID = "varketiliShop.apple"
	SourceCookies gameplay.SourceID = "varketiliShop.cookies"
	SourceSoap    gameplay.SourceID = "varketiliShop.soap"
	Room          gameplay.RoomID   = "varketiliShop"
	Place         gameplay.PlaceID  = "varketiliShop"
	Checkout      gameplay.TargetID = "shopCounter"
)

type product struct {
	item   gameplay.ItemKind
	source gameplay.SourceID
}

func (s SKU) product() product {
	switch s {
	case SKUWaterBottle:
		return product{item: "waterBottle", source: SourceWater}
	case SKUApple:
		return product{item: gameplay.ItemKindApple, source: SourceApple}
	case SKUCookies:
		return product{item: gameplay.ItemKindCookies, source: SourceCookies}
	case SKUSoap:
		return product{item: gameplay.ItemKindSoap, source: SourceSoap}
	}
	return product{}
}

func productForSource(source gameplay.SourceID) product {
	for _, sku := range []SKU{SKUWaterBottle, SKUApple, SKUCookies, SKUSoap} {
		p := sku.product()
		if p.source == source {
			return p
		}
	}
	return product{}
}

type BuyIntent struct {
	SKU SKU
}

type ReturnIntent struct {
	SourceID gameplay.SourceID
}

func (i BuyIntent) Kind() gameplay.IntentKind { return gameplay.IntentKindShopBuy }

func (i ReturnIntent) Kind() gameplay.IntentKind { return gameplay.IntentKindShopReturn }
