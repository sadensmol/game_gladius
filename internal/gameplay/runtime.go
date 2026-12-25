package gameplay

import (
	"cmp"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"slices"
	"sync"
	"time"
)

type runtimeClock struct { now func() time.Time; ticker *time.Ticker }
func (c *runtimeClock) Now() time.Time { return c.now() }
func (c *runtimeClock) Ticks() <-chan time.Time { return c.ticker.C }

type attachment struct { game *gameRecord; openHash [32]byte; result OpenResult; capability [32]byte }
type gameRecord struct {
	id OwnerID
	state OwnerSnapshot
	places map[RoomID]Place
	connection ConnectionID
	detached time.Time
	credential [32]byte
	nonce [32]byte
	seed [32]byte
	created time.Time
	lease time.Time
	lastEnvelope [32]byte
	lastResult IntentResult
	destination *Place
	publicID uint64
	rosterName string
	preSeat float64
	lastFive time.Time
	lastFiveReceived time.Time
	lastCombatReceived combatRelease
	fives []FiveEvent
	transitionDuration uint32
	liftJourney *liftJourney
	fault error
}

type Runtime struct {
	mu sync.Mutex
	clock IClock
	ownedClock *runtimeClock
	regs map[IntentKind]Registration
	targets map[targetKey]TargetRegistration
	sources map[SourceID]SourceRegistration
	domains map[DomainID]DomainRegistration
	clubPolicy *ClubPolicyRegistration
	world IWorld
	requirements Requirements
	sealed bool
	ready bool
	closed bool
	running bool
	connections map[ConnectionID]*attachment
	games map[OwnerID]*gameRecord
	nextConnection ConnectionID
	changes chan ConnectionID
	done chan struct{}
	pending map[ConnectionID]bool
	last time.Time
	subMS time.Duration
	unnotified bool
	calendar float64
	epoch string
	instances map[PlaceID]*worldInstance
	lifts map[Station]*liftRecord
	publicRevision Sequence
	nextPublicID uint64
	nextCombatID uint64
	initErr error
	hold time.Duration
}

type targetKey struct { room RoomID; id TargetID }

func New(now func() time.Time) *Runtime {
	if now == nil { now = time.Now }
	clock := &runtimeClock{now: now, ticker: time.NewTicker(50 * time.Millisecond)}
	runtime := NewWithClock(clock)
	runtime.ownedClock = clock
	return runtime
}

func NewWithClock(clock IClock) *Runtime {
	r := &Runtime{clock: clock, regs: map[IntentKind]Registration{}, targets: map[targetKey]TargetRegistration{},
		sources: map[SourceID]SourceRegistration{}, domains: map[DomainID]DomainRegistration{},
		connections: map[ConnectionID]*attachment{}, games: map[OwnerID]*gameRecord{},
		changes: make(chan ConnectionID, 100), done: make(chan struct{}), pending: map[ConnectionID]bool{}, instances: map[PlaceID]*worldInstance{}, lifts: map[Station]*liftRecord{}}
	if clock == nil { r.initErr = ErrInternal; return r }
	r.last = clock.Now()
	r.epoch, r.initErr = randomID()
	return r
}

func randomID() (string, error) {
	var bytes [16]byte
	if _, err := rand.Read(bytes[:]); err != nil { return "", fmt.Errorf("cannot issue game identity: %w", err) }
	return hex.EncodeToString(bytes[:]), nil
}

