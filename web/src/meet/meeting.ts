import type { GameClock } from '../game-clock';
import { type OtherPlayer, type PlayerMessage, readMessage, type SessionState, type SharedCharacter, writeMessage } from './wire';

// the key in the game registry
export const MEETING_KEY = 'meeting';

// the other players in the place where the character is
export type Meeting = {
  // none without a connection
  readonly others: () => readonly OtherPlayer[];
  readonly here: (place: string, character: SharedCharacter, busy?: boolean) => void;
  readonly away: () => void;
  readonly giveFive: (to: number) => void;
  // the ids of the players who gave a high five since the last call
  readonly takeFives: () => readonly number[];
};

export type GameSession = Meeting & {
  readonly start: () => void;
  readonly stop: () => void;
  readonly session: () => SessionState | undefined;
};

export function canHighFive({ pose, busy }: Pick<OtherPlayer, 'pose' | 'busy'>): boolean {
  return pose !== 'pushUp' && busy !== true;
}

// at most ten messages a second about this player
const TURN_MS = 100;
const FIRST_RETRY_MS = 1_000;
const LONGEST_RETRY_MS = 30_000;

// undefined where there is no page of a server, as in a test
function serverAddress(): string | undefined {
  if (typeof location === 'undefined' || typeof WebSocket === 'undefined') {
    return undefined;
  }
  return `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/meet`;
}

function openSocket(address: string): WebSocket | undefined {
  try {
    return new WebSocket(address);
  } catch {
    return undefined;
  }
}

const ALONE: GameSession = {
  others: () => [],
  here: () => undefined,
  away: () => undefined,
  giveFive: () => undefined,
  takeFives: () => [],
  start: () => undefined,
  stop: () => undefined,
  session: () => undefined,
};

// connects at the first here(); without a browser connection it stays alone
export function serverMeeting(_clock?: GameClock): GameSession {
  const address = serverAddress();
  if (address === undefined) {
    return ALONE;
  }
  let socket: WebSocket | undefined;
  let others: readonly OtherPlayer[] = [];
  let fives: readonly number[] = [];
  let waitingFive: number | undefined;
  let place: string | undefined;
  let isBusy = false;
  let entry = 0;
  let hasEntered = false;
  // the newest message about this player, and the last one that the server has got
  let newest: string | undefined;
  let sent: string | undefined;
  let isTurnOver = true;
  let hasStarted = false;
  let hasWarned = false;
  let retryMs = FIRST_RETRY_MS;

  const send = (): void => {
    if (!isTurnOver || newest === undefined || newest === sent || socket?.readyState !== WebSocket.OPEN) {
      return;
    }
    socket.send(newest);
    sent = newest;
    isTurnOver = false;
    if (waitingFive !== undefined) {
      if (!isBusy && others.some((player) => player.id === waitingFive && canHighFive(player))) {
        socket.send(writeMessage({ type: 'five', to: waitingFive }));
      }
      waitingFive = undefined;
    }
    setTimeout(() => {
      isTurnOver = true;
      send();
    }, TURN_MS);
  };
  const meet = (players: readonly OtherPlayer[]): void => {
    others = players;
    if (isBusy || !players.some((player) => player.id === waitingFive && canHighFive(player))) waitingFive = undefined;
    fives = fives.filter((id) => !isBusy && players.some((player) => player.id === id && canHighFive(player)));
  };
  const takeMessage = ({ data }: MessageEvent<unknown>): void => {
    const message = typeof data === 'string' ? readMessage(data) : undefined;
    if (message === undefined || place === undefined || (message.entry ?? 0) !== entry) {
      return;
    }
    retryMs = FIRST_RETRY_MS;
    if (message.type === 'players') {
      meet(message.players);
    } else if (!isBusy && others.some((player) => player.id === message.from && canHighFive(player))) {
      fives = [...fives, message.from];
    }
  };
  const retry = (): void => {
    if (!hasWarned) {
      hasWarned = true;
      console.warn('the other players cannot be reached');
    }
    socket = undefined;
    sent = undefined;
    meet([]);
    setTimeout(connect, retryMs);
    retryMs = Math.min(2 * retryMs, LONGEST_RETRY_MS);
  };
  const connect = (): void => {
    const opened = openSocket(address);
    socket = opened;
    if (opened === undefined) {
      retry();
      return;
    }
    opened.addEventListener('open', () => {
      if (socket === opened) send();
    });
    opened.addEventListener('message', (event) => {
      if (socket === opened) takeMessage(event);
    });
    opened.addEventListener('close', () => {
      if (socket === opened) retry();
    });
  };
  const tell = (message: PlayerMessage): void => {
    newest = writeMessage(message);
    send();
  };

  return {
    start: () => undefined,
    stop: () => undefined,
    session: () => undefined,
    others: () => others,
    here: (newPlace, character, busy = false) => {
      isBusy = busy || character.pose === 'pushUp';
      if (isBusy) {
        fives = [];
        waitingFive = undefined;
      }
      if (newPlace !== place) {
        waitingFive = undefined;
        if (hasEntered) entry += 1;
        hasEntered = true;
        place = newPlace;
        meet([]);
      }
      if (!hasStarted) {
        hasStarted = true;
        connect();
      }
      tell({ ...character, type: 'here', place: newPlace, entry: entry === 0 ? undefined : entry, busy: busy && character.pose !== 'pushUp' ? true : undefined });
    },
    away: () => {
      isBusy = true;
      waitingFive = undefined;
      place = undefined;
      meet([]);
      tell({ type: 'away' });
    },
    giveFive: (to) => {
      if (!isBusy && place !== undefined && others.some((player) => player.id === to && canHighFive(player)) && socket?.readyState === WebSocket.OPEN) {
        if (newest !== sent) {
          waitingFive = to;
          send();
        } else {
          socket.send(writeMessage({ type: 'five', to }));
        }
      }
    },
    takeFives: () => {
      const taken = fives;
      fives = [];
      return taken;
    },
  };
}
