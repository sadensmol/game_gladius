package app

import (
	"fmt"
	"io"
	"net/http"
	"slices"
	"sync"
	"time"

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
	runtime := gameplay.New(h.now)
	fail := func(msg string, err error) {
		h.mu.Lock()
		h.err = fmt.Errorf("%s: %w", msg, err)
		h.mu.Unlock()
		if closeErr := runtime.Close(); closeErr != nil {
			h.mu.Lock()
			h.err = closeErr
			h.mu.Unlock()
		}
	}
	if err := meet.RegisterCore(runtime); err != nil {
		fail("cannot compose core", err)
		return
	}
	if err := runtime.SetWorld(world.New()); err != nil {
		fail("cannot bind production world", err)
		return
	}
	if err := hydration.Register(runtime); err != nil {
		fail("cannot compose hydration", err)
		return
	}
	if err := school.Register(runtime); err != nil {
		fail("cannot compose school", err)
		return
	}
	if err := shop.Register(runtime); err != nil {
		fail("cannot compose shop", err)
		return
	}
	shopWorld := world.ShopBindings()
	if err := runtime.Require(gameplay.Requirements{
		PublicWorld: true,
		Domains:     []gameplay.DomainID{gameplay.DomainIDCore, gameplay.DomainIDTransport, gameplay.DomainIDSchool, gameplay.DomainIDHydration, gameplay.DomainIDShop},
		Intents:     []gameplay.IntentKind{10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 40, 41, 42, 43, 44, 45, 50, 51, 60, 61, 62, 63, 64, 65, 66, 67, 70, 71, 72, 73},
		Sources:     []gameplay.SourceID{"kitchen.fridge.waterBottle", "varketiliShop.water", "varketiliShop.apple", "varketiliShop.cookies", "varketiliShop.soap"},
		ShopWorld:   &shopWorld,
	}); err != nil {
		fail("cannot require production bindings", err)
		return
	}
	intentCodecs := slices.Concat(meet.CoreIntentCodecs(), shop.IntentCodecs(), school.IntentCodecs(), hydration.IntentCodecs())
	ownerCodecs := slices.Concat(hydration.OwnerCodecs(), school.OwnerCodecs())
	managed := meet.HandlerWithOptions(meet.HandlerOptions{
		Gameplay:     runtime,
		IntentCodecs: intentCodecs,
		OwnerCodecs:  ownerCodecs,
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