func (r *Runtime) Register(reg Registration) error {
	r.mu.Lock(); defer r.mu.Unlock()
	if r.sealed || reg.Kind == 0 || reg.Domain == "" || reg.Decode == nil || reg.Apply == nil { return ErrPolicy }
	if _, exists := r.regs[reg.Kind]; exists { return ErrPolicy }
	r.regs[reg.Kind] = reg
	return nil
}
func (r *Runtime) RegisterTarget(reg TargetRegistration) error {
	r.mu.Lock(); defer r.mu.Unlock()
	if r.sealed || !validIdentifier(reg.ID.String(), 24) || !validIdentifier(reg.Room.String(), 32) || reg.Domain == "" || reg.Apply == nil { return ErrPolicy }
	key := targetKey{room: reg.Room, id: reg.ID}
	if _, exists := r.targets[key]; exists { return ErrPolicy }
	reg.Operations = slices.Clone(reg.Operations)
	r.targets[key] = reg
	return nil
}
func (r *Runtime) RegisterSource(reg SourceRegistration) error {
	r.mu.Lock(); defer r.mu.Unlock()
	if r.sealed || !validIdentifier(reg.ID.String(), 40) || !validIdentifier(reg.Item.String(), 16) || reg.Domain == "" || reg.Create == nil || reg.Validate == nil || (reg.Policy != SourcePolicyExclusive && reg.Policy != SourcePolicyPortion) { return ErrPolicy }
	if _, exists := r.sources[reg.ID]; exists { return ErrPolicy }
	if reg.ID == "kitchen.fridge.waterBottle" && (reg.Domain != DomainIDHydration || !reg.Returnable || reg.AfterTake == nil || reg.BeforeReturn == nil || reg.RestoreReturned == nil) { return ErrPolicy }
	if reg.ID == "varketiliShop.water" && (reg.Domain != DomainIDHydration || reg.Item != "waterBottle" || reg.Policy != SourcePolicyExclusive || reg.Returnable) { return ErrPolicy }
	r.sources[reg.ID] = reg
	return nil
}
func (r *Runtime) RegisterDomain(reg DomainRegistration) error {
	r.mu.Lock(); defer r.mu.Unlock()
	if r.sealed || reg.ID == "" || (reg.ID == DomainIDHydration && (reg.Validate == nil || reg.ValidateOwner == nil || reg.Initialize == nil || reg.Advance == nil)) { return ErrPolicy }
	if _, exists := r.domains[reg.ID]; exists { return ErrPolicy }
	if reg.ID == DomainIDShop && reg.Gate == nil { return ErrPolicy }
	r.domains[reg.ID] = reg
	return nil
}
func (r *Runtime) RegisterClubPolicy(reg ClubPolicyRegistration) error {
	r.mu.Lock(); defer r.mu.Unlock()
	if r.sealed || r.clubPolicy != nil || reg.Domain != DomainIDHydration || reg.Allow == nil || reg.Busy == nil || reg.Resting == nil { return ErrPolicy }
	r.clubPolicy = &reg
	return nil
}
func (r *Runtime) SetWorld(world IWorld) error {
	r.mu.Lock(); defer r.mu.Unlock()
	if r.sealed || r.world != nil || world == nil { return ErrPolicy }
	r.world = world
	return nil
}
// HoldDetached keeps a game detached less than hold ago from eviction by a new game.
func (r *Runtime) HoldDetached(hold time.Duration) error {
	r.mu.Lock(); defer r.mu.Unlock()
	if r.sealed || hold < 0 { return ErrPolicy }
	r.hold = hold
	return nil
}
func (r *Runtime) Require(req Requirements) error {
	r.mu.Lock(); defer r.mu.Unlock()
	if r.sealed { return ErrPolicy }
	r.requirements = req
	r.requirements.Domains = slices.Clone(req.Domains)
	r.requirements.Intents = slices.Clone(req.Intents)
	r.requirements.Sources = slices.Clone(req.Sources)
	if req.ShopWorld != nil {
		copy := *req.ShopWorld
		copy.Interior.Targets = slices.Clone(copy.Interior.Targets)
		copy.Interior.SeatAnchors = slices.Clone(copy.Interior.SeatAnchors)
		copy.Interior.NpcPrototypes = slices.Clone(copy.Interior.NpcPrototypes)
		copy.Interior.PrivateOwner = copyValue(copy.Interior.PrivateOwner)
		copy.Interior.Train = copyValue(copy.Interior.Train)
		copy.Interior.Lift = copyValue(copy.Interior.Lift)
		r.requirements.ShopWorld = &copy
	}
	return nil
}
func (r *Runtime) Seal() error {
	r.mu.Lock(); defer r.mu.Unlock()
	if r.closed || r.initErr != nil { return ErrInternal }
	if r.sealed { return nil }
	r.ready = true
	if r.requirements.PublicWorld && r.world == nil { r.ready = false }
	for _, kind := range r.requirements.Intents { if _, ok := r.regs[kind]; !ok { r.ready = false } }
	for _, domain := range r.requirements.Domains {
		if domain == DomainIDCore { continue }
		if domain == DomainIDTransport { if r.world == nil { r.ready = false }; continue }
		if _, ok := r.domains[domain]; !ok { r.ready = false }
	}
	for _, source := range r.requirements.Sources { if _, ok := r.sources[source]; !ok { r.ready = false } }
	shop := slices.Contains(r.requirements.Domains, DomainIDShop) || slices.Contains(r.requirements.Intents, IntentKindShopBuy) || slices.Contains(r.requirements.Intents, IntentKindShopReturn)
	if shop && (r.requirements.ShopWorld == nil || r.world == nil) { r.ready = false }
	if r.requirements.ShopWorld != nil {
		if err := r.validateShopWorld(*r.requirements.ShopWorld); err != nil { return fmt.Errorf("cannot seal shop world: %w", err) }
	}
	r.sealed = true
	return nil
}
func (r *Runtime) Registrations() []Registration {
	r.mu.Lock(); defer r.mu.Unlock()
	regs := make([]Registration, 0, len(r.regs))
	for _, reg := range r.regs { regs = append(regs, reg) }
	slices.SortFunc(regs, func(a, b Registration) int { if a.Kind < b.Kind { return -1 }; if a.Kind > b.Kind { return 1 }; return 0 })
	return regs
}
func (r *Runtime) Run(ctx context.Context) error {
	r.mu.Lock()
	if r.running || !r.sealed || r.closed { r.mu.Unlock(); return ErrInternal }
	r.running = true
	r.mu.Unlock()
	for {
		select {
		case <-ctx.Done(): return nil
		case <-r.done: return nil
		case _, ok := <-r.clock.Ticks():
			if !ok { return nil }
			r.mu.Lock()
			if r.closed { r.mu.Unlock(); return nil }
			err := r.advanceLocked(r.clock.Now(), true)
			r.mu.Unlock()
			if err != nil { return fmt.Errorf("cannot advance gameplay: %w", err) }
		}
	}
}
func (r *Runtime) Close() error {
	r.mu.Lock(); defer r.mu.Unlock()
	if r.closed { return nil }
	r.closed = true
	close(r.done)
	if r.ownedClock != nil { r.ownedClock.ticker.Stop() }
	close(r.changes)
	return nil
}
func (r *Runtime) ReserveConnection() (ConnectionID, error) {
	r.mu.Lock(); defer r.mu.Unlock()
	if r.closed || len(r.connections) >= 100 || uint64(r.nextConnection) >= MaxSafeCounter { return 0, ErrNotReady }
	r.nextConnection++
	r.connections[r.nextConnection] = &attachment{}
	return r.nextConnection, nil
}
// Knows reports whether a game of this runtime answers the request: the game of a resume credential, or of a repeated start.
func (r *Runtime) Knows(request OpenRequest) bool {
	r.mu.Lock(); defer r.mu.Unlock()
	return r.knownLocked(request) != nil
}

