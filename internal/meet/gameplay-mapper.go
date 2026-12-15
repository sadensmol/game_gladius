package meet

import (
	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
)

func ToDomainIntent(value *meetv2.GameplayIntent, codecs []IntentCodec, regs []gameplay.Registration) (gameplay.IntentEnvelope, error) {
	return gameplay.IntentEnvelope{}, nil
}
func ToDomainSeed(value *meetv2.CreateGame, codecs []OwnerCodec) (gameplay.BootstrapSeed, error) {
	return gameplay.BootstrapSeed{}, nil
}
func ToWireOwner(value gameplay.OwnerSnapshot, codecs []OwnerCodec) (*meetv2.OwnerSnapshot, error) {
	return &meetv2.OwnerSnapshot{}, nil
}
func ToWireResult(value gameplay.IntentResult) (*meetv2.IntentResult, error) {
	return &meetv2.IntentResult{}, nil
}
func ToWireSession(value gameplay.SessionView) (*meetv2.Session, error) {
	return &meetv2.Session{}, nil
}
func ToWirePublic(value gameplay.PublicSnapshot) (*meetv2.Players, error) {
	return &meetv2.Players{}, nil
}
