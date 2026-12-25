package gameplay_test

import (
	"fmt"
	"slices"
	"testing"

	"github.com/sadensmol/game_gladius/internal/gameplay"
)

const (
	standing    = gameplay.CombatPositionStanding
	down        = gameplay.CombatPositionDown
	guard       = gameplay.CombatPositionGuard
	sideControl = gameplay.CombatPositionSideControl
	mount       = gameplay.CombatPositionMount
)

var (
	standUp          = gameplay.CombatNext{Position: standing}
	downAttackerTop  = gameplay.CombatNext{Position: down, AttackerTop: true}
	guardAttackerTop = gameplay.CombatNext{Position: guard, AttackerTop: true}
	guardDefenderTop = gameplay.CombatNext{Position: guard}
	sideAttackerTop  = gameplay.CombatNext{Position: sideControl, AttackerTop: true}
	mountAttackerTop = gameplay.CombatNext{Position: mount, AttackerTop: true}
)

func TestCombatList(t *testing.T) {
	tests := []struct {
		position gameplay.CombatPosition
		top      bool
		attacks  []gameplay.CombatMove
		defenses []gameplay.CombatMove
	}{
		{standing, true, []gameplay.CombatMove{gameplay.CombatMoveDoubleLeg, gameplay.CombatMoveSingleLeg, gameplay.CombatMoveBodyLock},
			[]gameplay.CombatMove{gameplay.CombatMoveSprawl, gameplay.CombatMoveFrame, gameplay.CombatMoveHipEscape}},
		{down, true, []gameplay.CombatMove{gameplay.CombatMoveClosedGuard, gameplay.CombatMoveKneeCut, gameplay.CombatMoveMount}, nil},
		{down, false, nil, []gameplay.CombatMove{gameplay.CombatMoveHipEscape, gameplay.CombatMoveKneeShield, gameplay.CombatMoveTechnicalStandUp}},
		{guard, true, []gameplay.CombatMove{gameplay.CombatMoveKneeCut, gameplay.CombatMoveToreando},
			[]gameplay.CombatMove{gameplay.CombatMovePosture, gameplay.CombatMoveBase}},
		{guard, false, []gameplay.CombatMove{gameplay.CombatMoveArmbar, gameplay.CombatMoveTriangle, gameplay.CombatMoveScissorSweep},
			[]gameplay.CombatMove{gameplay.CombatMoveKneeShield, gameplay.CombatMoveHipEscape}},
		{sideControl, true, []gameplay.CombatMove{gameplay.CombatMoveAmericana, gameplay.CombatMoveKimura, gameplay.CombatMoveMount}, nil},
		{sideControl, false, nil, []gameplay.CombatMove{gameplay.CombatMoveElbowTuck, gameplay.CombatMoveHipEscape}},
		{mount, true, []gameplay.CombatMove{gameplay.CombatMoveAmericana, gameplay.CombatMoveCollarChoke, gameplay.CombatMoveArmbar}, nil},
		{mount, false, nil, []gameplay.CombatMove{gameplay.CombatMoveElbowTuck, gameplay.CombatMoveBridge}},
	}
	for _, tt := range tests {
		t.Run(fmt.Sprintf("position %d top %t", tt.position, tt.top), func(t *testing.T) {
			if got := gameplay.CombatList(tt.position, tt.top, gameplay.CombatSlotAttack); !slices.Equal(got, tt.attacks) {
				t.Errorf("attacks = %v, want %v", got, tt.attacks)
			}
			if got := gameplay.CombatList(tt.position, tt.top, gameplay.CombatSlotDefense); !slices.Equal(got, tt.defenses) {
				t.Errorf("defenses = %v, want %v", got, tt.defenses)
			}
		})
	}
}

