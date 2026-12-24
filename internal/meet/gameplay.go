package meet

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"net/http"
	"runtime/debug"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf16"

	"github.com/coder/websocket"
	"github.com/rs/zerolog/log"
	"github.com/sadensmol/game_gladius/internal/gameplay"
	"github.com/sadensmol/game_gladius/internal/meet/meetv2"
	"google.golang.org/protobuf/proto"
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
	NewRoom func() (*gameplay.Runtime, error)
	RoomSize int
	Rooms int
}
type gameplayHandler struct {
	options HandlerOptions
	regs []gameplay.Registration
	err error
	failed bool
	started bool
	closed bool
	ctx context.Context
	cancel context.CancelFunc
	wg sync.WaitGroup
	mu sync.Mutex
	signals map[gameplay.ConnectionID]chan struct{}
}

func coreHandler(now func() time.Time) http.Handler {
	runtime := gameplay.New(now)
	if err := RegisterCore(runtime); err != nil { return unavailableHandler(err, runtime) }
	return HandlerWithOptions(HandlerOptions{Gameplay: runtime, IntentCodecs: CoreIntentCodecs()})
}

func unavailableHandler(err error, runtime *gameplay.Runtime) *gameplayHandler {
	ctx, cancel := context.WithCancel(context.Background())
	return &gameplayHandler{err: err, options: HandlerOptions{Gameplay: runtime}, ctx: ctx, cancel: cancel}
}

func HandlerWithOptions(options HandlerOptions) http.Handler {
	if options.Gameplay == nil && options.NewRoom != nil {
		room, err := options.NewRoom()
		if err != nil { return unavailableHandler(fmt.Errorf("cannot build a room: %w", err), nil) }
		options.Gameplay = room
	}
	if options.Gameplay == nil || options.Now != nil { return unavailableHandler(gameplay.ErrPolicy, options.Gameplay) }
	options.IntentCodecs = slices.Clone(options.IntentCodecs)
	options.OwnerCodecs = slices.Clone(options.OwnerCodecs)
	for index := range options.OwnerCodecs { options.OwnerCodecs[index].EntryArms = slices.Clone(options.OwnerCodecs[index].EntryArms) }
	regs := options.Gameplay.Registrations()
	if len(regs) != len(options.IntentCodecs) { return unavailableHandler(gameplay.ErrPolicy, options.Gameplay) }
	seen := map[gameplay.IntentKind]bool{}
	for _, codec := range options.IntentCodecs {
		if seen[codec.Kind] || codec.Descriptor == nil || codec.MaxPayloadBytes > 256 { return unavailableHandler(gameplay.ErrPolicy, options.Gameplay) }
		seen[codec.Kind] = true
		found := false
		for _, reg := range regs { if reg.Kind == codec.Kind && reg.Domain == codec.Domain && reg.Decode != nil && reg.Apply != nil { found = true } }
		field := (&meetv2.GameplayIntent{}).ProtoReflect().Descriptor().Fields().ByNumber(protoreflect.FieldNumber(codec.Kind))
		if !found || field == nil || field.Message() != codec.Descriptor { return unavailableHandler(gameplay.ErrPolicy, options.Gameplay) }
	}
	stateArms := map[protoreflect.FieldNumber]bool{}
	entryArms := map[protoreflect.FieldNumber]bool{}
	ownerDomains := map[gameplay.DomainID]bool{}
	stateDescriptor := (&meetv2.DomainState{}).ProtoReflect().Descriptor()
	entryDescriptor := (&meetv2.InventorySlot{}).ProtoReflect().Descriptor()
	for _, codec := range options.OwnerCodecs {
		field := stateDescriptor.Fields().ByNumber(codec.StateArm)
		if ownerDomains[codec.Domain] || stateArms[codec.StateArm] || field == nil || field.ContainingOneof() == nil || codec.Encode == nil || codec.Decode == nil || (codec.EncodeEntry == nil) != (codec.DecodeEntry == nil) || (len(codec.EntryArms) == 0) != (codec.EncodeEntry == nil) { return unavailableHandler(gameplay.ErrPolicy, options.Gameplay) }
		if (codec.Domain == gameplay.DomainIDSchool && codec.StateArm != 60) || (codec.Domain == gameplay.DomainIDHydration && codec.StateArm != 70) || (codec.Domain != gameplay.DomainIDSchool && codec.Domain != gameplay.DomainIDHydration) { return unavailableHandler(gameplay.ErrPolicy, options.Gameplay) }
		ownerDomains[codec.Domain], stateArms[codec.StateArm] = true, true
		for _, arm := range codec.EntryArms { field := entryDescriptor.Fields().ByNumber(arm); if entryArms[arm] || field == nil || field.ContainingOneof() == nil || arm != 70 || codec.Domain != gameplay.DomainIDHydration { return unavailableHandler(gameplay.ErrPolicy, options.Gameplay) }; entryArms[arm] = true }
	}
	for _, reg := range regs { if (reg.Domain == gameplay.DomainIDSchool || reg.Domain == gameplay.DomainIDHydration) && !ownerDomains[reg.Domain] { return unavailableHandler(gameplay.ErrPolicy, options.Gameplay) } }
	if err := options.Gameplay.Seal(); err != nil { return unavailableHandler(err, options.Gameplay) }
	ctx, cancel := context.WithCancel(context.Background())
	return &gameplayHandler{options: options, regs: regs, ctx: ctx, cancel: cancel, signals: map[gameplay.ConnectionID]chan struct{}{}}
}

