import { GameClock } from '../game-clock';
import type { AuthorityState, BootstrapSeed, GameplayIntent, IntentResult, OwnerSnapshot } from './gameplay';
import { decodeServerMessage, encodePlayerMessage, type OtherPlayer, type PlayerMessage, type ServerMessage, type SessionState, type SharedCharacter } from './wire';

export const MEETING_KEY = 'meeting';

export type Meeting = {
  readonly others: () => readonly OtherPlayer[];
  readonly here: (place: string, character: SharedCharacter, busy?: boolean) => void;
  readonly away: () => void;
  readonly giveFive: (to: number) => void;
  readonly takeFives: () => readonly number[];
};

export type MeetingTransport = Meeting & { readonly destroy: () => void };

export type GameSession = MeetingTransport & {
  readonly start: () => void;
  readonly stop: () => void;
  readonly session: () => SessionState | undefined;
  readonly initialize: (seed: BootstrapSeed) => void;
  readonly sendIntent: (intent: GameplayIntent) => number | undefined;
  readonly owner: () => OwnerSnapshot | undefined;
  readonly takeResults: () => readonly IntentResult[];
  readonly authority: () => AuthorityState;
};

export function canHighFive({ pose, busy }: Pick<OtherPlayer, 'pose' | 'busy'>): boolean {
  return pose !== 'pushUp' && busy !== true;
}