// every row of PLAN.md *Move outcomes*: unanswered, the matching defense, every other defense of the defender and a reciprocal attack
func TestResolveCombat(t *testing.T) {
	tests := []struct {
		position    gameplay.CombatPosition
		attack      gameplay.CombatMove
		won         gameplay.CombatNext
		match       gameplay.CombatMove
		defended    gameplay.CombatNext
		others      []gameplay.CombatMove
		attackerTop bool
		counter     gameplay.CombatMove
	}{
		{standing, gameplay.CombatMoveDoubleLeg, downAttackerTop, gameplay.CombatMoveSprawl, standUp,
			[]gameplay.CombatMove{gameplay.CombatMoveFrame, gameplay.CombatMoveHipEscape}, true, 0},
		{standing, gameplay.CombatMoveSingleLeg, downAttackerTop, gameplay.CombatMoveHipEscape, standUp,
			[]gameplay.CombatMove{gameplay.CombatMoveSprawl, gameplay.CombatMoveFrame}, true, 0},
		{standing, gameplay.CombatMoveBodyLock, downAttackerTop, gameplay.CombatMoveFrame, standUp,
			[]gameplay.CombatMove{gameplay.CombatMoveSprawl, gameplay.CombatMoveHipEscape}, true, 0},
		{down, gameplay.CombatMoveClosedGuard, guardAttackerTop, gameplay.CombatMoveTechnicalStandUp, standUp,
			[]gameplay.CombatMove{gameplay.CombatMoveHipEscape, gameplay.CombatMoveKneeShield}, true, gameplay.CombatMoveKneeCut},
		{down, gameplay.CombatMoveKneeCut, sideAttackerTop, gameplay.CombatMoveKneeShield, guardAttackerTop,
			[]gameplay.CombatMove{gameplay.CombatMoveHipEscape, gameplay.CombatMoveTechnicalStandUp}, true, gameplay.CombatMoveMount},
		{down, gameplay.CombatMoveMount, mountAttackerTop, gameplay.CombatMoveHipEscape, guardAttackerTop,
			[]gameplay.CombatMove{gameplay.CombatMoveKneeShield, gameplay.CombatMoveTechnicalStandUp}, true, gameplay.CombatMoveClosedGuard},
		{guard, gameplay.CombatMoveKneeCut, sideAttackerTop, gameplay.CombatMoveKneeShield, guardAttackerTop,
			[]gameplay.CombatMove{gameplay.CombatMoveHipEscape}, true, gameplay.CombatMoveArmbar},
		{guard, gameplay.CombatMoveToreando, sideAttackerTop, gameplay.CombatMoveHipEscape, guardAttackerTop,
			[]gameplay.CombatMove{gameplay.CombatMoveKneeShield}, true, gameplay.CombatMoveTriangle},
		{guard, gameplay.CombatMoveArmbar, standUp, gameplay.CombatMovePosture, guardDefenderTop,
			[]gameplay.CombatMove{gameplay.CombatMoveBase}, false, gameplay.CombatMoveKneeCut},
		{guard, gameplay.CombatMoveTriangle, standUp, gameplay.CombatMovePosture, guardDefenderTop,
			[]gameplay.CombatMove{gameplay.CombatMoveBase}, false, gameplay.CombatMoveToreando},
		{guard, gameplay.CombatMoveScissorSweep, mountAttackerTop, gameplay.CombatMoveBase, guardDefenderTop,
			[]gameplay.CombatMove{gameplay.CombatMovePosture}, false, gameplay.CombatMoveKneeCut},
		{sideControl, gameplay.CombatMoveAmericana, standUp, gameplay.CombatMoveElbowTuck, sideAttackerTop,
			[]gameplay.CombatMove{gameplay.CombatMoveHipEscape}, true, gameplay.CombatMoveKimura},
		{sideControl, gameplay.CombatMoveKimura, standUp, gameplay.CombatMoveElbowTuck, sideAttackerTop,
			[]gameplay.CombatMove{gameplay.CombatMoveHipEscape}, true, gameplay.CombatMoveAmericana},
		{sideControl, gameplay.CombatMoveMount, mountAttackerTop, gameplay.CombatMoveHipEscape, guardAttackerTop,
			[]gameplay.CombatMove{gameplay.CombatMoveElbowTuck}, true, gameplay.CombatMoveKimura},
		{mount, gameplay.CombatMoveAmericana, standUp, gameplay.CombatMoveElbowTuck, mountAttackerTop,
			[]gameplay.CombatMove{gameplay.CombatMoveBridge}, true, gameplay.CombatMoveArmbar},
		{mount, gameplay.CombatMoveArmbar, standUp, gameplay.CombatMoveElbowTuck, mountAttackerTop,
			[]gameplay.CombatMove{gameplay.CombatMoveBridge}, true, gameplay.CombatMoveCollarChoke},
		{mount, gameplay.CombatMoveCollarChoke, standUp, gameplay.CombatMoveBridge, guardDefenderTop,
			[]gameplay.CombatMove{gameplay.CombatMoveElbowTuck}, true, gameplay.CombatMoveAmericana},
	}
	for _, tt := range tests {
		t.Run(fmt.Sprintf("position %d attack %d", tt.position, tt.attack), func(t *testing.T) {
			stay := gameplay.CombatNext{Position: tt.position, AttackerTop: tt.attackerTop}
			check := func(t *testing.T, response *gameplay.CombatMove, wantResult gameplay.CombatResult, wantNext gameplay.CombatNext) {
				t.Helper()
				result, next := gameplay.ResolveCombat(tt.position, tt.attack, response)
				if result != wantResult {
					t.Errorf("result = %d, want %d", result, wantResult)
				}
				// standing ends the hold, so who is on top does not matter there
				if next.Position != wantNext.Position || (wantNext.Position != standing && next.AttackerTop != wantNext.AttackerTop) {
					t.Errorf("next = %+v, want %+v", next, wantNext)
				}
			}
			t.Run("unanswered", func(t *testing.T) { check(t, nil, gameplay.CombatResultWon, tt.won) })
			t.Run("matching defense", func(t *testing.T) { check(t, &tt.match, gameplay.CombatResultDefended, tt.defended) })
			for _, other := range tt.others {
				t.Run(fmt.Sprintf("other defense %d", other), func(t *testing.T) { check(t, &other, gameplay.CombatResultEscaped, stay) })
			}
			if tt.position == standing {
				return
			}
			for _, response := range []gameplay.CombatMove{tt.attack, tt.counter} {
				t.Run(fmt.Sprintf("reciprocal attack %d", response), func(t *testing.T) { check(t, &response, gameplay.CombatResultDraw, stay) })
			}
		})
	}
}

