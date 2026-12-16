package shop

import (
	"fmt"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/hydration"
)

func Register(runtime *gameplay.Runtime) error {
	if runtime == nil {
		return gameplay.ErrPolicy
	}
	water, err := hydration.WaterSource(SourceWater)
	if err != nil {
		return fmt.Errorf("cannot obtain shop water source: %w", err)
	}
	if err := runtime.RegisterSource(water); err != nil {
		return fmt.Errorf("cannot register shop water source: %w", err)
	}
	for _, source := range OrdinarySources() {
		if err := runtime.RegisterSource(source); err != nil {
			return fmt.Errorf("cannot register shop source %s: %w", source.ID, err)
		}
	}
	for _, reg := range Registrations() {
		if err := runtime.Register(reg); err != nil {
			return fmt.Errorf("cannot register shop intent %d: %w", reg.Kind, err)
		}
	}
	if err := runtime.RegisterDomain(gameplay.DomainRegistration{
		ID:   gameplay.DomainIDShop,
		Gate: Gate,
	}); err != nil {
		return fmt.Errorf("cannot register shop domain: %w", err)
	}
	return nil
}
