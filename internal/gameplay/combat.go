package gameplay

import (
	"fmt"
	"math"
	"slices"
	"time"
)

// combatReattackWindow gives a released target free ticks to move or act before any attacker can engage it again.
const combatReattackWindow = time.Second

// combatReach is in world units between the middles of two bodies: two adults chest to chest are about 120 apart.
const combatReach = 150

type combatRelease struct {
	exchange uint64
	ended time.Time
}

func (c combatRelease) blocks(now time.Time) bool {
	return !c.ended.IsZero() && now.Sub(c.ended) < combatReattackWindow
}

// where a pair goes after an exchange; standing ends the hold
type CombatNext struct {
	Position CombatPosition
	AttackerTop bool
}

// the moves of a slot for the top or the bottom fighter of a position, most common first
func CombatList(position CombatPosition, top bool, slot CombatSlot) []CombatMove {
	return []CombatMove{}
}

// the attacker's result and the next position; a nil response is unanswered, a defense answers and an attack is reciprocal
func ResolveCombat(position CombatPosition, attack CombatMove, response *CombatMove) (CombatResult, CombatNext) {
	return CombatResultUnspecified, CombatNext{}
}

func (m CombatMove) attacks() bool {
	return (m >= CombatMoveDoubleLeg && m <= CombatMoveBodyLock) || (m >= CombatMoveClosedGuard && m <= CombatMoveCollarChoke)
}

func (m CombatMove) defends() bool {
	return (m >= CombatMoveSprawl && m <= CombatMoveHipEscape) || (m >= CombatMoveTechnicalStandUp && m <= CombatMoveBridge)
}

func combatState(state *OwnerSnapshot) *CombatState {
	if state.Core.Combat == nil {
		state.Core.Combat = &CombatState{Attack: CombatMoveDoubleLeg, Defense: CombatMoveSprawl}
	}
	return state.Core.Combat
}

func activeCombat(state OwnerSnapshot) *CombatExchange {
	if state.Core.Combat == nil { return nil }
	return state.Core.Combat.Active
}

func (t *Transaction) combatEligibility() Refusal {
	s := t.state
	if s.Paused || s.Core.Transition != nil || s.Actor.Seat != nil || s.Actor.Pose != PoseStand ||
		s.Actor.JumpMS != 0 || s.Core.Rest.Kind != RestKindNone || s.Inventory.Using != nil ||
		s.Core.Wash != nil || s.Core.Restaurant.Step == RestaurantStepChoosing ||
		s.Core.Restaurant.Eating != nil || len(s.Activities) != 0 { return RefusalBusy }
	if s.Place.Room == "club" && s.Core.Club.Phase != ClubPhaseIdle && s.Core.Club.Phase != ClubPhaseReady { return RefusalBusy }
	if t.runtime.clubPolicy != nil && t.runtime.clubPolicy.Busy(t.Owner()) { return RefusalBusy }
	for _, reg := range t.runtime.domains {
		if reg.Gate != nil {
			if refusal := reg.Gate(t.Owner(), t.World(), GiveFiveIntent{}); refusal != RefusalNone { return refusal }
		}
	}
	if !s.Actor.EffectiveOutfit().CanFight() { return RefusalBlocked }
	return RefusalNone
}

func (t *Transaction) combatOther(game *gameRecord) *OwnerSnapshot {
	if t.combatOthers == nil { t.combatOthers = map[OwnerID]*OwnerSnapshot{} }
	if state := t.combatOthers[game.id]; state != nil { return state }
	state := cloneOwner(game.state)
	t.combatOthers[game.id] = &state
	return &state
}

func (t *Transaction) cancelCombat() {
	current := activeCombat(*t.state)
	if current == nil || current.Phase != CombatPhaseWindup { return }
	current.Result, current.Phase, current.ElapsedMS = CombatResultCancelled, CombatPhaseRecovery, 1350
	if current.OpponentID == nil { return }
	for _, other := range t.runtime.games {
		if other.publicID != *current.OpponentID { continue }
		active := activeCombat(other.state)
		if active == nil || active.ID != current.ID { continue }
		active = activeCombat(*t.combatOther(other))
		active.Result, active.Phase, active.ElapsedMS = CombatResultCancelled, CombatPhaseRecovery, 1350
	}
}