func (h *gameplayHandler) start() bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closed || h.failed || h.ctx.Err() != nil { return false }
	if h.started { return true }
	h.started = true
	h.wg.Add(2)
	go func() {
		defer h.wg.Done()
		if err := h.options.Gameplay.Run(h.ctx); err != nil {
			log.Error().Msg("gameplay clock stopped after an internal error")
			h.mu.Lock(); h.failed = true; h.mu.Unlock()
			h.cancel()
		}
	}()
	go func() {
		defer h.wg.Done()
		for {
			select {
			case <-h.ctx.Done(): return
			case id, ok := <-h.options.Gameplay.Changes():
				if !ok { return }
				h.mu.Lock()
				if signal := h.signals[id]; signal != nil { select { case signal <- struct{}{}: default: } }
				h.mu.Unlock()
			}
		}
	}()
	return true
}

func (h *gameplayHandler) Close() error {
	h.mu.Lock()
	h.closed = true
	h.cancel()
	h.mu.Unlock()
	if h.options.Gameplay != nil {
		if err := h.options.Gameplay.Close(); err != nil { return fmt.Errorf("cannot close gameplay: %w", err) }
	}
	h.wg.Wait()
	return nil
}

type incomingFrame struct { kind websocket.MessageType; bytes []byte; err error }

