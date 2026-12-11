import type { OtherPlayer, SharedCharacter } from './wire';

// the key in the game registry
export const MEETING_KEY = 'meeting';

// the other players in the place where the character is
export type Meeting = {
  // none without a connection
  readonly others: () => readonly OtherPlayer[];
  readonly here: (place: string, character: SharedCharacter) => void;
  readonly away: () => void;
  readonly giveFive: (to: number) => void;
  // the ids of the players who gave a high five since the last call
  readonly takeFives: () => readonly number[];
};

// connects at the first here(); without a browser connection it stays alone
export function serverMeeting(): Meeting {
  return {
    others: () => [],
    here: () => undefined,
    away: () => undefined,
    giveFive: () => undefined,
    takeFives: () => [],
  };
}
