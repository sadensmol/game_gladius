import type { CombatTexts } from './combat-texts';
import type { CombatExchange, CombatHold, CombatMove, CombatPosition, CombatResult, CombatSlot, CombatState } from './meet/gameplay';

// in the order of the binary enum, from 1
export const COMBAT_MOVES = [
  'double-leg', 'single-leg', 'body-lock', 'sprawl', 'frame', 'hip-escape',
  'closed-guard', 'knee-cut', 'mount', 'toreando', 'armbar', 'triangle', 'scissor-sweep', 'americana', 'kimura', 'collar-choke',
  'technical-stand-up', 'knee-shield', 'posture', 'base', 'elbow-tuck', 'bridge',
] as const satisfies readonly CombatMove[];
export const COMBAT_ATTACKS: readonly CombatMove[] = ['double-leg', 'single-leg', 'body-lock'];
export const COMBAT_DEFENSES: readonly CombatMove[] = ['sprawl', 'frame', 'hip-escape'];
export const DEFAULT_COMBAT: CombatState = { attack: 'double-leg', defense: 'sprawl' };

const GROUND_ATTACKS: readonly CombatMove[] = ['closed-guard', 'knee-cut', 'mount', 'toreando', 'armbar', 'triangle', 'scissor-sweep', 'americana', 'kimura', 'collar-choke'];
const GROUND_DEFENSES: readonly CombatMove[] = ['technical-stand-up', 'knee-shield', 'posture', 'base', 'elbow-tuck', 'bridge'];
export const COMBAT_SUBMISSIONS: readonly CombatMove[] = ['armbar', 'triangle', 'americana', 'kimura', 'collar-choke'];

// whether a move is an attack or a defense, in any position
export function combatChoice(slot: CombatSlot, move: CombatMove): boolean {
  return slot === 'attack' ? COMBAT_ATTACKS.includes(move) || GROUND_ATTACKS.includes(move) : COMBAT_DEFENSES.includes(move) || GROUND_DEFENSES.includes(move);
}

type Lists = Readonly<{ attack: readonly CombatMove[]; defense: readonly CombatMove[] }>;
// the server decides every result; this mirror of internal/gameplay/combat.go only names the lists and draws where a move leads
const LISTS: Readonly<Record<CombatPosition, Readonly<{ top: Lists; bottom: Lists }>>> = {
  down: { top: { attack: ['closed-guard', 'knee-cut', 'mount'], defense: [] }, bottom: { attack: [], defense: ['hip-escape', 'knee-shield', 'technical-stand-up'] } },
  guard: { top: { attack: ['knee-cut', 'toreando'], defense: ['posture', 'base'] }, bottom: { attack: ['armbar', 'triangle', 'scissor-sweep'], defense: ['knee-shield', 'hip-escape'] } },
  'side-control': { top: { attack: ['americana', 'kimura', 'mount'], defense: [] }, bottom: { attack: [], defense: ['elbow-tuck', 'hip-escape'] } },
  mount: { top: { attack: ['americana', 'collar-choke', 'armbar'], defense: [] }, bottom: { attack: [], defense: ['elbow-tuck', 'bridge'] } },
};

// the moves of a slot in the hold of the fighter, most common first; standing without a hold
export function combatList(hold: Pick<CombatHold, 'position' | 'top'> | undefined, slot: CombatSlot): readonly CombatMove[] {
  if (hold === undefined) return slot === 'attack' ? COMBAT_ATTACKS : COMBAT_DEFENSES;
  const lists = LISTS[hold.position][hold.top ? 'top' : 'bottom'];
  return slot === 'attack' ? lists.attack : lists.defense;
}

