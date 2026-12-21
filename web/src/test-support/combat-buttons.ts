import type { ButtonPlace } from '../scenes/button-place';
import { pushUpButtonPlace } from '../scenes/club';
import { combatButtonPlaces } from '../scenes/combat-controls';
import type { Box } from '../scenes/room-geometry';
import { buttonLayout } from '../scenes/training';

// every place of the attack and defense buttons beside jump: the lowest one, and each step up past a door or another control
export function combatButtons(width: number, height: number): readonly ButtonPlace[] {
  const jump = buttonLayout(width, height).up;
  const action = pushUpButtonPlace(width, height);
  const reserved: Box[] = [];
  const found: ButtonPlace[] = [];
  for (let places = combatButtonPlaces(width, height, { jump, action, reserved }); places !== undefined;
    places = combatButtonPlaces(width, height, { jump, action, reserved })) {
    found.push(places.attack, places.defense);
    // a thin line at the bottom of attack covers only this step, so the next call returns the next step up
    reserved.push({ x: places.attack.x, y: places.attack.y + places.attack.radius - 1, width: 1, height: 1 });
  }
  return found;
}