// Attached reports whether the game that answers the request has a live connection now.
func (r *Runtime) Attached(request OpenRequest) bool {
	r.mu.Lock(); defer r.mu.Unlock()
	game := r.knownLocked(request)
	return game != nil && game.connection != 0
}

// Owns reports whether the connection still holds the game it opened.
func (r *Runtime) Owns(connection ConnectionID) bool {
	r.mu.Lock(); defer r.mu.Unlock()
	attached := r.connections[connection]
	return attached != nil && attached.game != nil && attached.game.connection == connection
}

func (r *Runtime) knownLocked(request OpenRequest) *gameRecord {
	switch value := request.(type) {
	case CreateRequest:
		nonce := sha256.Sum256(value.StartNonce[:])
		for _, game := range r.games { if game.nonce == nonce { return game } }
	case ResumeRequest:
		credential := sha256.Sum256(value.Credential[:])
		for _, game := range r.games { if game.credential == credential { return game } }
	}
	return nil
}

// Seats counts the connected games, and apart from them the games detached less than hold ago.
func (r *Runtime) Seats(hold time.Duration) (connected int, held int) {
	r.mu.Lock(); defer r.mu.Unlock()
	now := r.clock.Now()
	for _, game := range r.games {
		if game.connection != 0 { connected++ } else if !game.detached.IsZero() && now.Sub(game.detached) < hold { held++ }
	}
	return connected, held
}

func (r *Runtime) Disconnect(connection ConnectionID) {
	r.mu.Lock(); defer r.mu.Unlock()
	attached := r.connections[connection]
	if attached == nil { return }
	if !r.closed {
		if err := r.advanceLocked(r.clock.Now(), true); err != nil { r.initErr = err }
	}
	delete(r.connections, connection)
	delete(r.pending, connection)
	if game := attached.game; game != nil && game.connection == connection {
		candidate := cloneOwner(game.state)
		tx := &Transaction{runtime: r, game: game, state: &candidate, domain: DomainIDCore}
		tx.cancelCombat()
		before := tx.Owner()
		tx.lifecycle(LifecycleKindDetached, &before, tx.World().Calendar)
		if err := tx.finish(); err != nil { game.fault = candidateFailure{cause: err} } else if err := tx.validateCombatOthers(); err != nil { game.fault = candidateFailure{cause: err} } else { game.state = candidate; tx.commitCombatOthers() }
		r.releaseSeatLocked(game)
		if game.state.Actor.Seat != nil { game.state.Actor.WorldX = game.preSeat; game.state.Actor.Seat = nil; game.state.Actor.Pose = PoseStand }
		game.connection = 0
		game.rosterName = ""
		game.detached = r.last
		game.state.Actor.Direction = DirectionStill
		game.state.Actor.Running = false
		game.lease = time.Time{}
		game.state.Sequence++
		for _, active := range r.games { if active.connection != 0 { active.state.Sequence++ } }
		if r.activeLocked() == 0 { r.epoch = "" }
	}
	r.wakeAllLocked()
}

