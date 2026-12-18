package shop

import (
	"errors"

	"github.com/sadensmol/game_gladius/internal/gameplay"
)

func OrdinarySources() []gameplay.SourceRegistration {
	return []gameplay.SourceRegistration{
		ordinarySource(SKUApple),
		ordinarySource(SKUCookies),
		ordinarySource(SKUSoap),
	}
}

func ordinarySource(sku SKU) gameplay.SourceRegistration {
	p := sku.product()
	return gameplay.SourceRegistration{
		ID:         p.source,
		Item:       p.item,
		Domain:     gameplay.DomainIDShop,
		Returnable: true,
		Policy:     gameplay.SourcePolicyExclusive,
		Create: func(_ gameplay.OwnerView) (gameplay.InventoryEntry, error) {
			source := p.source
			return gameplay.InventoryEntry{Item: p.item, SourceID: &source}, nil
		},
		Validate: func(entry gameplay.InventoryEntry) error {
			if entry.SourceID == nil || *entry.SourceID != p.source || entry.Item != p.item || entry.Details != nil {
				return errors.New("cannot validate shop source: item/source pair or details do not match")
			}
			return nil
		},
	}
}
