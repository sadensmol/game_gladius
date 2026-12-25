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

// combatHoldIdle ends a position in which no exchange starts, so a fighter is never pinned for good.
const combatHoldIdle = 5000

// where a pair goes after an exchange; standing ends the hold
type CombatNext struct {
	Position CombatPosition
	AttackerTop bool
}

type combatLists struct{ attacks, defenses []CombatMove }

type combatTechnique struct {
	won CombatNext
	match CombatMove
	defended CombatNext
}

type combatRules struct {
	top, bottom combatLists
	techniques map[CombatMove]combatTechnique
}

var (
	combatStandUp = CombatNext{Position: CombatPositionStanding}
	combatDown = CombatNext{Position: CombatPositionDown, AttackerTop: true}
	combatGuardAttackerTop = CombatNext{Position: CombatPositionGuard, AttackerTop: true}
	combatGuardDefenderTop = CombatNext{Position: CombatPositionGuard}
	combatSideControl = CombatNext{Position: CombatPositionSideControl, AttackerTop: true}
	combatMount = CombatNext{Position: CombatPositionMount, AttackerTop: true}
	combatStandingLists = combatLists{
		attacks: []CombatMove{CombatMoveDoubleLeg, CombatMoveSingleLeg, CombatMoveBodyLock},
		defenses: []CombatMove{CombatMoveSprawl, CombatMoveFrame, CombatMoveHipEscape},
	}
)

// the lists of every position and side, most common first, and where each attack leads; docs/combat.md shows the same table
var combatPositions = map[CombatPosition]combatRules{
	CombatPositionStanding: {top: combatStandingLists, bottom: combatStandingLists, techniques: map[CombatMove]combatTechnique{
		CombatMoveDoubleLeg: {won: combatDown, match: CombatMoveSprawl, defended: combatStandUp},
		CombatMoveSingleLeg: {won: combatDown, match: CombatMoveHipEscape, defended: combatStandUp},
		CombatMoveBodyLock: {won: combatDown, match: CombatMoveFrame, defended: combatStandUp},
	}},
	CombatPositionDown: {
		top: combatLists{attacks: []CombatMove{CombatMoveClosedGuard, CombatMoveKneeCut, CombatMoveMount}},
		bottom: combatLists{defenses: []CombatMove{CombatMoveHipEscape, CombatMoveKneeShield, CombatMoveTechnicalStandUp}},
		techniques: map[CombatMove]combatTechnique{
			CombatMoveClosedGuard: {won: combatGuardAttackerTop, match: CombatMoveTechnicalStandUp, defended: combatStandUp},
			CombatMoveKneeCut: {won: combatSideControl, match: CombatMoveKneeShield, defended: combatGuardAttackerTop},
			CombatMoveMount: {won: combatMount, match: CombatMoveHipEscape, defended: combatGuardAttackerTop},
		},
	},
	CombatPositionGuard: {
		top: combatLists{attacks: []CombatMove{CombatMoveKneeCut, CombatMoveToreando}, defenses: []CombatMove{CombatMovePosture, CombatMoveBase}},
		bottom: combatLists{attacks: []CombatMove{CombatMoveArmbar, CombatMoveTriangle, CombatMoveScissorSweep}, defenses: []CombatMove{CombatMoveKneeShield, CombatMoveHipEscape}},
		techniques: map[CombatMove]combatTechnique{
			CombatMoveKneeCut: {won: combatSideControl, match: CombatMoveKneeShield, defended: combatGuardAttackerTop},
			CombatMoveToreando: {won: combatSideControl, match: CombatMoveHipEscape, defended: combatGuardAttackerTop},
			CombatMoveArmbar: {won: combatStandUp, match: CombatMovePosture, defended: combatGuardDefenderTop},
			CombatMoveTriangle: {won: combatStandUp, match: CombatMovePosture, defended: combatGuardDefenderTop},
			CombatMoveScissorSweep: {won: combatMount, match: CombatMoveBase, defended: combatGuardDefenderTop},
		},
	},
	CombatPositionSideControl: {
		top: combatLists{attacks: []CombatMove{CombatMoveAmericana, CombatMoveKimura, CombatMoveMount}},
		bottom: combatLists{defenses: []CombatMove{CombatMoveElbowTuck, CombatMoveHipEscape}},
		techniques: map[CombatMove]combatTechnique{
			CombatMoveAmericana: {won: combatStandUp, match: CombatMoveElbowTuck, defended: combatSideControl},
			CombatMoveKimura: {won: combatStandUp, match: CombatMoveElbowTuck, defended: combatSideControl},
			CombatMoveMount: {won: combatMount, match: CombatMoveHipEscape, defended: combatGuardAttackerTop},
		},
	},
	CombatPositionMount: {
		top: combatLists{attacks: []CombatMove{CombatMoveAmericana, CombatMoveCollarChoke, CombatMoveArmbar}},
		bottom: combatLists{defenses: []CombatMove{CombatMoveElbowTuck, CombatMoveBridge}},
		techniques: map[CombatMove]combatTechnique{
			CombatMoveAmericana: {won: combatStandUp, match: CombatMoveElbowTuck, defended: combatMount},
			CombatMoveCollarChoke: {won: combatStandUp, match: CombatMoveBridge, defended: combatGuardDefenderTop},
			CombatMoveArmbar: {won: combatStandUp, match: CombatMoveElbowTuck, defended: combatMount},
		},
	},
}