func (r *Runtime) Open(connection ConnectionID, request OpenRequest) (OpenReply, error) {
	r.mu.Lock(); defer r.mu.Unlock()
	attached := r.connections[connection]
	if attached == nil || r.closed || !r.sealed { return OpenReply{}, ErrPolicy }
	if err := r.advanceLocked(r.clock.Now(), true); err != nil { return OpenReply{}, fmt.Errorf("cannot settle open: %w", err) }
	if !r.ready { return OpenReply{Result: OpenResult{Status: OpenStatusNotReady}}, nil }
	switch request.(type) { case CreateRequest, ResumeRequest: default: return OpenReply{}, ErrPolicy }
	requestBytes, requestErr := json.Marshal(struct { Kind OpenKind; Request OpenRequest }{Kind: request.OpenKind(), Request: request})
	if requestErr != nil { return OpenReply{}, fmt.Errorf("cannot compare open request: %w", requestErr) }
	requestHash := sha256.Sum256(requestBytes)
	if attached.game != nil {
		if attached.openHash != requestHash || attached.game.connection != connection { return OpenReply{}, ErrPolicy }
		state := cloneOwner(attached.game.state)
		session := r.sessionLocked(attached.game)
		capability := attached.capability
		return OpenReply{Result: attached.result, Owner: &state, Session: &session, Credential: &capability}, nil
	}
	var game *gameRecord
	status := OpenStatusCreated
	created := false
	calendar := r.calendar
	switch value := request.(type) {
	case CreateRequest:
		const maxCreateSoloTimeMS = 1e12
		if err := ValidateProfile(value.Seed.Profile); err != nil { return OpenReply{}, fmt.Errorf("cannot validate profile: %w", err) }
		if !finite(value.Seed.SoloTimeMS) || value.Seed.SoloTimeMS < 480000 || value.Seed.SoloTimeMS > maxCreateSoloTimeMS || value.StartNonce == ([32]byte{}) { return OpenReply{}, ErrPolicy }
		if err := r.validateInventory(value.Seed.Inventory); err != nil {
			if err == ErrNotReady { return OpenReply{Result: OpenResult{Status: OpenStatusNotReady}}, nil }
			return OpenReply{Result: OpenResult{Status: OpenStatusInvalidSeed}}, nil
		}
		if len(value.Seed.ReturnedSources) > 1 { return OpenReply{Result: OpenResult{Status: OpenStatusInvalidSeed}}, nil }
		for _, returned := range value.Seed.ReturnedSources {
			if returned.Item != "waterBottle" || returned.SourceID == nil || *returned.SourceID != "kitchen.fridge.waterBottle" || returned.Details == nil { return OpenReply{Result: OpenResult{Status: OpenStatusInvalidSeed}}, nil }
			for _, held := range value.Seed.Inventory.Slots { if held != nil && held.SourceID != nil && *held.SourceID == *returned.SourceID { return OpenReply{Result: OpenResult{Status: OpenStatusInvalidSeed}}, nil } }
			reg, ok := r.sources[*returned.SourceID]
			if !ok { return OpenReply{Result: OpenResult{Status: OpenStatusNotReady}}, nil }
			if err := reg.Validate(returned); err != nil { return OpenReply{Result: OpenResult{Status: OpenStatusInvalidSeed}}, nil }
		}
		seed, seedErr := json.Marshal(value.Seed)
		if seedErr != nil { return OpenReply{}, fmt.Errorf("cannot canonicalize seed: %w", seedErr) }
		nonceHash, seedHash := sha256.Sum256(value.StartNonce[:]), sha256.Sum256(seed)
		for _, known := range r.games {
			if known.nonce == nonceHash {
				if known.seed != seedHash { return OpenReply{}, ErrPolicy }
				if r.last.Sub(known.created) > 30*time.Second { return OpenReply{Result: OpenResult{Status: OpenStatusExpired}}, nil }
				game = known
				break
			}
		}
		if attached.game != nil && game != attached.game { return OpenReply{}, ErrPolicy }
		if game == nil {
			created = true
			if len(r.games) >= 100 {
				var oldestID OwnerID
				var oldestTime time.Time
				for id, known := range r.games {
					if known.connection != 0 || r.last.Sub(known.detached) < r.hold { continue }
					if oldestID == "" || known.detached.Before(oldestTime) {
						oldestID = id
						oldestTime = known.detached
					}
				}
				if oldestID == "" { return OpenReply{Result: OpenResult{Status: OpenStatusFull}}, nil }
				delete(r.games, oldestID)
			}
			id, idErr := randomID(); if idErr != nil { return OpenReply{}, idErr }
			game = &gameRecord{id: OwnerID(id), places: map[RoomID]Place{}, nonce: nonceHash, seed: seedHash, created: r.last}
			for _, room := range []RoomID{"bedroom", "toilet", "hall", "kitchen"} {
				private, privateErr := randomID(); if privateErr != nil { return OpenReply{}, privateErr }
				game.places[room] = privatePlace(room, PlaceID(fmt.Sprintf("pr-%s", private)), game.id, value.Seed.Profile)
			}
			place := game.places["bedroom"]
			if r.activeLocked() == 0 { calendar = value.Seed.SoloTimeMS }
			game.state = OwnerSnapshot{Sequence: 1, GameTimeMS: calendar, Profile: value.Seed.Profile, Inventory: value.Seed.Inventory,
				Actor: ActorState{WorldX: 465, FloorY: 580, Pose: PoseStand}, Place: projectPlace(place),
				Core: CoreState{Rest: RestState{Kind: RestKindNone}, Restaurant: RestaurantState{Step: RestaurantStepNone}, Club: ClubState{Phase: ClubPhaseIdle, Practice: PracticeState{Phase: PracticePhaseIdle}}}}
			game.state = cloneOwner(game.state)
			tx := &Transaction{runtime: r, game: game, state: &game.state}
			domainIDs := make([]DomainID, 0, len(r.domains))
			for id := range r.domains { domainIDs = append(domainIDs, id) }
			slices.Sort(domainIDs)
			for _, domainID := range domainIDs {
				reg := r.domains[domainID]
				tx.domain = reg.ID
				if reg.Initialize != nil {
					state, initErr := reg.Initialize(tx.Owner()); if initErr != nil { return OpenReply{}, fmt.Errorf("cannot initialize domain: %w", initErr) }
					if decision := tx.SetDomain(state); !decision.Applied { return OpenReply{}, ErrInternal }
				}
			}
			for _, entry := range value.Seed.ReturnedSources {
				if entry.SourceID == nil { return OpenReply{Result: OpenResult{Status: OpenStatusInvalidSeed}}, nil }
				reg, ok := r.sources[*entry.SourceID]
				if !ok || reg.RestoreReturned == nil { return OpenReply{Result: OpenResult{Status: OpenStatusNotReady}}, nil }
				tx.domain = reg.Domain
				if restoreErr := reg.RestoreReturned(tx, entry); restoreErr != nil { return OpenReply{}, fmt.Errorf("cannot restore returned source: %w", restoreErr) }
			}
			tx.lifecycle(LifecycleKindCreated, nil, WorldTime{})
			if err := tx.finish(); err != nil { return OpenReply{}, candidateFailure{cause: err} }
		}
	case ResumeRequest:
		status = OpenStatusResumed
		hash := sha256.Sum256(value.Credential[:])
		for _, known := range r.games { if known.credential == hash { game = known; break } }
		if game == nil { return OpenReply{Result: OpenResult{Status: OpenStatusExpired}}, nil }
		if value.ConfirmedSequence > game.state.Sequence { return OpenReply{}, ErrPolicy }
		if r.activeLocked() == 0 { calendar = game.state.GameTimeMS }
	default: return OpenReply{}, ErrPolicy
	}
	var credential [32]byte
	if game.fault != nil { return OpenReply{}, game.fault }
	if _, err := rand.Read(credential[:]); err != nil { return OpenReply{}, fmt.Errorf("cannot issue recovery credential: %w", err) }
	if game.connection != connection && game.state.Generation >= Generation(MaxSafeCounter) { return OpenReply{}, ErrInternal }
	epoch := r.epoch
	if epoch == "" { value, err := randomID(); if err != nil { return OpenReply{}, err }; epoch = value }
	candidate := cloneOwner(game.state)
	candidate.GameTimeMS = calendar
	if !created && game.connection != connection {
		tx := &Transaction{runtime: r, game: game, state: &candidate, domain: DomainIDCore}
		tx.cancelCombat()
		before := tx.viewOf(game.state)
		tx.lifecycle(LifecycleKindAttached, &before, WorldTime{GameTimeMS: game.state.GameTimeMS, Shared: r.activeLocked() >= 2})
		if err := tx.finish(); err != nil { return OpenReply{}, candidateFailure{cause: err} }
		if err := tx.validateCombatOthers(); err != nil { return OpenReply{}, candidateFailure{cause: err} }
		tx.commitCombatOthers()
	}
	game.state = candidate
	if game.connection != connection {
		if previous := r.connections[game.connection]; previous != nil { previous.game = nil }
		game.state.Generation++
		game.state.AppliedRequest = 0
		game.lastEnvelope = [32]byte{}
		game.lastResult = IntentResult{}
		game.state.Sequence++
	}
	game.credential = sha256.Sum256(credential[:])
	game.connection = connection
	game.detached = time.Time{}
	game.state.Actor.Direction = DirectionStill
	game.state.Actor.Running = false
	game.lease = time.Time{}
	r.calendar = calendar
	r.epoch = epoch
	game.state.GameTimeMS = calendar
	if game.publicID == 0 { r.nextPublicID++; game.publicID = r.nextPublicID }
	r.games[game.id] = game
	attached.game = game
	if r.activeLocked() >= 2 { for _, active := range r.games { active.state.Core.Rest.Sleep = nil } }
	for _, active := range r.games { active.state.Sequence++ }
	r.wakeAllLocked()
	state := cloneOwner(game.state)
	session := r.sessionLocked(game)
	result := OpenResult{Status: status, Generation: state.Generation, OwnerSequence: state.Sequence}
	attached.openHash, attached.result, attached.capability = requestHash, result, credential
	return OpenReply{Result: result, Owner: &state, Session: &session, Credential: &credential}, nil
}

