export type Notice =
  | 'putOnKimono'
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
  | 'noKimono';

// of real time
export const NOTICE_MS: number = 0;

export function showNotice(_notice: Notice): void {}

export function hideNotice(): void {}

// undefined hides the notice
export function onNotice(_listener: (notice: Notice | undefined) => void): void {}
