export type Notice =
  | 'combatBusy'
  | 'combatKimono'
  | 'combatTarget'
  | 'combatUnavailable'
  | 'combatNoAttack'
  | 'combatWaitAttack'
  | 'chooseShopItem'
  | 'shopUnavailable'
  | 'shopCloseFirst'
  | 'waterReturnRefused'
  | 'waterEmpty'
  | 'dehydrated'
  | 'inventoryFull'
  | 'inventoryBusy'
  | 'schoolWait'
  | 'closePractice'
  | 'closePhone'
  | 'finishWarmUp'
  | 'putOnKimono'
  | 'outdoorClothes'
  | 'schoolUniform'
  | 'noTraining'
  | 'doPushUps'
  | 'trainMoving'
  | 'comeCloser'
  | 'getUp'
  | 'chooseDish'
  | 'missingGender'
  | 'missingName'
  | 'missingPet'
  | 'missingPetName'
  | 'noKimono'
  | 'gameFull';

// of real time
export const NOTICE_MS: number = 5_000;

type NoticeListener = (notice: Notice | undefined) => void;

const listeners: NoticeListener[] = [];

function tell(notice: Notice | undefined): void {
  for (const listener of listeners) {
    listener(notice);
  }
}

export function showNotice(notice: Notice): void {
  tell(notice);
}

export function hideNotice(): void {
  tell(undefined);
}

// undefined hides the notice
export function onNotice(listener: NoticeListener): void {
  listeners.push(listener);
}