func (r *Runtime) Submit(connection ConnectionID, envelope IntentEnvelope) (Commit, error) {
	r.mu.Lock(); defer r.mu.Unlock()
	attached := r.connections[connection]
	if attached == nil || attached.game == nil || attached.game.connection != connection || envelope.Body == nil { return Commit{}, ErrPolicy }
	if err := r.advanceLocked(r.clock.Now(), true); err != nil { return Commit{}, fmt.Errorf("cannot settle request: %w", err) }
	game := attached.game
	if game.fault != nil { return Commit{}, game.fault }
	if envelope.Generation != game.state.Generation || envelope.Request == 0 || uint64(envelope.Request) > MaxSafeCounter || uint64(envelope.Entry) > MaxSafeCounter { return Commit{}, ErrPolicy }
	if err := validateCoreIntent(envelope.Body); err != nil { return Commit{}, fmt.Errorf("cannot validate intent: %w", err) }
	bytes, marshalErr := json.Marshal(struct { Envelope IntentEnvelope; Kind IntentKind }{Envelope: envelope, Kind: envelope.Body.Kind()})
	if marshalErr != nil { return Commit{}, fmt.Errorf("cannot compare request: %w", marshalErr) }
	hash := sha256.Sum256(bytes)
	if envelope.Request == game.state.AppliedRequest {
		if hash != game.lastEnvelope { return Commit{}, ErrPolicy }
		result := game.lastResult
		result.Refusal = copyValue(result.Refusal)
		return Commit{Result: result, Owner: cloneOwner(game.state)}, nil
	}
	if envelope.Request != game.state.AppliedRequest+1 || envelope.Entry != game.state.Entry {
		refusal := RefusalStale
		return Commit{Result: IntentResult{Generation: game.state.Generation, Request: envelope.Request, Status: IntentStatusResync, Refusal: &refusal, OwnerSequence: game.state.Sequence}, Owner: cloneOwner(game.state)}, nil
	}
	if uint64(game.state.Sequence) >= MaxSafeCounter { return Commit{}, ErrInternal }
	candidate := cloneOwner(game.state)
	tx := &Transaction{runtime: r, game: game, state: &candidate, domain: DomainIDCore, lease: game.lease}
	decision := Decision{Refusal: RefusalNotReady}
	status := IntentStatusUnsupported
	if reg, exists := r.regs[envelope.Body.Kind()]; exists {
		tx.domain = reg.Domain
		if refusal := tx.gate(envelope.Body); refusal != RefusalNone { decision = Decision{Refusal: refusal} } else { decision = reg.Apply(tx, envelope.Body) }
		if decision.Refusal > RefusalStale || (decision.Applied && decision.Refusal != RefusalNone) { return Commit{}, ErrInternal }
		status = IntentStatusRefused
		if decision.Applied {
			if err := tx.finish(); err != nil { return Commit{}, candidateFailure{cause: err} }
			if err := tx.validateCombatOthers(); err != nil { return Commit{}, candidateFailure{cause: err} }
			status = IntentStatusApplied
		}
	}
	if tx.err != nil { return Commit{}, candidateFailure{cause: tx.err} }
	if decision.Applied {
		tx.commitCombatOthers()
		if tx.combatID != 0 {
			r.nextCombatID = tx.combatID
			if tx.combatTarget != nil { tx.combatTarget.lastCombatReceived = combatRelease{exchange: tx.combatID} }
		}
		if tx.releaseSeat { r.releaseSeatLocked(game) }
		game.state = candidate; game.lease = tx.lease
		if tx.calendarJump != nil { r.calendar = *tx.calendarJump }
		if tx.destination != nil { game.destination = tx.destination }
		if tx.transitionDuration != 0 { game.transitionDuration = tx.transitionDuration }
		if tx.liftJourney != nil { game.liftJourney = tx.liftJourney }
		if tx.privatePlaces != nil { game.places = tx.privatePlaces }
		if tx.instance != nil { if _, exists := r.instances[tx.instance.place.ID]; !exists { r.instances[tx.instance.place.ID] = tx.instance } }
		if tx.liftCmd != nil { r.applyLiftLocked(*tx.liftCmd) }
		if tx.preSeat != nil { game.preSeat = *tx.preSeat }
		if tx.claimSeat != nil {
			instance := r.instances[game.state.Place.Instance]
			for index := range instance.seats { if instance.seats[index].Seat == *tx.claimSeat { instance.seats[index].Occupant = OccupantKindPlayer; instance.seats[index].PublicPlayerID = copyValue(&game.publicID) } }
		}
	}
	game.state.AppliedRequest = envelope.Request
	if tx.liftCmd != nil {
		for _, other := range r.games {
			if inst := r.instances[other.state.Place.Instance]; inst != nil && inst.place.Lift != nil && inst.place.Lift.Station == tx.liftCmd.station {
				r.syncPublicPlaceLocked(&other.state.Place, other.state.GameTimeMS)
				if other != game { other.state.Sequence++ }
			}
		}
	}
	if instance := r.instances[game.state.Place.Instance]; instance != nil {
		for _, other := range r.games {
			if other.state.Place.Instance == game.state.Place.Instance {
				r.syncPublicPlaceLocked(&other.state.Place, other.state.GameTimeMS)
				if other != game { other.state.Sequence++ }
			}
		}
	}
	game.state.Sequence++
	result := IntentResult{Generation: game.state.Generation, Request: envelope.Request, Status: status, OwnerSequence: game.state.Sequence}
	if !decision.Applied { refusal := decision.Refusal; if refusal == RefusalNone { refusal = RefusalBlocked }; result.Refusal = &refusal }
	game.lastEnvelope, game.lastResult = hash, result
	game.lastResult.Refusal = copyValue(result.Refusal)
	r.wakeAllLocked()
	if tx.fiveTarget != nil {
		other := tx.fiveTarget
		other.state.Actor.Pose, other.state.Actor.JumpMS = PoseJump, 1
		other.state.Sequence++
		game.lastFive = r.last
		other.lastFiveReceived = r.last
		game.fives = append(game.fives, FiveEvent{Entry: game.state.Entry, Generation: game.state.Generation, From: other.publicID, PublicSequence: r.publicRevision})
		other.fives = append(other.fives, FiveEvent{Entry: other.state.Entry, Generation: other.state.Generation, From: game.publicID, PublicSequence: r.publicRevision})
	}
	return Commit{Result: result, Owner: cloneOwner(game.state)}, nil
}