func (t *Transaction) validateCombatOthers() error {
	for id, state := range t.combatOthers {
		other := t.runtime.games[id]
		if other == nil || uint64(state.Sequence) >= MaxSafeCounter-1 { return ErrInternal }
		tx := &Transaction{runtime: t.runtime, game: other, state: state, domain: DomainIDCore}
		if err := tx.finish(); err != nil { return fmt.Errorf("cannot validate combat participant: %w", err) }
	}
	return nil
}

func (t *Transaction) commitCombatOthers() {
	for id, state := range t.combatOthers {
		other := t.runtime.games[id]
		state.Sequence++
		other.state = *state
		other.lease = time.Time{}
	}
}

func (t *Transaction) combat(intent Intent) Decision {
	switch value := intent.(type) {
	case CombatSelectIntent:
		if t.state.Paused || activeCombat(*t.state) != nil { return Decision{Refusal: RefusalBusy} }
		if (value.Slot == CombatSlotAttack && value.Move > CombatMoveBodyLock) || (value.Slot == CombatSlotDefense && value.Move > CombatMoveHipEscape) { return Decision{Refusal: RefusalBlocked} }
		state := combatState(t.state)
		if value.Slot == CombatSlotAttack { state.Attack = value.Move } else { state.Defense = value.Move }
		return Decision{Applied: true}
	case CombatUseIntent:
		if refusal := t.combatEligibility(); refusal != RefusalNone { return Decision{Refusal: refusal} }
		if active := activeCombat(*t.state); active != nil {
			if active.Phase != CombatPhaseWindup || active.Role != CombatRoleDefender || active.Move != nil ||
				active.OpponentID == nil || value.TargetID == nil || *active.OpponentID != *value.TargetID ||
				(value.Slot == CombatSlotAttack && active.ElapsedMS >= 150) { return Decision{Refusal: RefusalBusy} }
			for _, other := range t.runtime.games {
				if other.publicID != *value.TargetID { continue }
				if !t.combatPeer(other) { return Decision{Refusal: RefusalWrongPlace} }
				if math.Abs(other.state.Actor.WorldX-t.state.Actor.WorldX) >= combatReach ||
					(value.Slot == CombatSlotAttack && !t.state.Actor.faces(other.state.Actor.WorldX)) { return Decision{Refusal: RefusalOutOfReach} }
				otherTx := &Transaction{runtime: t.runtime, game: other, state: t.combatOther(other), domain: DomainIDCore}
				if refusal := otherTx.combatEligibility(); refusal != RefusalNone { return Decision{Refusal: refusal} }
				move := combatState(t.state).Defense
				if value.Slot == CombatSlotAttack { move = combatState(t.state).Attack; active.Role = CombatRoleAttacker }
				active.Move = &move
				peer := activeCombat(*t.combatOther(other))
				if peer == nil || peer.ID != active.ID { return Decision{Refusal: RefusalBusy} }
				peer.IncomingMove = copyValue(&move)
				return Decision{Applied: true}
			}
			return Decision{Refusal: RefusalWrongPlace}
		}
		var other *gameRecord
		if value.TargetID != nil {
			if value.Slot != CombatSlotAttack { return Decision{Refusal: RefusalBlocked} }
			for _, game := range t.runtime.games { if game.publicID == *value.TargetID { other = game; break } }
			if other == nil || !t.combatPeer(other) { return Decision{Refusal: RefusalWrongPlace} }
			if math.Abs(other.state.Actor.WorldX-t.state.Actor.WorldX) >= combatReach || !t.state.Actor.faces(other.state.Actor.WorldX) { return Decision{Refusal: RefusalOutOfReach} }
			if activeCombat(other.state) != nil || other.lastCombatReceived.blocks(t.runtime.last) { return Decision{Refusal: RefusalBusy} }
			peerTx := &Transaction{runtime: t.runtime, game: other, state: t.combatOther(other), domain: DomainIDCore}
			if refusal := peerTx.combatEligibility(); refusal != RefusalNone { return Decision{Refusal: refusal} }
		}
		if t.runtime.nextCombatID >= MaxSafeCounter { return Decision{Refusal: RefusalNotReady} }
		t.combatID = t.runtime.nextCombatID + 1
		state := combatState(t.state)
		move := state.Attack
		if value.Slot == CombatSlotDefense { move = state.Defense }
		state.Active = &CombatExchange{ID: t.combatID, Role: CombatRoleAttacker, Move: &move, Phase: CombatPhaseWindup, DurationMS: 1950}
		t.state.Actor.Direction, t.state.Actor.Running = DirectionStill, false
		t.lease = time.Time{}
		if other != nil {
			t.combatTarget = other
			state.Active.OpponentID = copyValue(&other.publicID)
			peer := t.combatOther(other)
			combatState(peer).Active = &CombatExchange{ID: t.combatID, OpponentID: copyValue(&t.game.publicID),
				Role: CombatRoleDefender, IncomingMove: copyValue(&move), Phase: CombatPhaseWindup, DurationMS: 1950}
			peer.Actor.Direction, peer.Actor.Running = DirectionStill, false
		}
		return Decision{Applied: true}
	}
	return Decision{Refusal: RefusalBlocked}
}

