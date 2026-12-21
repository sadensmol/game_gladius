import type { ButtonPlace } from '../scenes/button-place';
import { pushUpButtonPlace } from '../scenes/club';
import { COMBAT_BUTTON_NAME, combatButtonCandidates } from '../scenes/combat-controls';
import { buttonLayout } from '../scenes/training';

// every place where the attack or the defense button can stand, for a fake that does not keep the names of objects
export function combatButtons(width: number, height: number): readonly ButtonPlace[] {
  const places = combatButtonCandidates(width, height, { jump: buttonLayout(width, height).up, action: pushUpButtonPlace(width, height) });
  return [...places].flatMap(({ attack, defense }) => [attack, defense]);
}

// the attack and the defense button, wherever they stand: no hand
export function isCombatButton({ name }: Readonly<{ name?: string }>): boolean {
  return name === COMBAT_BUTTON_NAME;
}