// the moves of a slot for the top or the bottom fighter of a position, most common first
func CombatList(position CombatPosition, top bool, slot CombatSlot) []CombatMove {
	rules, ok := combatPositions[position]
	if !ok { return []CombatMove{} }
	lists := rules.bottom
	if top { lists = rules.top }
	if slot == CombatSlotAttack { return slices.Clone(lists.attacks) }
	if slot == CombatSlotDefense { return slices.Clone(lists.defenses) }
	return []CombatMove{}
}

// the attacker's result and the next position; a nil response is unanswered, a defense answers and an attack is reciprocal
func ResolveCombat(position CombatPosition, attack CombatMove, response *CombatMove) (CombatResult, CombatNext) {
	rules, ok := combatPositions[position]
	if !ok { return CombatResultUnspecified, CombatNext{} }
	technique, ok := rules.techniques[attack]
	if !ok { return CombatResultUnspecified, CombatNext{} }
	stay := CombatNext{Position: position, AttackerTop: slices.Contains(rules.top.attacks, attack)}
	if response == nil { return CombatResultWon, technique.won }
	if response.defends() {
		if *response == technique.match { return CombatResultDefended, technique.defended }
		return CombatResultEscaped, stay
	}
	if position != CombatPositionStanding || *response == attack { return CombatResultDraw, stay }
	if (attack == CombatMoveDoubleLeg && *response == CombatMoveBodyLock) ||
		(attack == CombatMoveBodyLock && *response == CombatMoveSingleLeg) ||
		(attack == CombatMoveSingleLeg && *response == CombatMoveDoubleLeg) { return CombatResultWon, technique.won }
	return CombatResultLost, CombatNext{Position: CombatPositionDown}
}

func (m CombatMove) attacks() bool {
	return (m >= CombatMoveDoubleLeg && m <= CombatMoveBodyLock) || (m >= CombatMoveClosedGuard && m <= CombatMoveCollarChoke)
}

func (m CombatMove) defends() bool {
	return (m >= CombatMoveSprawl && m <= CombatMoveHipEscape) || (m >= CombatMoveTechnicalStandUp && m <= CombatMoveBridge)
}