// a partner at the same place is on both sides; one that never walked faces right
func (a ActorState) faces(x float64) bool {
	if a.Facing == DirectionLeft { return x <= a.WorldX }
	return x >= a.WorldX
}

func (t *Transaction) combatPeer(other *gameRecord) bool {
	if other == t.game || !t.runtime.visibleLocked(t.game) || !t.runtime.visibleLocked(other) ||
		other.state.Place.Instance != t.state.Place.Instance { return false }
	return slices.ContainsFunc(t.runtime.publicLocked(t.game).Players, func(p PublicPlayer) bool { return p.ID == other.publicID })
}

func (e CombatExchange) outcome() CombatResult {
	if e.OpponentID == nil { return CombatResultPractice }
	if e.Role == CombatRoleDefender {
		if e.Move == nil || e.IncomingMove == nil { return CombatResultLost }
		return defenseResult(*e.IncomingMove, *e.Move)
	}
	if e.Move == nil { return CombatResultDraw }
	if e.IncomingMove == nil { return CombatResultWon }
	if *e.IncomingMove >= CombatMoveSprawl { return defenseResult(*e.Move, *e.IncomingMove) }
	if *e.Move == *e.IncomingMove { return CombatResultDraw }
	if (*e.Move == CombatMoveDoubleLeg && *e.IncomingMove == CombatMoveBodyLock) ||
		(*e.Move == CombatMoveBodyLock && *e.IncomingMove == CombatMoveSingleLeg) ||
		(*e.Move == CombatMoveSingleLeg && *e.IncomingMove == CombatMoveDoubleLeg) { return CombatResultWon }
	return CombatResultLost
}

func defenseResult(attack, defense CombatMove) CombatResult {
	if (attack == CombatMoveDoubleLeg && defense == CombatMoveSprawl) ||
		(attack == CombatMoveBodyLock && defense == CombatMoveFrame) ||
		(attack == CombatMoveSingleLeg && defense == CombatMoveHipEscape) { return CombatResultDefended }
	return CombatResultEscaped
}

func advanceCombat(state *OwnerSnapshot, delta uint32) {
	active := activeCombat(*state)
	if active == nil { return }
	if uint64(active.ElapsedMS)+uint64(delta) >= 1950 { state.Core.Combat.Active = nil; return }
	active.ElapsedMS += delta
	if active.ElapsedMS >= 1350 { active.Phase = CombatPhaseRecovery } else if active.ElapsedMS >= 900 { active.Phase = CombatPhaseAction }
	if active.Result == CombatResultUnspecified && active.ElapsedMS >= 900 { active.Result = active.outcome() }
}

