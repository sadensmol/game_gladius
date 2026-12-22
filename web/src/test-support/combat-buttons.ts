import type { ButtonPlace } from '../scenes/button-place';
import { pushUpButtonPlace } from '../scenes/club';
import { COMBAT_BUTTON_NAME, combatButtonPlaces } from '../scenes/combat-controls';
import { inventoryLayout } from '../scenes/inventory-bar';
import { buttonLayout } from '../scenes/training';

// the attack and the defense button, for a fake that does not keep the names of objects
export function combatButtons(width: number, height: number): readonly ButtonPlace[] {
  const places = combatButtonPlaces(width, height, {
    jump: buttonLayout(width, height).up, action: pushUpButtonPlace(width, height), inventory: inventoryLayout(width, height),
  });
  return places === undefined ? [] : [places.attack, places.defense];
}

// the attack and the defense button, wherever they stand: no hand
export function isCombatButton({ name }: Readonly<{ name?: string }>): boolean {
  return name === COMBAT_BUTTON_NAME;
}
