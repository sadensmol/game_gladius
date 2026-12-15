package hydration

import (
	"fmt"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/meet"
)

func WaterSource(id gameplay.SourceID) (gameplay.SourceRegistration, error) {
	return gameplay.SourceRegistration{}, fmt.Errorf("cannot bind hydration water source: %w", gameplay.ErrNotReady)
}

func Register(runtime *gameplay.Runtime) error {
	return fmt.Errorf("cannot register hydration provider: %w", gameplay.ErrNotReady)
}

func IntentCodecs() []meet.IntentCodec {
	return []meet.IntentCodec{}
}

func OwnerCodecs() []meet.OwnerCodec {
	return []meet.OwnerCodec{}
}
