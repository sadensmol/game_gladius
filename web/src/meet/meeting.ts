import { type OtherPlayer, type PlayerMessage, readMessage, type SharedCharacter, writeMessage } from './wire';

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

export type MeetingTransport = Meeting & { readonly destroy: () => void };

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

const ALONE: MeetingTransport = {
  others: () => [],
  here: () => undefined,
  away: () => undefined,
  giveFive: () => undefined,
  takeFives: () => [],
  destroy: () => undefined,
};

// connects at the first here(); without a browser connection it stays alone
export function serverMeeting(): MeetingTransport {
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
  let destroyed = false;
  let turnTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let detachSocket: (() => void) | undefined;

  const send = (): void => {
    if (destroyed || !isTurnOver || newest === undefined || newest === sent || socket?.readyState !== WebSocket.OPEN) {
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
    turnTimer = setTimeout(() => {
      if (destroyed) return;
      turnTimer = undefined;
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
    if (destroyed) return;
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
    if (destroyed) return;
    detachSocket?.();
    detachSocket = undefined;
    if (!hasWarned) {
      hasWarned = true;
      console.warn('the other players cannot be reached');
    }
    socket = undefined;
    sent = undefined;
    meet([]);
    retryTimer = setTimeout(() => {
      if (destroyed) return;
      retryTimer = undefined;
      connect();
    }, retryMs);
    retryMs = Math.min(2 * retryMs, LONGEST_RETRY_MS);
  };
  const connect = (): void => {
    if (destroyed) return;
    const opened = openSocket(address);
    socket = opened;
    if (opened === undefined) {
      retry();
      return;
    }
    const onOpen = (): void => {
      if (!destroyed && socket === opened) send();
    };
    const onMessage = (event: MessageEvent<unknown>): void => {
      if (!destroyed && socket === opened) takeMessage(event);
    };
    const onClose = (): void => {
      if (!destroyed && socket === opened) retry();
    };
    opened.addEventListener('open', onOpen);
    opened.addEventListener('message', onMessage);
    opened.addEventListener('close', onClose);
    detachSocket = () => {
      opened.removeEventListener('open', onOpen);
      opened.removeEventListener('message', onMessage);
      opened.removeEventListener('close', onClose);
    };
  };
  const tell = (message: PlayerMessage): void => {
    if (destroyed) return;
    newest = writeMessage(message);
    send();
  };

  return {
    others: () => others,
    here: (newPlace, character, busy = false) => {
      if (destroyed) return;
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
      if (destroyed) return;
      isBusy = true;
      waitingFive = undefined;
      place = undefined;
      meet([]);
      tell({ type: 'away' });
    },
    giveFive: (to) => {
      if (destroyed) return;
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
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      if (turnTimer !== undefined) clearTimeout(turnTimer);
      if (retryTimer !== undefined) clearTimeout(retryTimer);
      turnTimer = undefined;
      retryTimer = undefined;
      detachSocket?.();
      detachSocket = undefined;
      const retired = socket;
      socket = undefined;
      place = undefined;
      newest = undefined;
      sent = undefined;
      waitingFive = undefined;
      others = [];
      fives = [];
      retired?.close();
    },
  };
}
