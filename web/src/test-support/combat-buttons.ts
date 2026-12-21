import type { ButtonPlace } from '../scenes/button-place';
import { pushUpButtonPlace } from '../scenes/club';
import { combatButtonPlaces } from '../scenes/combat-controls';
import { buttonLayout } from '../scenes/training';

// the attack and defense buttons beside jump, when nothing lies under them
export function combatButtons(width: number, height: number): readonly ButtonPlace[] {
  const places = combatButtonPlaces(width, height, { jump: buttonLayout(width, height).up, action: pushUpButtonPlace(width, height), reserved: [] });
  return places === undefined ? [] : [places.attack, places.defense];
}
