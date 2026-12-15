package meet

import (
	"net/http"
	"time"

	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
	"google.golang.org/protobuf/reflect/protoreflect"
)

type IntentCodec struct {
	Domain gameplay.DomainID
	Kind gameplay.IntentKind
	Descriptor protoreflect.MessageDescriptor
	MaxPayloadBytes uint32
}
type OwnerCodec struct {
	Domain gameplay.DomainID
	StateArm protoreflect.FieldNumber
	EntryArms []protoreflect.FieldNumber
	Encode func(gameplay.DomainState) (*meetv2.DomainState, error)
	Decode func(*meetv2.DomainState) (gameplay.DomainState, error)
	EncodeEntry func(gameplay.InventoryEntry) (*meetv2.InventorySlot, error)
	DecodeEntry func(*meetv2.InventorySlot) (gameplay.InventoryEntry, error)
}
type HandlerOptions struct {
	Now func() time.Time
	Gameplay *gameplay.Runtime
	OwnerCodecs []OwnerCodec
	IntentCodecs []IntentCodec
}
type gameplayHandler struct{}

func HandlerWithOptions(options HandlerOptions) http.Handler { return &gameplayHandler{} }
func (h *gameplayHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {}
func (h *gameplayHandler) Close() error { return nil }
func RegisterCore(runtime *gameplay.Runtime) error { return nil }
func CoreIntentCodecs() []IntentCodec { return []IntentCodec{} }