func (r *Runtime) Delivery(connection ConnectionID) (Delivery, error) {
	r.mu.Lock(); defer r.mu.Unlock()
	delete(r.pending, connection)
	attached := r.connections[connection]
	if attached == nil || attached.game == nil || attached.game.connection != connection { return Delivery{}, nil }
	if err := r.advanceLocked(r.clock.Now(), false); err != nil { return Delivery{}, fmt.Errorf("cannot settle delivery: %w", err) }
	if attached.game.fault != nil { return Delivery{}, attached.game.fault }
	state := cloneOwner(attached.game.state)
	r.syncPublicPlaceLocked(&state.Place, state.GameTimeMS)
	session := r.sessionLocked(attached.game)
	public := r.publicLocked(attached.game)
	public.World = nil
	if r.visibleLocked(attached.game) { place := state.Place; public.World = &place }
	events := slices.Clone(attached.game.fives)
	attached.game.fives = nil
	return Delivery{Session: &session, Owner: &state, Public: &public, Fives: events}, nil
}
func (r *Runtime) Ack(connection ConnectionID, generation Generation, sequence Sequence) error {
	r.mu.Lock(); defer r.mu.Unlock()
	attached := r.connections[connection]
	if attached == nil || attached.game == nil || attached.game.connection != connection || attached.game.state.Generation != generation || sequence == 0 || sequence > attached.game.state.Sequence { return ErrPolicy }
	return nil
}
func (r *Runtime) SetRosterName(connection ConnectionID, generation Generation, name string) error {
	r.mu.Lock(); defer r.mu.Unlock()
	attached := r.connections[connection]
	if attached == nil || attached.game == nil || attached.game.connection != connection || attached.game.state.Generation != generation || name == "" || len(name) > 80 { return ErrPolicy }
	attached.game.rosterName = name
	return nil
}
func (r *Runtime) RosterPage(connection ConnectionID, generation Generation, requestID, afterID uint64) (RosterPage, error) {
	r.mu.Lock(); defer r.mu.Unlock()
	attached := r.connections[connection]
	if attached == nil || attached.game == nil || attached.game.connection != connection || attached.game.state.Generation != generation || requestID == 0 || requestID > MaxSafeCounter || afterID > MaxSafeCounter { return RosterPage{}, ErrPolicy }
	members := make([]*gameRecord, 0, len(r.games))
	for _, game := range r.games {
		if game.connection != 0 && game.publicID > afterID { members = append(members, game) }
	}
	slices.SortFunc(members, func(a, b *gameRecord) int { return cmp.Compare(a.publicID, b.publicID) })
	limit := min(20, len(members))
	players := make([]RosterEntry, 0, limit)
	for _, member := range members[:limit] {
		players = append(players, RosterEntry{ID: member.publicID, Name: member.rosterName})
	}
	var nextAfter uint64
	if len(members) > 20 { nextAfter = members[19].publicID }
	return RosterPage{Generation: generation, RequestID: requestID, Players: players, NextAfterID: nextAfter}, nil
}
func (r *Runtime) Changes() <-chan ConnectionID { return r.changes }
func (r *Runtime) Now() time.Time { return r.clock.Now() }