// where a pair lies after an exchange, and whether the attacker is on top; undefined is standing
export type CombatPlace = Readonly<{ position?: CombatPosition; attackerTop: boolean }>;
type Technique = Readonly<{ won: CombatPlace; match: CombatMove; defended: CombatPlace }>;
const STAND: CombatPlace = { attackerTop: true };
const DOWN: CombatPlace = { position: 'down', attackerTop: true };
const GUARD_ATTACKER_TOP: CombatPlace = { position: 'guard', attackerTop: true };
const GUARD_DEFENDER_TOP: CombatPlace = { position: 'guard', attackerTop: false };
const SIDE_CONTROL: CombatPlace = { position: 'side-control', attackerTop: true };
const MOUNT: CombatPlace = { position: 'mount', attackerTop: true };
const TECHNIQUES: Readonly<Record<'standing' | CombatPosition, Readonly<Partial<Record<CombatMove, Technique>>>>> = {
  standing: {
    'double-leg': { won: DOWN, match: 'sprawl', defended: STAND },
    'single-leg': { won: DOWN, match: 'hip-escape', defended: STAND },
    'body-lock': { won: DOWN, match: 'frame', defended: STAND },
  },
  down: {
    'closed-guard': { won: GUARD_ATTACKER_TOP, match: 'technical-stand-up', defended: STAND },
    'knee-cut': { won: SIDE_CONTROL, match: 'knee-shield', defended: GUARD_ATTACKER_TOP },
    mount: { won: MOUNT, match: 'hip-escape', defended: GUARD_ATTACKER_TOP },
  },
  guard: {
    'knee-cut': { won: SIDE_CONTROL, match: 'knee-shield', defended: GUARD_ATTACKER_TOP },
    toreando: { won: SIDE_CONTROL, match: 'hip-escape', defended: GUARD_ATTACKER_TOP },
    armbar: { won: STAND, match: 'posture', defended: GUARD_DEFENDER_TOP },
    triangle: { won: STAND, match: 'posture', defended: GUARD_DEFENDER_TOP },
    'scissor-sweep': { won: MOUNT, match: 'base', defended: GUARD_DEFENDER_TOP },
  },
  'side-control': {
    americana: { won: STAND, match: 'elbow-tuck', defended: SIDE_CONTROL },
    kimura: { won: STAND, match: 'elbow-tuck', defended: SIDE_CONTROL },
    mount: { won: MOUNT, match: 'hip-escape', defended: GUARD_ATTACKER_TOP },
  },
  mount: {
    americana: { won: STAND, match: 'elbow-tuck', defended: MOUNT },
    'collar-choke': { won: STAND, match: 'bridge', defended: GUARD_DEFENDER_TOP },
    armbar: { won: STAND, match: 'elbow-tuck', defended: MOUNT },
  },
};

// the place a pair reaches when the attack of an exchange gets this result; undefined when the result keeps the place
export function combatPlace(position: CombatPosition | undefined, attack: CombatMove, result: CombatResult): CombatPlace | undefined {
  const technique = TECHNIQUES[position ?? 'standing'][attack];
  if (technique === undefined) return undefined;
  if (result === 'won') return technique.won;
  if (result === 'defended') return technique.defended;
  return undefined;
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

const ATTACKER_RESULT: Readonly<Record<CombatResult, CombatResult>> = {
  won: 'lost', lost: 'won', defended: 'defended', escaped: 'escaped', draw: 'draw', cancelled: 'cancelled', practice: 'practice',
};

// the caption of the result of an exchange: in a position it names the submission, the reversal or the position reached
export function combatCaption(state: CombatState, texts: CombatTexts): string {
  const { active, hold } = state;
  if (active === undefined) return '';
  const result = active.result;
  if (result === undefined) return active.role === 'defender' ? texts.incoming : '';
  if (hold === undefined) return texts.results[result];
  if (result === 'escaped') return texts.blocked;
  const attack = active.role === 'attacker' ? active.move : active.incomingMove;
  const attackerResult = active.role === 'attacker' ? result : ATTACKER_RESULT[result];
  if (attack === undefined) return texts.results[result];
  if (attackerResult === 'won' && COMBAT_SUBMISSIONS.includes(attack)) return active.role === 'attacker' ? texts.submissionWon : texts.submissionLost;
  const place = combatPlace(hold.position, attack, attackerResult);
  if (place?.position === undefined) return texts.results[result];
  const top = (active.role === 'attacker') === place.attackerTop;
  if (top && !hold.top) return texts.reversal;
  if (place.position !== hold.position) return texts.positions[place.position];
  return texts.results[result];
}