// two standing attacks in the reciprocal window keep the matchups: double-leg beats body-lock, body-lock beats single-leg, single-leg beats double-leg
func TestResolveCombatStandingMatchups(t *testing.T) {
	loserOnTop := gameplay.CombatNext{Position: down}
	tests := []struct {
		attack, response gameplay.CombatMove
		result           gameplay.CombatResult
		next             gameplay.CombatNext
	}{
		{gameplay.CombatMoveDoubleLeg, gameplay.CombatMoveBodyLock, gameplay.CombatResultWon, downAttackerTop},
		{gameplay.CombatMoveBodyLock, gameplay.CombatMoveSingleLeg, gameplay.CombatResultWon, downAttackerTop},
		{gameplay.CombatMoveSingleLeg, gameplay.CombatMoveDoubleLeg, gameplay.CombatResultWon, downAttackerTop},
		{gameplay.CombatMoveBodyLock, gameplay.CombatMoveDoubleLeg, gameplay.CombatResultLost, loserOnTop},
		{gameplay.CombatMoveSingleLeg, gameplay.CombatMoveBodyLock, gameplay.CombatResultLost, loserOnTop},
		{gameplay.CombatMoveDoubleLeg, gameplay.CombatMoveSingleLeg, gameplay.CombatResultLost, loserOnTop},
		{gameplay.CombatMoveDoubleLeg, gameplay.CombatMoveDoubleLeg, gameplay.CombatResultDraw, standUp},
		{gameplay.CombatMoveSingleLeg, gameplay.CombatMoveSingleLeg, gameplay.CombatResultDraw, standUp},
		{gameplay.CombatMoveBodyLock, gameplay.CombatMoveBodyLock, gameplay.CombatResultDraw, standUp},
	}
	for _, tt := range tests {
		t.Run(fmt.Sprintf("attack %d response %d", tt.attack, tt.response), func(t *testing.T) {
			result, next := gameplay.ResolveCombat(standing, tt.attack, &tt.response)
			if result != tt.result {
				t.Errorf("result = %d, want %d", result, tt.result)
			}
			if next.Position != tt.next.Position || (tt.next.Position != standing && next.AttackerTop != tt.next.AttackerTop) {
				t.Errorf("next = %+v, want %+v", next, tt.next)
			}
		})
	}
}
