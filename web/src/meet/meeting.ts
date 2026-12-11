import { type OtherPlayer, type PlayerMessage, readMessage, type SharedCharacter, writeMessage } from './wire';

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

const ALONE: Meeting = {
  others: () => [],
  here: () => undefined,
  away: () => undefined,
  giveFive: () => undefined,
  takeFives: () => [],
};

// connects at the first here(); without a browser connection it stays alone
export function serverMeeting(): Meeting {
  const address = serverAddress();
  if (address === undefined) {
    return ALONE;
  }
  let socket: WebSocket | undefined;
  let others: readonly OtherPlayer[] = [];
  let fives: readonly number[] = [];
  let place: string | undefined;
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
    setTimeout(() => {
      isTurnOver = true;
      send();
    }, TURN_MS);
  };
  const meet = (players: readonly OtherPlayer[]): void => {
    others = players;
    fives = fives.filter((id) => players.some((player) => player.id === id));
  };
  const takeMessage = ({ data }: MessageEvent<unknown>): void => {
    const message = typeof data === 'string' ? readMessage(data) : undefined;
    if (message === undefined || place === undefined || (message.entry ?? 0) !== entry) {
      return;
    }
    retryMs = FIRST_RETRY_MS;
    if (message.type === 'players') {
      meet(message.players);
    } else if (others.some(({ id }) => id === message.from)) {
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
    others: () => others,
    here: (newPlace, character) => {
      if (newPlace !== place) {
        if (hasEntered) entry += 1;
        hasEntered = true;
        place = newPlace;
        meet([]);
      }
      if (!hasStarted) {
        hasStarted = true;
        connect();
      }
      tell({ ...character, type: 'here', place: newPlace, entry: entry === 0 ? undefined : entry });
    },
    away: () => {
      place = undefined;
      meet([]);
      tell({ type: 'away' });
    },
    giveFive: (to) => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(writeMessage({ type: 'five', to }));
      }
    },
    takeFives: () => {
      const taken = fives;
      fives = [];
      return taken;
    },
  };
}