func (r *Runtime) advanceCombats(candidates map[OwnerID]OwnerSnapshot, delta uint32, exits map[uint64]uint32) []OwnerID {
	ended := []OwnerID{}
	groups := map[uint64][]OwnerID{}
	ids := []uint64{}
	for id, game := range r.games {
		if e := activeCombat(game.state); e != nil {
			if _, exists := groups[e.ID]; !exists { ids = append(ids, e.ID) }
			groups[e.ID] = append(groups[e.ID], id)
		}
	}
	slices.Sort(ids)
	for _, exchange := range ids {
		members := groups[exchange]
		slices.Sort(members)
		valid := true
		for _, id := range members { if _, ok := candidates[id]; !ok { valid = false } }
		if !valid {
			for _, id := range members {
				delete(candidates, id)
				if r.games[id].fault == nil { r.games[id].fault = candidateFailure{cause: ErrInternal} }
			}
			continue
		}
		cancelAt, cancel := exits[exchange]
		for _, id := range members {
			candidate := candidates[id]
			e := activeCombat(candidate)
			if e == nil || e.Phase != CombatPhaseWindup { continue }
			tx := &Transaction{runtime: r, game: r.games[id], state: &candidate, domain: DomainIDCore}
			if tx.combatEligibility() != RefusalNone && !cancel { cancel, cancelAt = true, 0 }
			if e.OpponentID != nil {
				found := false
				for _, peerID := range members {
					peer := candidates[peerID]
					if r.games[peerID].publicID == *e.OpponentID && r.games[peerID].connection != 0 &&
						peer.Place.Instance == candidate.Place.Instance && peer.Core.Transition == nil &&
						tx.combatPeer(r.games[peerID]) { found = true }
				}
				if !found && !cancel { cancel, cancelAt = true, 0 }
			}
		}
		for _, id := range members {
			candidate := candidates[id]
			e := activeCombat(candidate)
			if e == nil { continue }
			span := delta
			if cancel && e.Phase == CombatPhaseWindup {
				e.Result, e.Phase, e.ElapsedMS = CombatResultCancelled, CombatPhaseRecovery, 1350
				span -= min(span, cancelAt)
			}
			if r.games[id].connection != 0 && !candidate.Paused { advanceCombat(&candidate, span) }
			if activeCombat(candidate) == nil && r.games[id].lastCombatReceived.exchange == exchange { ended = append(ended, id) }
			candidates[id] = candidate
		}
	}
	return ended
}

func validateCombat(state *CombatState) error {
	if state == nil { return nil }
	if state.Attack < CombatMoveDoubleLeg || state.Attack > CombatMoveBodyLock || state.Defense < CombatMoveSprawl || state.Defense > CombatMoveHipEscape { return ErrInternal }
	e := state.Active
	if e == nil { return nil }
	if e.ID == 0 || e.ID > MaxSafeCounter || (e.OpponentID != nil && (*e.OpponentID == 0 || *e.OpponentID > MaxSafeCounter)) ||
		e.Role < CombatRoleAttacker || e.Role > CombatRoleDefender || e.DurationMS != 1950 || e.ElapsedMS >= 1950 ||
		e.Phase < CombatPhaseWindup || e.Phase > CombatPhaseRecovery || e.Result > CombatResultPractice { return ErrInternal }
	if e.Phase == CombatPhaseWindup && (e.ElapsedMS >= 900 || e.Result != CombatResultUnspecified) { return ErrInternal }
	if e.Phase == CombatPhaseAction && (e.ElapsedMS < 900 || e.ElapsedMS >= 1350 || e.Result == CombatResultUnspecified) { return ErrInternal }
	if e.Phase == CombatPhaseRecovery && (e.ElapsedMS < 1350 || e.Result == CombatResultUnspecified) { return ErrInternal }
	for _, move := range []*CombatMove{e.Move, e.IncomingMove} {
		if move != nil && (*move < CombatMoveDoubleLeg || *move > CombatMoveHipEscape) { return ErrInternal }
	}
	return nil
}
