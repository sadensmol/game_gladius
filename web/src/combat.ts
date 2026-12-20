import type { CombatExchange, CombatMove, CombatSlot, CombatState } from './meet/gameplay';

export const COMBAT_MOVES = ['double-leg', 'single-leg', 'body-lock', 'sprawl', 'frame', 'hip-escape'] as const;
export const COMBAT_ATTACKS = COMBAT_MOVES.slice(0, 3);
export const COMBAT_DEFENSES = COMBAT_MOVES.slice(3);
export const DEFAULT_COMBAT: CombatState = { attack: 'double-leg', defense: 'sprawl' };

export function combatChoice(slot: CombatSlot, move: CombatMove): boolean {
  return (slot === 'attack' ? COMBAT_ATTACKS : COMBAT_DEFENSES).includes(move);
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