func (r *Runtime) activeLocked() int {
	count := 0
	for _, game := range r.games { if game.connection != 0 { count++ } }
	return count
}
func (r *Runtime) sessionLocked(game *gameRecord) SessionView {
	mode := ClockModeSolo
	if r.activeLocked() >= 2 { mode = ClockModeShared }
	return SessionView{Epoch: r.epoch, Sequence: game.state.Sequence, Mode: mode, GameTimeMS: r.calendar, Generation: game.state.Generation}
}
func (r *Runtime) wakeAllLocked() {
	if r.closed { return }
	r.unnotified = false
	r.publicRevision++
	for connection, attached := range r.connections {
		if attached.game == nil || attached.game.connection != connection || r.pending[connection] { continue }
		select { case r.changes <- connection: r.pending[connection] = true; default: }
	}
}
func (r *Runtime) advanceLocked(now time.Time, notify bool) error {
	if now.Before(r.last) { return ErrInternal }
	delta := now.Sub(r.last)
	if delta == 0 {
		if notify && r.unnotified { r.wakeAllLocked() }
		return nil
	}
	totalSubMS := r.subMS + delta
	wholeMS := int64(totalSubMS / time.Millisecond)
	nextSubMS := totalSubMS % time.Millisecond
	msDelta := time.Duration(wholeMS) * time.Millisecond
	calendar := r.calendar
	activeCount := r.activeLocked()
	if activeCount > 0 {
		factor := 1.0 / 3
		var sleep *SleepState
		if activeCount == 1 {
			for _, game := range r.games {
				if game.connection == 0 { continue }
				if game.state.Paused { factor = 0 } else if game.state.Core.Rest.Sleep != nil { sleep = game.state.Core.Rest.Sleep; factor = 360; if sleep.Nap { factor = 60 } } else if game.state.Actor.Seat != nil { factor *= 4 }
			}
		}
		calendar += float64(delta) / float64(time.Millisecond) * factor
		if sleep != nil { calendar = math.Min(calendar, sleep.TargetGameMS) }
	}
	if !finite(calendar) { return ErrInternal }
	if calendar > float64(MaxSafeCounter) {
		const weekMS = 7 * 1440000.0
		calendar = 480000 + math.Mod(calendar-480000, weekMS)
	}
	r.advanceLiftsLocked(uint32(min(wholeMS, int64(604800000))))
	candidates := map[OwnerID]OwnerSnapshot{}
	combatExits := map[uint64]uint32{}
	expired := []OwnerID{}
	for id, game := range r.games {
		if game.connection == 0 && !game.detached.IsZero() && now.Sub(game.detached) >= 5*time.Minute { expired = append(expired, id); continue }
		if game.fault != nil { continue }
		candidate := cloneOwner(game.state)
		candidate.GameTimeMS = calendar
		tx := &Transaction{runtime: r, game: game, state: &candidate, domain: DomainIDCore, lease: game.lease, now: now,
			destination: game.destination, transitionDuration: game.transitionDuration, liftJourney: game.liftJourney}
		if math.Floor(calendar/1440000) > math.Floor(game.state.GameTimeMS/1440000) {
			before := tx.viewOf(game.state)
			tx.lifecycle(LifecycleKindNaturalMidnight, &before, WorldTime{GameTimeMS: game.state.GameTimeMS, Shared: r.activeLocked() >= 2})
			if tx.err != nil { game.fault = candidateFailure{cause: tx.err}; continue }
		}
		active := game.connection != 0 && !candidate.Paused
		if active {
			tx.active = ActiveTime{Real: delta, WorldMS: calendar-r.calendar}
			tx.clubReal = msDelta
			motionSpan := time.Duration(0)
			if game.lease.After(r.last) { motionSpan = min(delta, game.lease.Sub(r.last)) }
			if candidate.Core.Rest.Kind == RestKindNone && candidate.Actor.Seat == nil && candidate.Inventory.Using == nil && candidate.Core.Transition == nil && activeCombat(candidate) == nil {
				speed := walkSpeed(candidate.Profile)
				if candidate.Actor.Running && candidate.Actor.Direction != DirectionStill {
					speed *= 7
				}
				candidate.Actor.WorldX = math.Max(candidate.Place.MinX, math.Min(candidate.Place.MaxX, candidate.Actor.WorldX+float64(candidate.Actor.Direction)*speed*motionSpan.Seconds()))
			}
			if !now.Before(game.lease) {
				candidate.Actor.Direction = DirectionStill
				candidate.Actor.Running = false
			}
			if candidate.Actor.JumpMS > 0 {
				candidate.Actor.JumpMS += uint32(min(wholeMS, int64(1000)))
				if candidate.Actor.JumpMS >= jumpDuration(candidate.Profile) { candidate.Actor.JumpMS = 0; candidate.Actor.Pose = PoseStand }
			}
			domainFailed := false
			for _, domain := range []DomainID{DomainIDHydration, DomainIDSchool} {
				if reg, ok := r.domains[domain]; ok && reg.Advance != nil {
					tx.domain = domain
					if !reg.Advance(tx, msDelta).Applied || tx.err != nil {
						cause := tx.err
						if cause == nil { cause = ErrInternal }
						game.fault = candidateFailure{cause: cause}
						domainFailed = true
						break
					}
				}
			}
			if domainFailed { continue }
			tx.domain = DomainIDCore
			if e := activeCombat(candidate); e != nil && e.Phase == CombatPhaseWindup && candidate.Place.Room == "lift" && candidate.Place.Lift != nil &&
				uint64(wholeMS) >= uint64(candidate.Place.Lift.RemainingMS) && uint64(e.ElapsedMS)+uint64(candidate.Place.Lift.RemainingMS) < 900 {
				if at, exists := combatExits[e.ID]; !exists || candidate.Place.Lift.RemainingMS < at {
					combatExits[e.ID] = candidate.Place.Lift.RemainingMS
				}
			}
			advanceCore(tx, uint32(min(wholeMS, int64(604800000))))
			if policy := r.clubPolicy; policy != nil && candidate.Place.Room == "club" {
				if policy.Resting(tx.Owner()) { candidate.Actor.Pose = PoseSit; candidate.Actor.Seat = nil; candidate.Actor.Direction = DirectionStill } else if candidate.Actor.Pose == PoseSit && candidate.Actor.Seat == nil && candidate.Core.Rest.Kind == RestKindNone { candidate.Actor.Pose = PoseStand }
			}
		}
		if err := tx.finish(); err != nil { game.fault = candidateFailure{cause: err}; continue }
		game.destination, game.transitionDuration = tx.destination, tx.transitionDuration
		if tx.instance != nil {
			if _, exists := r.instances[tx.instance.place.ID]; !exists { r.instances[tx.instance.place.ID] = tx.instance }
		}
		if candidate.Place.Room != "lift" && candidate.Core.Transition == nil { game.liftJourney = nil }
		candidate.Sequence++
		if uint64(candidate.Sequence) > MaxSafeCounter { game.fault = ErrInternal; continue }
		candidates[id] = candidate
	}
	ended := r.advanceCombats(candidates, uint32(min(wholeMS, int64(604800000))), combatExits, now)
	for _, candidate := range candidates { if err := r.validateOwner(candidate); err != nil { return err } }
	for _, id := range ended { r.games[id].lastCombatReceived.ended = now }
	for id, candidate := range candidates {
		r.games[id].state = candidate
		if candidate.Core.Transition == nil { r.games[id].destination = nil; r.games[id].transitionDuration = 0 }
	}
	for _, id := range expired { delete(r.games, id) }
	for id := range r.instances {
		used := false
		for _, game := range r.games { if game.state.Place.Instance == id || (game.state.Core.Transition != nil && game.state.Core.Transition.Destination == id) { used = true; break } }
		if !used { delete(r.instances, id) }
	}
	r.calendar = calendar
	r.last = now
	r.subMS = nextSubMS
	if notify { r.wakeAllLocked() } else { r.unnotified = true }
	return nil
}

func walkSpeed(profile GameplayProfile) float64 {
	vigor := 1.0
	if profile.Age < 18 { vigor = .5 + .5*float64(profile.Age-3)/15 } else if profile.Age > 40 { vigor = 1 - .75*float64(profile.Age-40)/10 }
	if profile.Gender == GenderGirl { vigor *= 1.15 }
	return 240 * vigor
}

func jumpDuration(profile GameplayProfile) uint32 {
	vigor := walkSpeed(GameplayProfile{Gender: GenderBoy, Age: profile.Age}) / 240
	if profile.Gender == GenderGirl { vigor *= .8 }
	return uint32(math.Ceil(60 * math.Sqrt(120*vigor)))
}