export function serverMeeting(clock: GameClock = new GameClock()): GameSession {
  let socket: WebSocket | undefined;
  let running = false;
  let destroyed = false;
  let detachSocket: (() => void) | undefined;
  let state: SessionState | undefined;
  let pendingPeers: Extract<ServerMessage, { readonly type: 'players' }> | undefined;
  let others: readonly OtherPlayer[] = [];
  let fives: readonly number[] = [];
  let waitingFive: number | undefined;
  let place: string | undefined;
  let character: SharedCharacter | undefined;
  let isBusy = false;
  let entry = 0;
  let hasEntered = false;
  let newest: Uint8Array | undefined;
  let sent: string | undefined;
  let turn: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;
  let pulse: ReturnType<typeof setInterval> | undefined;
  let retryMs = 1_000;
  let warned = false;

  const meet = (players: readonly OtherPlayer[]): void => {
    others = players;
    if (isBusy || !players.some((player) => player.id === waitingFive && canHighFive(player))) waitingFive = undefined;
    fives = fives.filter((id) => !isBusy && players.some((player) => player.id === id && canHighFive(player)));
  };
  const send = (message: PlayerMessage): void => {
    if (destroyed) return;
    const bytes = encodePlayerMessage(message);
    if (bytes.length !== 0 && socket?.readyState === WebSocket.OPEN) socket.send(Uint8Array.from(bytes));
  };
  const flush = (): void => {
    if (destroyed || turn !== undefined || newest === undefined || socket?.readyState !== WebSocket.OPEN) return;
    const key = newest.join(',');
    if (key === sent) return;
    socket.send(Uint8Array.from(newest));
    sent = key;
    turn = setTimeout(() => { turn = undefined; flush(); }, 100);
    if (waitingFive !== undefined) {
      if (!isBusy && others.some((player) => player.id === waitingFive && canHighFive(player))) send({ type: 'five', to: waitingFive });
      waitingFive = undefined;
    }
  };
  const tell = (): void => {
    if (destroyed) return;
    newest = encodePlayerMessage(place === undefined || character === undefined ? { type: 'away' } :
      { ...character, type: 'here', place, ...(entry === 0 ? {} : { entry }), ...(isBusy && character.pose !== 'pushUp' ? { busy: true } : {}) });
    flush();
  };
  const retry = (): void => {
    const old = socket;
    socket = undefined;
    detachSocket?.();
    detachSocket = undefined;
    clearInterval(pulse);
    clearTimeout(silence);
    clearTimeout(turn);
    pulse = undefined;
    silence = undefined;
    turn = undefined;
    state = undefined;
    pendingPeers = undefined;
    sent = undefined;
    waitingFive = undefined;
    fives = [];
    meet([]);
    clock.disconnect();
    if (old !== undefined && old.readyState !== WebSocket.CLOSED) old.close();
    if (destroyed || !running || retryTimer !== undefined) return;
    if (!warned) { warned = true; console.warn('the other players cannot be reached'); }
    retryTimer = setTimeout(() => { retryTimer = undefined; connect(); }, retryMs);
    retryMs = Math.min(retryMs * 2, 30_000);
  };
  const connect = (): void => {
    if (destroyed || !running || socket !== undefined || typeof location === 'undefined' || typeof WebSocket === 'undefined') return;
    let opened: WebSocket;
    try { opened = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/meet`); }
    catch { retry(); return; }
    socket = opened;
    opened.binaryType = 'arraybuffer';
    let joinCalendarMs: number | undefined;
    const onOpen = (): void => {
      if (destroyed || socket !== opened || !running) return;
      joinCalendarMs = clock.totalMs();
      send({ type: 'join', soloTimeMs: joinCalendarMs });
      if (place !== undefined) tell();
      pulse = setInterval(() => {
        if (state?.mode === 'solo') send({ type: 'solo-clock', gameTimeMs: clock.totalMs() });
      }, 1_000);
    };
    const onMessage = ({ data }: MessageEvent<unknown>): void => {
      if (destroyed || socket !== opened || !running || !(data instanceof ArrayBuffer)) return;
      const message = decodeServerMessage(new Uint8Array(data));
      if (message === undefined) return;
      if (message.type === 'session') {
        if (state !== undefined && (message.epoch !== state.epoch || message.sequence <= state.sequence)) return;
        const { type: _type, ...accepted } = message;
        state = accepted;
        clock.applySession(accepted, joinCalendarMs);
        if (pendingPeers !== undefined && place !== undefined && (pendingPeers.entry ?? 0) === entry) meet(pendingPeers.players);
        pendingPeers = undefined;
        retryMs = 1_000;
        clearTimeout(silence);
        silence = accepted.mode === 'shared' ? setTimeout(retry, 3_000) : undefined;
        return;
      }
      if (state === undefined) {
        if (message.type === 'players' && place !== undefined && (message.entry ?? 0) === entry) pendingPeers = message;
        return;
      }
      if (place === undefined || (message.entry ?? 0) !== entry) return;
      if (message.type === 'players') meet(message.players);
      else if (!isBusy && others.some((player) => player.id === message.from && canHighFive(player))) fives = [...fives, message.from];
    };
    const onClose = (): void => { if (!destroyed && socket === opened) retry(); };
    opened.addEventListener('open', onOpen);
    opened.addEventListener('message', onMessage);
    opened.addEventListener('close', onClose);
    detachSocket = () => {
      opened.removeEventListener('open', onOpen);
      opened.removeEventListener('message', onMessage);
      opened.removeEventListener('close', onClose);
    };
  };
  const start = (): void => {
    if (destroyed || running) return;
    running = true;
    connect();
  };

  return {
    initialize: (_seed) => {},
    sendIntent: (_intent) => undefined,
    owner: () => undefined,
    takeResults: () => [],
    authority: () => ({ kind: 'opening' }),
    start,
    stop: () => {
      running = false;
      clearTimeout(retryTimer);
      retryTimer = undefined;
      retry();
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      running = false;
      clearTimeout(retryTimer);
      retryTimer = undefined;
      retry();
      place = undefined;
      character = undefined;
      newest = undefined;
    },
    session: () => state === undefined ? undefined : { ...state },
    others: () => others,
    here: (newPlace, nextCharacter, busy = false) => {
      if (destroyed) return;
      character = nextCharacter;
      isBusy = busy || character.pose === 'pushUp';
      if (isBusy) { fives = []; waitingFive = undefined; }
      if (place !== newPlace) {
        if (hasEntered) entry += 1;
        hasEntered = true;
        place = newPlace;
        pendingPeers = undefined;
        waitingFive = undefined;
        meet([]);
      }
      start();
      tell();
    },
    away: () => {
      if (destroyed) return;
      isBusy = true;
      place = undefined;
      pendingPeers = undefined;
      waitingFive = undefined;
      fives = [];
      meet([]);
      tell();
    },
    giveFive: (to) => {
      if (destroyed || isBusy || place === undefined || socket?.readyState !== WebSocket.OPEN || !others.some((player) => player.id === to && canHighFive(player))) return;
      if (newest !== undefined && newest.join(',') !== sent) { waitingFive = to; flush(); }
      else send({ type: 'five', to });
    },
    takeFives: () => { const taken = fives; fives = []; return taken; },
  };
}
