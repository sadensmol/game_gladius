package shop

import (
	"errors"
	"fmt"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
	"google.golang.org/protobuf/proto"
)

const (
	maxBuyPayload    = 2
	maxReturnPayload = 23
)

func IntentCodecs() []meet.IntentCodec {
	return []meet.IntentCodec{
		{Domain: gameplay.DomainIDShop, Kind: gameplay.IntentKindShopBuy, Descriptor: (&meetv2.ShopBuy{}).ProtoReflect().Descriptor(), MaxPayloadBytes: maxBuyPayload},
		{Domain: gameplay.DomainIDShop, Kind: gameplay.IntentKindShopReturn, Descriptor: (&meetv2.ShopReturn{}).ProtoReflect().Descriptor(), MaxPayloadBytes: maxReturnPayload},
	}
}

func Registrations() []gameplay.Registration {
	return []gameplay.Registration{
		{Domain: gameplay.DomainIDShop, Kind: gameplay.IntentKindShopBuy, Decode: DecodeBuy, Apply: Apply},
		{Domain: gameplay.DomainIDShop, Kind: gameplay.IntentKindShopReturn, Decode: DecodeReturn, Apply: Apply},
	}
}

func DecodeBuy(body []byte) (gameplay.Intent, error) {
	if len(body) != maxBuyPayload || body[0] != 0x08 {
		return nil, errors.New("cannot decode shop buy: expected one canonical SKU field")
	}
	var value meetv2.ShopBuy
	if err := proto.Unmarshal(body, &value); err != nil {
		return nil, fmt.Errorf("cannot decode shop buy: %w", err)
	}
	return toBuyIntent(&value)
}

func toBuyIntent(value *meetv2.ShopBuy) (BuyIntent, error) {
	if value == nil {
		return BuyIntent{}, errors.New("cannot map shop buy: missing payload")
	}
	switch value.Sku {
	case meetv2.ShopSku_SHOP_SKU_WATER_BOTTLE:
		return BuyIntent{SKU: SKUWaterBottle}, nil
	case meetv2.ShopSku_SHOP_SKU_APPLE:
		return BuyIntent{SKU: SKUApple}, nil
	case meetv2.ShopSku_SHOP_SKU_COOKIES:
		return BuyIntent{SKU: SKUCookies}, nil
	case meetv2.ShopSku_SHOP_SKU_SOAP:
		return BuyIntent{SKU: SKUSoap}, nil
	}
	return BuyIntent{}, errors.New("cannot map shop buy: unknown SKU")
}

func DecodeReturn(body []byte) (gameplay.Intent, error) {
	if len(body) < 2 || len(body) > maxReturnPayload || body[0] != 0x0a || int(body[1]) != len(body)-2 {
		return nil, errors.New("cannot decode shop return: expected one canonical source field")
	}
	var value meetv2.ShopReturn
	if err := proto.Unmarshal(body, &value); err != nil {
		return nil, fmt.Errorf("cannot decode shop return: %w", err)
	}
	return toReturnIntent(&value)
}

func toReturnIntent(value *meetv2.ShopReturn) (ReturnIntent, error) {
	if value == nil {
		return ReturnIntent{}, errors.New("cannot map shop return: missing payload")
	}
	switch value.SourceId {
	case "varketiliShop.water":
		return ReturnIntent{SourceID: SourceWater}, nil
	case "varketiliShop.apple":
		return ReturnIntent{SourceID: SourceApple}, nil
	case "varketiliShop.cookies":
		return ReturnIntent{SourceID: SourceCookies}, nil
	case "varketiliShop.soap":
		return ReturnIntent{SourceID: SourceSoap}, nil
	}
	return ReturnIntent{}, errors.New("cannot map shop return: unknown source")
}
