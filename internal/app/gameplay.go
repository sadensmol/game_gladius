package app

import (
	"fmt"
	"io"
	"net/http"
	"slices"
	"sync"
	"time"

	"github.com/sadensmol/game_gladius/internal/config"
	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/hydration"
	"github.com/sadensmol/game_gladius/internal/meet"
	"github.com/sadensmol/game_gladius/internal/school"
	"github.com/sadensmol/game_gladius/internal/shop"
	"github.com/sadensmol/game_gladius/internal/world"
)

type handler struct {
	mu sync.Mutex
	once sync.Once
	mux *http.ServeMux
	now func() time.Time
	configured bool
	started bool
	closed bool
	managed http.Handler
	err error
	rooms config.Rooms
}

func (h *handler) WithClock(now func() time.Time) (http.Handler, error) {
	if h == nil { return nil, gameplay.ErrPolicy }
	h.mu.Lock(); defer h.mu.Unlock()
	if now == nil || h.started || h.closed || h.configured { return nil, gameplay.ErrPolicy }
	h.now, h.configured = now, true
	return h, nil
}

func (h *handler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	h.mu.Lock()
	if h.closed { h.mu.Unlock(); http.Error(w, "game closed", http.StatusServiceUnavailable); return }
	h.started = true
	h.mu.Unlock()
	h.once.Do(h.compose)
	h.mux.ServeHTTP(w, request)
}

func (h *handler) compose() {
	managed := meet.HandlerWithOptions(meet.HandlerOptions{
		NewRoom:      h.newRoom,
		RoomSize:     h.rooms.Size,
		Rooms:        h.rooms.Count,
		IntentCodecs: slices.Concat(meet.CoreIntentCodecs(), shop.IntentCodecs(), school.IntentCodecs(), hydration.IntentCodecs()),
		OwnerCodecs:  slices.Concat(hydration.OwnerCodecs(), school.OwnerCodecs()),
	})
	h.mu.Lock()
	h.managed = managed
	closed := h.closed
	h.mu.Unlock()
	if closed {
		if closer, ok := managed.(io.Closer); ok {
			if err := closer.Close(); err != nil {
				h.mu.Lock()
				h.err = err
				h.mu.Unlock()
			}
		}
	}
}

// newRoom builds one room: a whole game world with every production part.
func (h *handler) newRoom() (*gameplay.Runtime, error) {
	runtime := gameplay.New(h.now)
	fail := func(msg string, err error) (*gameplay.Runtime, error) {
		if closeErr := runtime.Close(); closeErr != nil {
			return nil, fmt.Errorf("cannot close a failed room: %w", closeErr)
		}
		return nil, fmt.Errorf("%s: %w", msg, err)
	}
	if err := meet.RegisterCore(runtime); err != nil {
		return fail("cannot compose core", err)
	}
	if err := runtime.SetWorld(world.New()); err != nil {
		return fail("cannot bind production world", err)
	}
	if err := hydration.Register(runtime); err != nil {
		return fail("cannot compose hydration", err)
	}
	if err := school.Register(runtime); err != nil {
		return fail("cannot compose school", err)
	}
	if err := shop.Register(runtime); err != nil {
		return fail("cannot compose shop", err)
	}
	shopWorld := world.ShopBindings()
	if err := runtime.Require(gameplay.Requirements{
		PublicWorld: true,
		Domains:     []gameplay.DomainID{gameplay.DomainIDCore, gameplay.DomainIDTransport, gameplay.DomainIDSchool, gameplay.DomainIDHydration, gameplay.DomainIDShop},
		Intents:     []gameplay.IntentKind{10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 40, 41, 42, 43, 44, 45, 50, 51, 60, 61, 62, 63, 64, 65, 66, 67, 70, 71, 72, 73},
		Sources:     []gameplay.SourceID{"kitchen.fridge.waterBottle", "varketiliShop.water", "varketiliShop.apple", "varketiliShop.cookies", "varketiliShop.soap"},
		ShopWorld:   &shopWorld,
	}); err != nil {
		return fail("cannot require production bindings", err)
	}
	return runtime, nil
}

func (h *handler) serveGameplay(w http.ResponseWriter, request *http.Request) {
	h.mu.Lock(); managed, err := h.managed, h.err; h.mu.Unlock()
	if err != nil || managed == nil { http.Error(w, "gameplay unavailable", http.StatusServiceUnavailable); return }
	managed.ServeHTTP(w, request)
}

func (h *handler) Close() error {
	h.mu.Lock()
	if h.closed { h.mu.Unlock(); return nil }
	h.closed = true
	managed := h.managed
	h.mu.Unlock()
	if closer, ok := managed.(io.Closer); ok { if err := closer.Close(); err != nil { return fmt.Errorf("cannot close application gameplay: %w", err) } }
	return nil
}