func (h *gameplayHandler) ServeHTTP(w http.ResponseWriter, request *http.Request) {
	if h.err != nil || !h.start() { http.Error(w, "gameplay unavailable", http.StatusServiceUnavailable); return }
	id, err := h.options.Gameplay.ReserveConnection()
	if err != nil { http.Error(w, "game capacity reached", http.StatusServiceUnavailable); return }
	defer h.options.Gameplay.Disconnect(id)
	conn, err := websocket.Accept(w, request, nil)
	if err != nil { return }
	defer conn.CloseNow()
	conn.SetReadLimit(512)
	ctx, cancel := context.WithCancel(h.ctx)
	defer cancel()
	stop := context.AfterFunc(request.Context(), cancel)
	defer stop()
	signal := make(chan struct{}, 1)
	h.mu.Lock(); h.signals[id] = signal; h.mu.Unlock()
	defer func() { h.mu.Lock(); delete(h.signals, id); h.mu.Unlock() }()
	input := make(chan incomingFrame, 1)
	go func() {
		for {
			kind, bytes, readErr := conn.Read(ctx)
			select { case input <- incomingFrame{kind: kind, bytes: bytes, err: readErr}: case <-ctx.Done(): return }
			if readErr != nil { return }
		}
	}()
	var ownerSequence gameplay.Sequence
	var sessionSequence gameplay.Sequence
	var publicSequence gameplay.Sequence
	var pendingPublic *gameplay.PublicSnapshot
	pendingFives := []gameplay.FiveEvent{}
	publication := time.NewTicker(100 * time.Millisecond)
	defer publication.Stop()
	opened := false
	window := time.Time{}
	count := 0
	messageTimes := []time.Time{}
	openingStarted := h.options.Gameplay.Now()
	write := func(message proto.Message) error {
		bytes, err := proto.Marshal(message)
		if err != nil { return fmt.Errorf("cannot encode gameplay frame: %w", err) }
		if len(bytes) > 4096 { return gameplay.ErrInternal }
		writeCtx, done := context.WithTimeout(ctx, writeTimeout); defer done()
		return conn.Write(writeCtx, websocket.MessageBinary, bytes)
	}
	writeOwner := func(value gameplay.OwnerSnapshot, credential *[32]byte) error {
		message, err := ToWireOwner(value, h.options.OwnerCodecs)
		if err != nil { return fmt.Errorf("cannot map owner: %w", err) }
		if credential != nil { message.ResumeCredential = append([]byte{}, credential[:]...) }
		if err := write(&meetv2.ServerFrame{Version: 2, Payload: &meetv2.ServerFrame_OwnerSnapshot{OwnerSnapshot: message}}); err != nil { return err }
		ownerSequence = value.Sequence
		return nil
	}
	writeSession := func(value gameplay.SessionView) error {
		message, err := ToWireSession(value)
		if err != nil { return fmt.Errorf("cannot map session: %w", err) }
		if err := write(&meetv2.ServerFrame{Version: 2, Payload: &meetv2.ServerFrame_Session{Session: message}}); err != nil { return err }
		sessionSequence = value.Sequence
		return nil
	}
	fail := func(err error) {
		code := websocket.StatusInternalError
		if !errors.Is(err, gameplay.ErrInternal) && errors.Is(err, gameplay.ErrPolicy) { code = websocket.StatusPolicyViolation } else { log.Ctx(ctx).Error().Msg("gameplay connection ended after an internal error") }
		if closeErr := conn.Close(code, "gameplay refused"); closeErr != nil && !errors.Is(closeErr, context.Canceled) { log.Ctx(ctx).Debug().Msg("gameplay close acknowledgement unavailable") }
	}
	defer func() {
		if recovered := recover(); recovered != nil {
			log.Ctx(ctx).Error().Msgf("gameplay panic recovered: %v\n%s", recovered, debug.Stack())
			fail(gameplay.ErrInternal)
		}
	}()
	for {
		select {
		case <-ctx.Done():
			h.mu.Lock(); failed := h.failed; h.mu.Unlock()
			if failed { if err := conn.Close(websocket.StatusInternalError, "gameplay stopped"); err != nil { log.Ctx(ctx).Debug().Msg("gameplay close acknowledgement unavailable") } }
			return
		case <-publication.C:
			if !opened && h.options.Gameplay.Now().Sub(openingStarted) >= 10*time.Second { fail(gameplay.ErrPolicy); return }
			if pendingPublic != nil && pendingPublic.Sequence > publicSequence {
				message, err := ToWirePublic(*pendingPublic)
				if err != nil { fail(err); return }
				if err := write(&meetv2.ServerFrame{Version: 2, Payload: &meetv2.ServerFrame_Players{Players: message}}); err != nil { return }
				publicSequence = pendingPublic.Sequence
			}
			waiting := []gameplay.FiveEvent{}
			for _, event := range pendingFives {
				if event.PublicSequence > publicSequence { waiting = append(waiting, event); continue }
				if pendingPublic == nil || pendingPublic.Entry != event.Entry || pendingPublic.Generation != event.Generation || !slices.ContainsFunc(pendingPublic.Players, func(player gameplay.PublicPlayer) bool { return player.ID == event.From }) { continue }
				if err := write(&meetv2.ServerFrame{Version: 2, Payload: &meetv2.ServerFrame_Five{Five: &meetv2.TakeFive{Entry: uint64(event.Entry), From: event.From, Generation: uint64(event.Generation), PublicSequence: uint64(event.PublicSequence)}}}); err != nil { return }
			}
			pendingFives = waiting
		case <-signal:
			if !opened { continue }
			delivery, err := h.options.Gameplay.Delivery(id)
			if err != nil { fail(err); return }
			if delivery.Session != nil && delivery.Session.Sequence > sessionSequence { if err := writeSession(*delivery.Session); err != nil { return } }
			if delivery.Owner != nil && delivery.Owner.Sequence > ownerSequence { if err := writeOwner(*delivery.Owner, nil); err != nil { fail(err); return } }
			if delivery.Public != nil { pendingPublic = delivery.Public }
			for _, event := range delivery.Fives {
				if len(pendingFives) >= 8 { break }
				pendingFives = append(pendingFives, event)
			}
		case input := <-input:
			if input.err != nil { return }
			if input.kind != websocket.MessageBinary || len(input.bytes) > 512 { fail(gameplay.ErrPolicy); return }
			frame := &meetv2.ClientFrame{}
			if !strictGameplayWire(input.bytes, frame.ProtoReflect().Descriptor(), 0) || proto.Unmarshal(input.bytes, frame) != nil || frame.Version != 2 { fail(gameplay.ErrPolicy); return }
			now := h.options.Gameplay.Now()
			if window.IsZero() || now.Sub(window) >= time.Second { window, count = now, 0 }
			count++
			messageTimes = slices.DeleteFunc(messageTimes, func(at time.Time) bool { return now.Sub(at) >= 5*time.Second })
			lastSecond := 0
			for _, at := range messageTimes { if now.Sub(at) < time.Second { lastSecond++ } }
			if count > 20 || lastSecond >= 20 || len(messageTimes) >= 100 { fail(gameplay.ErrPolicy); return }
			messageTimes = append(messageTimes, now)
			switch value := frame.Payload.(type) {
			case *meetv2.ClientFrame_OpenGame:
				var open gameplay.OpenRequest
				switch body := value.OpenGame.Request.(type) {
				case *meetv2.OpenGame_Create:
					if len(body.Create.StartNonce) != 32 { fail(gameplay.ErrPolicy); return }
					seed, err := ToDomainSeed(body.Create, h.options.OwnerCodecs)
					if err != nil {
						status := meetv2.OpenStatus_OPEN_STATUS_INVALID_SEED
						if errors.Is(err, gameplay.ErrNotReady) { status = meetv2.OpenStatus_OPEN_STATUS_NOT_READY } else if !errors.Is(err, gameplay.ErrInvalidSeed) { fail(err); return }
						if err := write(&meetv2.ServerFrame{Version: 2, Payload: &meetv2.ServerFrame_OpenResult{OpenResult: &meetv2.OpenResult{Status: status}}}); err != nil { return }
						continue
					}
					request := gameplay.CreateRequest{Seed: seed}; copy(request.StartNonce[:], body.Create.StartNonce); open = request
				case *meetv2.OpenGame_Resume:
					if len(body.Resume.Credential) != 32 || body.Resume.ConfirmedSequence > gameplay.MaxSafeCounter { fail(gameplay.ErrPolicy); return }
					request := gameplay.ResumeRequest{ConfirmedSequence: gameplay.Sequence(body.Resume.ConfirmedSequence)}; copy(request.Credential[:], body.Resume.Credential); open = request
				default: fail(gameplay.ErrPolicy); return
				}
				reply, err := h.options.Gameplay.Open(id, open)
				if err != nil { fail(err); return }
				if reply.Session != nil { if err := writeSession(*reply.Session); err != nil { return } }
				if reply.Owner != nil { if err := writeOwner(*reply.Owner, reply.Credential); err != nil { fail(err); return }; opened = true }
				if err := write(&meetv2.ServerFrame{Version: 2, Payload: &meetv2.ServerFrame_OpenResult{OpenResult: &meetv2.OpenResult{Status: meetv2.OpenStatus(reply.Result.Status), Generation: uint64(reply.Result.Generation), OwnerSequence: uint64(reply.Result.OwnerSequence)}}}); err != nil { return }
			case *meetv2.ClientFrame_Intent:
				if !opened { fail(gameplay.ErrPolicy); return }
				envelope, err := ToDomainIntent(value.Intent, h.options.IntentCodecs, h.regs)
				if errors.Is(err, gameplay.ErrNotReady) {
					field := value.Intent.ProtoReflect().WhichOneof(value.Intent.ProtoReflect().Descriptor().Oneofs().ByName("body"))
					if field == nil { fail(gameplay.ErrPolicy); return }
					bytes, marshalErr := proto.Marshal(value.Intent.ProtoReflect().Get(field).Message().Interface()); if marshalErr != nil { fail(gameplay.ErrInternal); return }
					envelope = gameplay.IntentEnvelope{Generation: gameplay.Generation(value.Intent.Generation), Request: gameplay.Request(value.Intent.Request), Entry: gameplay.Entry(value.Intent.Entry), Body: unavailableIntent{kind: gameplay.IntentKind(field.Number()), Fingerprint: sha256.Sum256(bytes)}}
				} else if err != nil { fail(err); return }
				commit, err := h.options.Gameplay.Submit(id, envelope)
				if err != nil { fail(err); return }
				if err := writeOwner(commit.Owner, nil); err != nil { fail(err); return }
				result, err := ToWireResult(commit.Result); if err != nil { fail(err); return }
				if err := write(&meetv2.ServerFrame{Version: 2, Payload: &meetv2.ServerFrame_IntentResult{IntentResult: result}}); err != nil { return }
			case *meetv2.ClientFrame_OwnerAck:
				if err := h.options.Gameplay.Ack(id, gameplay.Generation(value.OwnerAck.Generation), gameplay.Sequence(value.OwnerAck.Sequence)); err != nil { fail(err); return }
			case *meetv2.ClientFrame_Profile:
				if !opened || value.Profile == nil { fail(gameplay.ErrPolicy); return }
				name, nameErr := parseRosterName(value.Profile.Name)
				if nameErr != nil { fail(nameErr); return }
				if err := h.options.Gameplay.SetRosterName(id, gameplay.Generation(value.Profile.Generation), name); err != nil { fail(err); return }
			case *meetv2.ClientFrame_RosterRequest:
				if !opened || value.RosterRequest == nil { fail(gameplay.ErrPolicy); return }
				page, pageErr := h.options.Gameplay.RosterPage(id, gameplay.Generation(value.RosterRequest.Generation), value.RosterRequest.RequestId, value.RosterRequest.AfterId)
				if pageErr != nil { fail(pageErr); return }
				roster := &meetv2.Roster{RequestId: page.RequestID, Generation: uint64(page.Generation), Players: make([]*meetv2.RosterPlayer, 0, len(page.Players))}
				for _, member := range page.Players {
					roster.Players = append(roster.Players, &meetv2.RosterPlayer{Id: member.ID, Name: member.Name})
				}
				if page.NextAfterID > 0 {
					next := page.NextAfterID
					roster.NextAfterId = &next
				}
				if err := write(&meetv2.ServerFrame{Version: 2, Payload: &meetv2.ServerFrame_Roster{Roster: roster}}); err != nil { return }
			default: fail(gameplay.ErrPolicy); return
			}
		}
	}
}