func (r CombatResult) inverted() CombatResult {
	switch r {
	case CombatResultWon: return CombatResultLost
	case CombatResultLost: return CombatResultWon
	}
	return r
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

func combatHold(state OwnerSnapshot) *CombatHold {
	if state.Core.Combat == nil { return nil }
	return state.Core.Combat.Hold
}

// the selected move of a slot: in a hold from its lists, else the standing choice
func combatChoice(state *OwnerSnapshot, slot CombatSlot) (CombatMove, bool) {
	combat := combatState(state)
	if hold := combat.Hold; hold != nil {
		move := hold.Defense
		if slot == CombatSlotAttack { move = hold.Attack }
		if move == nil { return CombatMoveUnspecified, false }
		return *move, true
	}
	if slot == CombatSlotAttack { return combat.Attack, true }
	return combat.Defense, true
}

func (t *Transaction) cancelCombat() {
	t.releaseHold()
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

// both fighters of a position stand up together
func (t *Transaction) releaseHold() {
	hold := combatHold(*t.state)
	if hold == nil { return }
	t.state.Core.Combat.Hold = nil
	t.holdEnded = append(t.holdEnded, t.game)
	for _, other := range t.runtime.games {
		if other.publicID != hold.PartnerID { continue }
		peerHold := combatHold(other.state)
		if peerHold == nil || peerHold.ID != hold.ID { continue }
		t.combatOther(other).Core.Combat.Hold = nil
		t.holdEnded = append(t.holdEnded, other)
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
	for _, game := range t.holdEnded { game.lastCombatReceived.ended = t.runtime.last }
}

func (t *Transaction) combat(intent Intent) Decision {
	switch value := intent.(type) {
	case CombatSelectIntent:
		if t.state.Paused || activeCombat(*t.state) != nil { return Decision{Refusal: RefusalBusy} }
		position, top := CombatPositionStanding, true
		if hold := combatHold(*t.state); hold != nil { position, top = hold.Position, hold.Top }
		if !slices.Contains(CombatList(position, top, value.Slot), value.Move) { return Decision{Refusal: RefusalBlocked} }
		state := combatState(t.state)
		switch {
		case state.Hold != nil && value.Slot == CombatSlotAttack: state.Hold.Attack = copyValue(&value.Move)
		case state.Hold != nil: state.Hold.Defense = copyValue(&value.Move)
		case value.Slot == CombatSlotAttack: state.Attack = value.Move
		default: state.Defense = value.Move
		}
		return Decision{Applied: true}
	case CombatUseIntent:
		if refusal := t.combatEligibility(); refusal != RefusalNone { return Decision{Refusal: refusal} }
		if active := activeCombat(*t.state); active != nil { return t.answerCombat(value, active) }
		if hold := combatHold(*t.state); hold != nil { return t.attackInHold(value, *hold) }
		var other *gameRecord
		if value.TargetID != nil {
			if value.Slot != CombatSlotAttack { return Decision{Refusal: RefusalBlocked} }
			for _, game := range t.runtime.games { if game.publicID == *value.TargetID { other = game; break } }
			if other == nil || !t.combatPeer(other) { return Decision{Refusal: RefusalWrongPlace} }
			if combatHold(other.state) != nil { return Decision{Refusal: RefusalBusy} }
			if math.Abs(other.state.Actor.WorldX-t.state.Actor.WorldX) >= combatReach || !t.state.Actor.faces(other.state.Actor.WorldX) { return Decision{Refusal: RefusalOutOfReach} }
			if activeCombat(other.state) != nil || other.lastCombatReceived.blocks(t.runtime.last) { return Decision{Refusal: RefusalBusy} }
			peerTx := &Transaction{runtime: t.runtime, game: other, state: t.combatOther(other), domain: DomainIDCore}
			if refusal := peerTx.combatEligibility(); refusal != RefusalNone { return Decision{Refusal: refusal} }
		}
		move, _ := combatChoice(t.state, value.Slot)
		return t.startCombat(move, other)
	}
	return Decision{Refusal: RefusalBlocked}
}

// the defender of an incoming exchange answers it with a defense or, at once, with an attack
func (t *Transaction) answerCombat(value CombatUseIntent, active *CombatExchange) Decision {
	if active.Phase != CombatPhaseWindup || active.Role != CombatRoleDefender || active.Move != nil ||
		active.OpponentID == nil || value.TargetID == nil || *active.OpponentID != *value.TargetID ||
		(value.Slot == CombatSlotAttack && active.ElapsedMS >= 150) { return Decision{Refusal: RefusalBusy} }
	held := combatHold(*t.state) != nil
	for _, other := range t.runtime.games {
		if other.publicID != *value.TargetID { continue }
		if !t.combatPeer(other) { return Decision{Refusal: RefusalWrongPlace} }
		if !held && (math.Abs(other.state.Actor.WorldX-t.state.Actor.WorldX) >= combatReach ||
			(value.Slot == CombatSlotAttack && !t.state.Actor.faces(other.state.Actor.WorldX))) { return Decision{Refusal: RefusalOutOfReach} }
		otherTx := &Transaction{runtime: t.runtime, game: other, state: t.combatOther(other), domain: DomainIDCore}
		if refusal := otherTx.combatEligibility(); refusal != RefusalNone { return Decision{Refusal: refusal} }
		move, ok := combatChoice(t.state, value.Slot)
		if !ok { return Decision{Refusal: RefusalBlocked} }
		if value.Slot == CombatSlotAttack { active.Role = CombatRoleAttacker }
		active.Move = &move
		peer := activeCombat(*t.combatOther(other))
		if peer == nil || peer.ID != active.ID { return Decision{Refusal: RefusalBusy} }
		peer.IncomingMove = copyValue(&move)
		return Decision{Applied: true}
	}
	return Decision{Refusal: RefusalWrongPlace}
}

// in a position a fighter attacks only its partner, on the ground at their own places
func (t *Transaction) attackInHold(value CombatUseIntent, hold CombatHold) Decision {
	if value.Slot != CombatSlotAttack { return Decision{Refusal: RefusalBlocked} }
	if value.TargetID == nil || *value.TargetID != hold.PartnerID { return Decision{Refusal: RefusalWrongPlace} }
	move, ok := combatChoice(t.state, CombatSlotAttack)
	if !ok { return Decision{Refusal: RefusalBlocked} }
	for _, other := range t.runtime.games {
		if other.publicID != hold.PartnerID { continue }
		if !t.combatPeer(other) { return Decision{Refusal: RefusalWrongPlace} }
		if activeCombat(other.state) != nil { return Decision{Refusal: RefusalBusy} }
		peer := t.combatOther(other)
		peerHold := combatHold(*peer)
		if peerHold == nil || peerHold.ID != hold.ID || peerHold.PartnerID != t.game.publicID { return Decision{Refusal: RefusalWrongPlace} }
		peerTx := &Transaction{runtime: t.runtime, game: other, state: peer, domain: DomainIDCore}
		if refusal := peerTx.combatEligibility(); refusal != RefusalNone { return Decision{Refusal: refusal} }
		decision := t.startCombat(move, other)
		if decision.Applied { t.state.Core.Combat.Hold.IdleMS, peerHold.IdleMS = 0, 0 }
		return decision
	}
	return Decision{Refusal: RefusalWrongPlace}
}

func (t *Transaction) startCombat(move CombatMove, other *gameRecord) Decision {
	if t.runtime.nextCombatID >= MaxSafeCounter { return Decision{Refusal: RefusalNotReady} }
	t.combatID = t.runtime.nextCombatID + 1
	state := combatState(t.state)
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

func (e CombatExchange) outcome(position CombatPosition) CombatResult {
	if e.OpponentID == nil { return CombatResultPractice }
	if e.Role == CombatRoleDefender {
		if e.Move == nil || e.IncomingMove == nil { return CombatResultLost }
		result, _ := ResolveCombat(position, *e.IncomingMove, e.Move)
		if result == CombatResultUnspecified { return CombatResultDraw }
		return result.inverted()
	}
	if e.Move == nil { return CombatResultDraw }
	result, _ := ResolveCombat(position, *e.Move, e.IncomingMove)
	if result == CombatResultUnspecified { return CombatResultDraw }
	return result
}

func advanceCombat(state *OwnerSnapshot, delta uint32) {
	active := activeCombat(*state)
	if active == nil { return }
	if active.Result == CombatResultUnspecified && uint64(active.ElapsedMS)+uint64(delta) >= 900 {
		position := CombatPositionStanding
		if hold := state.Core.Combat.Hold; hold != nil { position = hold.Position }
		active.Result = active.outcome(position)
	}
	if uint64(active.ElapsedMS)+uint64(delta) >= 1950 { state.Core.Combat.Active = nil; return }
	active.ElapsedMS += delta
	if active.ElapsedMS >= 1350 { active.Phase = CombatPhaseRecovery } else if active.ElapsedMS >= 900 { active.Phase = CombatPhaseAction }
}

func (r *Runtime) advanceCombats(candidates map[OwnerID]OwnerSnapshot, delta uint32, exits map[uint64]uint32, now time.Time) []OwnerID {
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
	settled := map[OwnerID]bool{}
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
		finished := map[OwnerID]CombatExchange{}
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
			if activeCombat(candidate) == nil {
				finished[id] = *e
				if r.games[id].lastCombatReceived.exchange == exchange { ended = append(ended, id) }
			}
			candidates[id] = candidate
		}
		for _, id := range r.settleHold(candidates, members, finished) { settled[id] = true; ended = append(ended, id) }
		for id := range finished { settled[id] = true }
	}
	r.advanceHolds(candidates, delta, settled, now)
	return ended
}

// at the end of an exchange both fighters go to the position its result leads to; it gives the fighters whose hold ended
func (r *Runtime) settleHold(candidates map[OwnerID]OwnerSnapshot, members []OwnerID, finished map[OwnerID]CombatExchange) []OwnerID {
	if len(finished) == 0 { return nil }
	released := []OwnerID{}
	clear := func() {
		for id := range finished {
			candidate := candidates[id]
			if combatHold(candidate) == nil { continue }
			candidate.Core.Combat.Hold = nil
			candidates[id] = candidate
			released = append(released, id)
		}
	}
	if len(members) != 2 || len(finished) != 2 { clear(); return released }
	first, second := candidates[members[0]], candidates[members[1]]
	firstHold, secondHold := combatHold(first), combatHold(second)
	position := CombatPositionStanding
	switch {
	case firstHold == nil && secondHold == nil:
	case firstHold != nil && secondHold != nil && firstHold.ID == secondHold.ID && firstHold.Position == secondHold.Position: position = firstHold.Position
	default: clear(); return released
	}
	lead, other := members[0], members[1]
	if finished[other].Result == CombatResultWon || finished[lead].Role != CombatRoleAttacker { lead, other = other, lead }
	exchange := finished[lead]
	if exchange.Move == nil || exchange.Role != CombatRoleAttacker || exchange.Result == CombatResultCancelled || exchange.Result == CombatResultPractice { clear(); return released }
	_, next := ResolveCombat(position, *exchange.Move, exchange.IncomingMove)
	if next.Position == CombatPositionStanding { clear(); return released }
	holdID := exchange.ID
	if firstHold != nil { holdID = firstHold.ID }
	for _, id := range members {
		partner := lead
		if id == lead { partner = other }
		candidate := candidates[id]
		top := (id == lead) == next.AttackerTop
		previous := candidate.Core.Combat.Hold
		hold := &CombatHold{ID: holdID, PartnerID: r.games[partner].publicID, Position: next.Position, Top: top}
		if previous != nil && previous.Position == next.Position && previous.Top == top {
			hold.Attack, hold.Defense = copyValue(previous.Attack), copyValue(previous.Defense)
		} else {
			if attacks := CombatList(next.Position, top, CombatSlotAttack); len(attacks) > 0 { hold.Attack = &attacks[0] }
			if defenses := CombatList(next.Position, top, CombatSlotDefense); len(defenses) > 0 { hold.Defense = &defenses[0] }
		}
		candidate.Core.Combat.Hold = hold
		candidates[id] = candidate
	}
	return released
}

// a quiet position ends after combatHoldIdle, and at once when a fighter cannot keep it; the re-attack window starts when it ends
func (r *Runtime) advanceHolds(candidates map[OwnerID]OwnerSnapshot, delta uint32, settled map[OwnerID]bool, now time.Time) {
	groups := map[uint64][]OwnerID{}
	ids := []uint64{}
	for id, candidate := range candidates {
		hold := combatHold(candidate)
		if hold == nil || settled[id] || activeCombat(candidate) != nil { continue }
		if _, exists := groups[hold.ID]; !exists { ids = append(ids, hold.ID) }
		groups[hold.ID] = append(groups[hold.ID], id)
	}
	slices.Sort(ids)
	for _, holdID := range ids {
		members := groups[holdID]
		slices.Sort(members)
		keep := len(members) == 2
		endedAt := now
		for index, id := range members {
			if !keep { break }
			candidate := candidates[id]
			partner := r.games[members[1-index]]
			tx := &Transaction{runtime: r, game: r.games[id], state: &candidate, domain: DomainIDCore}
			hold := combatHold(candidate)
			keep = hold.PartnerID == partner.publicID && r.games[id].connection != 0 && !candidate.Paused &&
				candidate.Core.Transition == nil && candidate.Place.Instance == candidates[members[1-index]].Place.Instance &&
				tx.combatPeer(partner) && tx.combatEligibility() == RefusalNone &&
				uint64(hold.IdleMS)+uint64(delta) < combatHoldIdle
			if over := int64(hold.IdleMS) + int64(delta) - combatHoldIdle; over > 0 { endedAt = now.Add(-time.Duration(over) * time.Millisecond) }
		}
		for _, id := range members {
			candidate := candidates[id]
			if keep {
				candidate.Core.Combat.Hold.IdleMS += delta
			} else {
				candidate.Core.Combat.Hold = nil
				r.games[id].lastCombatReceived.ended = endedAt
			}
			candidates[id] = candidate
		}
	}
}

func validateCombat(state *CombatState) error {
	if state == nil { return nil }
	if state.Attack < CombatMoveDoubleLeg || state.Attack > CombatMoveBodyLock || state.Defense < CombatMoveSprawl || state.Defense > CombatMoveHipEscape { return ErrInternal }
	if hold := state.Hold; hold != nil {
		if hold.ID == 0 || hold.ID > MaxSafeCounter || hold.PartnerID == 0 || hold.PartnerID > MaxSafeCounter ||
			hold.Position < CombatPositionDown || hold.Position > CombatPositionMount || hold.IdleMS >= combatHoldIdle { return ErrInternal }
		for slot, move := range map[CombatSlot]*CombatMove{CombatSlotAttack: hold.Attack, CombatSlotDefense: hold.Defense} {
			if move != nil && !slices.Contains(CombatList(hold.Position, hold.Top, slot), *move) { return ErrInternal }
		}
	}
	e := state.Active
	if e == nil { return nil }
	if e.ID == 0 || e.ID > MaxSafeCounter || (e.OpponentID != nil && (*e.OpponentID == 0 || *e.OpponentID > MaxSafeCounter)) ||
		e.Role < CombatRoleAttacker || e.Role > CombatRoleDefender || e.DurationMS != 1950 || e.ElapsedMS >= 1950 ||
		e.Phase < CombatPhaseWindup || e.Phase > CombatPhaseRecovery || e.Result > CombatResultPractice { return ErrInternal }
	if e.Phase == CombatPhaseWindup && (e.ElapsedMS >= 900 || e.Result != CombatResultUnspecified) { return ErrInternal }
	if e.Phase == CombatPhaseAction && (e.ElapsedMS < 900 || e.ElapsedMS >= 1350 || e.Result == CombatResultUnspecified) { return ErrInternal }
	if e.Phase == CombatPhaseRecovery && (e.ElapsedMS < 1350 || e.Result == CombatResultUnspecified) { return ErrInternal }
	for _, move := range []*CombatMove{e.Move, e.IncomingMove} {
		if move != nil && !move.attacks() && !move.defends() { return ErrInternal }
	}
	return nil
}
