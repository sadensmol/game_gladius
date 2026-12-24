import type { CombatExchange, CombatHold, CombatMove, CombatSlot, CombatState } from './meet/gameplay';

// in the order of the binary enum, from 1
export const COMBAT_MOVES = [
  'double-leg', 'single-leg', 'body-lock', 'sprawl', 'frame', 'hip-escape',
  'closed-guard', 'knee-cut', 'mount', 'toreando', 'armbar', 'triangle', 'scissor-sweep', 'americana', 'kimura', 'collar-choke',
  'technical-stand-up', 'knee-shield', 'posture', 'base', 'elbow-tuck', 'bridge',
] as const satisfies readonly CombatMove[];
export const COMBAT_ATTACKS: readonly CombatMove[] = ['double-leg', 'single-leg', 'body-lock'];
export const COMBAT_DEFENSES: readonly CombatMove[] = ['sprawl', 'frame', 'hip-escape'];
export const DEFAULT_COMBAT: CombatState = { attack: 'double-leg', defense: 'sprawl' };

export function combatChoice(slot: CombatSlot, move: CombatMove): boolean {
  return (slot === 'attack' ? COMBAT_ATTACKS : COMBAT_DEFENSES).includes(move);
}

// the moves of a slot in the hold of the fighter, most common first; standing without a hold
export function combatList(hold: Pick<CombatHold, 'position' | 'top'> | undefined, slot: CombatSlot): readonly CombatMove[] {
  return [];
}

export function practiceCombat(move: CombatMove, id: number): CombatExchange {
  return { id, role: 'attacker', move, phase: 'windup', elapsedMs: 0, durationMs: 1950 };
}

export function advancePractice(active: CombatExchange, deltaMs: number): CombatExchange | undefined {
  if (!Number.isFinite(deltaMs) || deltaMs < 0) return active;
  const elapsedMs = active.elapsedMs + Math.max(0, deltaMs);
  if (elapsedMs >= 1950) return undefined;
  return { ...active, elapsedMs, phase: elapsedMs < 900 ? 'windup' : elapsedMs < 1350 ? 'action' : 'recovery',
    ...(elapsedMs < 900 ? {} : { result: active.result ?? 'practice' }) };
}