func parseRosterName(raw string) (string, error) {
	name := strings.TrimFunc(raw, func(r rune) bool { return (unicode.IsSpace(r) && r != '\u0085') || r == '\uFEFF' })
	if name == "" || len(name) > 80 || len(utf16.Encode([]rune(name))) > 20 { return "", gameplay.ErrPolicy }
	return name, nil
}

type unavailableIntent struct { kind gameplay.IntentKind; Fingerprint [32]byte }
func (i unavailableIntent) Kind() gameplay.IntentKind { return i.kind }

func RegisterCore(runtime *gameplay.Runtime) error {
	if runtime == nil { return gameplay.ErrPolicy }
	for _, codec := range CoreIntentCodecs() {
		kind := codec.Kind
		if err := runtime.Register(gameplay.Registration{Domain: gameplay.DomainIDCore, Kind: kind, Decode: func(bytes []byte) (gameplay.Intent, error) { return decodeCore(kind, bytes) }, Apply: gameplay.ApplyCore}); err != nil { return fmt.Errorf("cannot register core intent: %w", err) }
	}
	for _, source := range append(gameplay.CoreSources(), gameplay.RestaurantSources()...) {
		if err := runtime.RegisterSource(source); err != nil { return fmt.Errorf("cannot register core source: %w", err) }
	}
	return nil
}
func CoreIntentCodecs() []IntentCodec {
	limits := []struct { kind gameplay.IntentKind; size uint32 }{{10, 5}, {11, 0}, {12, 26}, {13, 2}, {14, 0}, {15, 2}, {16, 2}, {17, 0}, {18, 0}, {19, 96}, {40, 42}, {41, 9}, {42, 4}, {43, 4}, {44, 4}, {45, 11}}
	result := make([]IntentCodec, 0, len(limits))
	fields := (&meetv2.GameplayIntent{}).ProtoReflect().Descriptor().Fields()
	for _, limit := range limits { result = append(result, IntentCodec{Domain: gameplay.DomainIDCore, Kind: limit.kind, Descriptor: fields.ByNumber(protoreflect.FieldNumber(limit.kind)).Message(), MaxPayloadBytes: limit.size}) }
	return result
}
