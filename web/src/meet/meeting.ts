import { create } from '@bufbuild/protobuf';
import { GameClock } from '../game-clock';
import { saveInventory } from '../inventory-memory';
import type { AuthorityState, BootstrapSeed, GameplayIntent, IntentResult, OpenResult, OwnerSnapshot } from './gameplay';
import type { OtherPlayer, SessionState, SharedCharacter } from './wire';
import { toAppOpen, toAppOwner, toAppPlayers, toAppResult, toInventoryView, toWireCreate, toWireIntent } from './gameplay-codec';
import { readAuthorityFrame, writeAuthorityFrame } from './authority-wire';
import { savedInventoryIsBound } from './bootstrap';
import { OwnerAckSchema, ResumeGameSchema, OpenGameSchema, ProfileSchema, RosterRequestSchema, type ClientFrame } from './gen/gladius/meet/v2/meet_pb';
import { rosterName } from './name';
import { type PeerClock, peerSampleTime } from '../peer-motion';

export const MEETING_KEY = 'meeting';
export type Meeting = {
  readonly others: () => readonly OtherPlayer[];
  readonly here: (place: string, character: SharedCharacter, busy?: boolean) => void;
  readonly away: () => void;
  readonly giveFive: (to: number) => void;
  readonly takeFives: () => readonly number[];
  // on the performance.now() clock, when the positions of others() were true
  readonly othersSampledMs?: () => number | undefined;
};
export type MeetingTransport = Meeting & { readonly destroy: () => void };

export type RosterPlayer = { readonly id: number; readonly name?: string };

export type RosterPage = {
  readonly players: readonly RosterPlayer[];
  readonly nextAfter?: number;
};

export type GameSession = MeetingTransport & {
  readonly start: () => void;
  readonly stop: () => void;
  readonly session: () => SessionState | undefined;
  readonly initialize: (seed: BootstrapSeed) => void;
  readonly sendIntent: (intent: GameplayIntent) => number | undefined;
  readonly owner: () => OwnerSnapshot | undefined;
  readonly takeResults: () => readonly IntentResult[];
  readonly authority: () => AuthorityState;
  readonly setName: (name: string) => void;
  readonly requestRoster: (afterId?: number) => void;
  readonly roster: () => RosterPage | undefined;
  readonly rosterCursor: () => number | undefined;
  readonly roundTripMs?: () => number | undefined;
};

export function canHighFive({ pose, busy }: Pick<OtherPlayer, 'pose' | 'busy'>): boolean {
  return pose !== 'pushUp' && pose !== 'sit' && busy !== true;
}

type Pending = { readonly request: number; readonly generation: number; readonly entry: number; readonly intent: GameplayIntent; readonly bytes: Uint8Array;
  readonly sentMs?: number; readonly replayed?: boolean };
// a new round trip weighs this share of the measured one
const ROUND_TRIP_WEIGHT = 0.25;
const MAX_ROUND_TRIP_MS = 2000;
type Recovery =
  | { readonly format: 1; readonly kind: 'creating'; readonly startNonce: string }
  | { readonly format: 1; readonly kind: 'attached'; readonly generation: number; readonly confirmedSequence: number; readonly credential: string };

function decodeCapability(value: unknown): Uint8Array | undefined {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) return undefined;
  try {
    const decoded = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/') + '='), (letter) => letter.charCodeAt(0));
    return decoded.length === 32 && encodeCapability(decoded) === value ? decoded : undefined;
  } catch { return undefined; }
}
function encodeCapability(value: Uint8Array): string {
  return btoa(String.fromCharCode(...value)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
function recovery(): Recovery | undefined {
  try {
    const text = globalThis.sessionStorage?.getItem('gladius.authority');
    if (text === null || text === undefined) return undefined;
    const value: unknown = JSON.parse(text);
    if (value === null || typeof value !== 'object' || Reflect.get(value, 'format') !== 1) return undefined;
    if (Reflect.get(value, 'kind') === 'creating') {
      const nonce: unknown = Reflect.get(value, 'startNonce');
      return typeof nonce === 'string' && decodeCapability(nonce) !== undefined ? { format: 1, kind: 'creating', startNonce: nonce } : undefined;
    }
    const credential: unknown = Reflect.get(value, 'credential');
    const generation: unknown = Reflect.get(value, 'generation');
    const confirmedSequence: unknown = Reflect.get(value, 'confirmedSequence');
    if (Reflect.get(value, 'kind') === 'attached' && typeof credential === 'string' && decodeCapability(credential) !== undefined && typeof generation === 'number' && Number.isSafeInteger(generation) && generation > 0 && typeof confirmedSequence === 'number' && Number.isSafeInteger(confirmedSequence) && confirmedSequence > 0) return { format: 1, kind: 'attached', generation, confirmedSequence, credential };
  } catch { return undefined; }
  return undefined;
}
function storeRecovery(value: Recovery): void {
  try { globalThis.sessionStorage?.setItem('gladius.authority', JSON.stringify(value)); }
  catch { console.warn('cannot checkpoint game recovery'); }
}
function clearRecovery(): void {
  try { globalThis.sessionStorage?.removeItem('gladius.authority'); }
  catch { console.warn('cannot clear game recovery'); }
}

const FULL_RETRY_MS = 30_000;

export function serverMeeting(clock: GameClock = new GameClock()): GameSession {
  let managed = false;
  let seed: BootstrapSeed | undefined;
  let nonce: Uint8Array | undefined;
  let credential: Uint8Array | undefined;
  let receivedCapability = false;
  let running = false;
  let destroyed = false;
  let state: AuthorityState = { kind: 'standalone' };
  let socket: WebSocket | undefined;
  let detach: (() => void) | undefined;
  let name: string | undefined;
  let sentName: string | undefined;
  let page: RosterPage | undefined;
  let acceptedRosterCursor: number | undefined;
  let rosterRequest: { readonly id: number; readonly after: number } | undefined;
  let requestId = 0;
  let rosterTimeout: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let fullTimer: ReturnType<typeof setTimeout> | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;
  let resend: ReturnType<typeof setTimeout> | undefined;
  let ack: ReturnType<typeof setTimeout> | undefined;
  let retryMs = 1000;
  let view: OwnerSnapshot | undefined;
  let session: (SessionState & { readonly generation: number }) | undefined;
  let opened: OpenResult | undefined;
  let peers: readonly OtherPlayer[] = [];
  let fives: readonly number[] = [];
  let publicSequence = 0;
  let queue: Pending[] = [];
  let current: Pending | undefined;
  let results: readonly IntentResult[] = [];
  let waitingResults: readonly IntentResult[] = [];
  let nextRequest = 1;
  let suppressed = false;
  let sentTimes: number[] = [];
  let roundTripMs: number | undefined;
  let peerClock: PeerClock | undefined;
  let othersSampledMs: number | undefined;
  let savedInventory: string | undefined;
  let joinedCalendarMs: number | undefined;

  const transmit = (bytes: Uint8Array | undefined): boolean => {
    if (bytes === undefined || bytes.length > 512 || socket?.readyState !== WebSocket.OPEN) return false;
    const now = performance.now();
    sentTimes = sentTimes.filter((time) => now - time < 1000);
    if (sentTimes.length >= 20) return false;
    socket.send(Uint8Array.from(bytes));
    sentTimes.push(now);
    return true;
  };
  const armSilence = (): void => {
    clearTimeout(silence);
    silence = setTimeout(disconnect, 3000);
  };
  const save = (): void => {
    if (state.kind !== 'ready' || view === undefined) return;
    const inventory = toInventoryView(view);
    if (inventory !== undefined && JSON.stringify(inventory) !== savedInventory) { saveInventory(inventory); savedInventory = JSON.stringify(inventory); }
    if (credential !== undefined) storeRecovery({ format: 1, kind: 'attached', generation: view.generation, confirmedSequence: view.sequence, credential: encodeCapability(credential) });
    if (ack === undefined) ack = setTimeout(() => {
      ack = undefined;
      if (state.kind === 'ready' && view !== undefined) transmit(writeAuthorityFrame({ case: 'ownerAck', value: create(OwnerAckSchema, { generation: BigInt(view.generation), sequence: BigInt(view.sequence) }) }));
    }, 1000);
  };
  const flush = (): void => {
    if (state.kind !== 'ready' || socket?.readyState !== WebSocket.OPEN || view === undefined || current !== undefined) return;
    const previousLength = queue.length;
    queue = queue.filter((pending) => pending.generation === view?.generation && pending.entry === view?.entry);
    if (queue.length !== previousLength) nextRequest = view.appliedRequest + queue.length + 1;
    const pending = queue[0];
    if (pending === undefined || !transmit(pending.bytes)) return;
    current = { ...pending, sentMs: performance.now() };
    queue = queue.slice(1);
    clearTimeout(resend);
    resend = setTimeout(replay, 750);
  };
  const replay = (): void => {
    if (state.kind !== 'ready' || current === undefined) return;
    transmit(current.bytes);
    current = { ...current, replayed: true };
    resend = setTimeout(replay, 750);
  };
  const reconcile = (): void => {
    if (opened !== undefined && (opened.status === 'created' || opened.status === 'resumed') && receivedCapability && session !== undefined && view !== undefined && session.generation === opened.generation && view.generation === opened.generation && view.sequence >= opened.ownerSequence) {
      if (state.kind !== 'ready') {
        state = { kind: 'ready', generation: view.generation };
        nextRequest = view.appliedRequest + 1;
        retryMs = 1000;
      }
      save();
      if (name !== undefined && name !== sentName && transmit(writeAuthorityFrame({ case: 'profile', value: create(ProfileSchema, { name, generation: BigInt(view.generation) }) }))) sentName = name;
    }
    if (state.kind !== 'ready' || view === undefined) return;
    for (const result of waitingResults) {
      if (current === undefined || result.generation !== current.generation || result.request !== current.request || result.generation !== view.generation) continue;
      if (result.status === 'resync') {
        queue = []; current = undefined; nextRequest = view.appliedRequest + 1; clearTimeout(resend);
        results = [...results, result];
      } else if (view.sequence >= result.ownerSequence && view.appliedRequest >= result.request) {
        if (current.sentMs !== undefined && current.replayed !== true) {
          const measured = Math.min(MAX_ROUND_TRIP_MS, Math.max(0, performance.now() - current.sentMs));
          roundTripMs = roundTripMs === undefined ? measured : roundTripMs + (measured - roundTripMs) * ROUND_TRIP_WEIGHT;
        }
        current = undefined;
        clearTimeout(resend);
        results = [...results, result];
      }
    }
    waitingResults = waitingResults.filter((result) => current !== undefined && result.request === current.request);
    flush();
  };
  const receive = (bytes: Uint8Array): void => {
    const frame = readAuthorityFrame(bytes);
    if (frame === undefined) return;
    switch (frame.payload.case) {
      case 'session': {
        const value = frame.payload.value;
        const generation = Number(value.generation);
        if (!Number.isSafeInteger(generation) || generation < 1 || !/^[0-9a-f]{32}$/.test(value.epoch) || value.sequence < 1n || value.sequence > BigInt(Number.MAX_SAFE_INTEGER) || value.gameTimeMs === undefined || !Number.isFinite(value.gameTimeMs) || value.gameTimeMs < 480000 || (value.mode !== 1 && value.mode !== 2)) return;
        if (session !== undefined && (generation !== session.generation || value.epoch !== session.epoch || Number(value.sequence) <= session.sequence)) return;
        if (view !== undefined && generation < view.generation) return;
        session = { generation, epoch: value.epoch, sequence: Number(value.sequence), gameTimeMs: value.gameTimeMs, mode: value.mode === 1 ? 'solo' : 'shared' };
        clock.applySession(session, joinedCalendarMs);
        joinedCalendarMs = undefined;
        armSilence();
        reconcile();
        break;
      }
      case 'ownerSnapshot': {
        const value = toAppOwner(frame.payload.value);
        if (value === undefined || (session !== undefined && value.generation !== session.generation) || (view !== undefined && value.sequence <= view.sequence) || (view !== undefined && value.generation === view.generation && (value.entry < view.entry || value.appliedRequest < view.appliedRequest))) return;
        if (frame.payload.value.resumeCredential !== undefined && frame.payload.value.resumeCredential.length !== 32) return;
        if (view?.entry !== value.entry || view.generation !== value.generation) { peers = []; fives = []; peerClock = undefined; othersSampledMs = undefined; }
        if (value.paused) fives = [];
        view = value;
        const capability = frame.payload.value.resumeCredential;
        if (capability !== undefined && capability.length === 32) { credential = Uint8Array.from(capability); receivedCapability = true; }
        armSilence();
        reconcile();
        break;
      }
      case 'openResult': {
        const value = toAppOpen(frame.payload.value);
        if (value === undefined) return;
        if (value.status !== 'created' && value.status !== 'resumed') {
          if (value.status === 'expired' || (value.status === 'invalidSeed' && credential === undefined)) {
            clearRecovery();
            credential = undefined;
            nonce = undefined;
          }
          state = { kind: 'refused', status: value.status };
          queue = []; current = undefined; peers = []; fives = [];
          clearTimeout(silence); clearTimeout(resend);
          if (value.status === 'full') { clearTimeout(fullTimer); fullTimer = setTimeout(retryFull, FULL_RETRY_MS); }
          return;
        }
        opened = value;
        armSilence();
        reconcile();
        break;
      }
      case 'intentResult': {
        const value = toAppResult(frame.payload.value);
        if (value === undefined || state.kind !== 'ready' || value.generation !== state.generation || current?.request !== value.request) return;
        waitingResults = [value];
        reconcile();
        break;
      }
      case 'players': {
        const value = toAppPlayers(frame.payload.value);
        if (value === undefined || state.kind !== 'ready' || view === undefined || suppressed || value.generation !== view.generation || value.entry !== view.entry || value.sequence <= publicSequence) return;
        publicSequence = value.sequence;
        peers = value.players;
        ({ clock: peerClock, atMs: othersSampledMs } = peerSampleTime(peerClock, performance.now()));
        fives = fives.filter((id) => peers.some((peer) => peer.id === id && canHighFive(peer)));
        break;
      }
      case 'five': {
        const value = frame.payload.value;
        if (state.kind !== 'ready' || view === undefined || view.paused || value.generation !== BigInt(view.generation) || value.entry !== BigInt(view.entry) || value.publicSequence < 1n || value.publicSequence > BigInt(publicSequence) || view.actor.pose === 'sit' || view.actor.pose === 'pushUp' || !peers.some((peer) => peer.id === Number(value.from) && canHighFive(peer))) return;
        fives = [...fives, Number(value.from)];
        break;
      }
      case 'roster': {
        const value = frame.payload.value;
        const request = rosterRequest;
        if (state.kind !== 'ready' || view === undefined || request === undefined || value.generation !== BigInt(view.generation) || value.requestId !== BigInt(request.id) || value.players.length > 20) return;
        const players: RosterPlayer[] = [];
        let previous = request.after;
        for (const player of value.players) {
          const id = Number(player.id);
          if (!Number.isSafeInteger(id) || id <= previous || (player.name !== '' && rosterName(player.name) !== player.name)) return;
          players.push({ id, ...(player.name === '' ? {} : { name: player.name }) });
          previous = id;
        }
        const next = Number(value.nextAfterId ?? 0n);
        if (!Number.isSafeInteger(next) || next < 0 || (next !== 0 && (players.length === 0 || next !== previous))) return;
        page = { players, ...(next === 0 ? {} : { nextAfter: next }) };
        acceptedRosterCursor = request.after;
        rosterRequest = undefined;
        clearTimeout(rosterTimeout); rosterTimeout = undefined;
        break;
      }
    }
  };
  const disconnect = (): void => {
    const previous = socket;
    socket = undefined;
    detach?.(); detach = undefined;
    clearTimeout(silence); clearTimeout(resend); clearTimeout(ack);
    silence = undefined; resend = undefined; ack = undefined;
    session = undefined; opened = undefined; receivedCapability = false; joinedCalendarMs = undefined;
    peers = []; fives = []; queue = []; current = undefined; waitingResults = []; publicSequence = 0;
    roundTripMs = undefined; peerClock = undefined; othersSampledMs = undefined;
    page = undefined;
    acceptedRosterCursor = undefined;
    rosterRequest = undefined;
    clearTimeout(rosterTimeout);
    rosterTimeout = undefined;
    sentName = undefined;
    clock.disconnect();
    if (managed && state.kind !== 'refused') state = { kind: 'recovering' };
    if (previous !== undefined && previous.readyState !== WebSocket.CLOSED) previous.close();
    if (running && managed && !destroyed && state.kind !== 'refused' && retryTimer === undefined) {
      retryTimer = setTimeout(() => { retryTimer = undefined; connect(); }, retryMs);
      retryMs = Math.min(30000, retryMs * 2);
    }
  };
  const retryFull = (): void => {
    fullTimer = undefined;
    if (!running || destroyed || state.kind !== 'refused' || state.status !== 'full') return;
    state = { kind: 'recovering' };
    disconnect();
    clearTimeout(retryTimer); retryTimer = undefined;
    connect();
  };
  const connect = (): void => {
    if (!running || !managed || destroyed || socket !== undefined || state.kind === 'refused' || typeof location === 'undefined' || typeof WebSocket === 'undefined') return;
    let openedSocket: WebSocket;
    try { openedSocket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/meet`); }
    catch { disconnect(); return; }
    socket = openedSocket;
    sentTimes = [];
    openedSocket.binaryType = 'arraybuffer';
    const onOpen = (): void => {
      if (socket !== openedSocket || !running || destroyed) return;
      let open;
      if (credential !== undefined) {
        joinedCalendarMs = undefined;
        open = create(OpenGameSchema, { request: { case: 'resume', value: create(ResumeGameSchema, { credential, confirmedSequence: BigInt(view?.sequence ?? initialSequence) }) } });
      } else if (seed !== undefined && nonce !== undefined) {
        joinedCalendarMs = seed.soloTimeMs;
        open = toWireCreate(seed, nonce);
      }
      if (open === undefined || !transmit(writeAuthorityFrame({ case: 'openGame', value: open }))) { disconnect(); return; }
      armSilence();
    };
    const onMessage = ({ data }: MessageEvent<unknown>): void => {
      if (socket !== openedSocket || destroyed || !running || !(data instanceof ArrayBuffer)) return;
      receive(new Uint8Array(data));
    };
    const onClose = (): void => { if (socket === openedSocket && !destroyed) disconnect(); };
    openedSocket.addEventListener('open', onOpen);
    openedSocket.addEventListener('message', onMessage);
    openedSocket.addEventListener('close', onClose);
    detach = () => { openedSocket.removeEventListener('open', onOpen); openedSocket.removeEventListener('message', onMessage); openedSocket.removeEventListener('close', onClose); };
  };
  let initialSequence = 0;
  const sendIntent = (intent: GameplayIntent): number | undefined => {
    if (state.kind !== 'ready' || view === undefined || destroyed || !running || queue.length + (current === undefined ? 0 : 1) >= 16 || !Number.isSafeInteger(nextRequest) || nextRequest < 1) return undefined;
    if (view.paused && intent.kind !== 'pause' && intent.kind !== 'resume' && intent.kind !== 'edit-profile' && intent.kind !== 'hydration-suspend' && intent.kind !== 'hydration-continue') return undefined;
    const waiting = queue.at(-1);
    if (intent.kind === 'move' && waiting?.intent.kind === 'move' && waiting.generation === view.generation && waiting.entry === view.entry) {
      const replacement = toWireIntent(intent, waiting);
      const replacementBytes = replacement === undefined ? undefined : writeAuthorityFrame({ case: 'intent', value: replacement });
      if (replacementBytes === undefined) return undefined;
      queue = [...queue.slice(0, -1), { generation: waiting.generation, request: waiting.request, entry: waiting.entry, intent, bytes: replacementBytes }];
      flush();
      return waiting.request;
    }
    const header = { generation: view.generation, request: nextRequest, entry: view.entry };
    const payload = toWireIntent(intent, header);
    if (payload === undefined) return undefined;
    const bytes = writeAuthorityFrame({ case: 'intent', value: payload });
    if (bytes === undefined) return undefined;
    queue = [...queue, { ...header, intent, bytes }];
    nextRequest++;
    flush();
    return header.request;
  };
  return {
    initialize: (value) => {
      if (managed || destroyed) return;
      managed = true; state = { kind: 'opening' }; seed = value;
      const record = recovery();
      if (record?.kind === 'attached') { credential = decodeCapability(record.credential); initialSequence = record.confirmedSequence; }
      else {
        if (!savedInventoryIsBound()) { clearRecovery(); state = { kind: 'refused', status: 'invalidSeed' }; return; }
        nonce = record?.kind === 'creating' ? decodeCapability(record.startNonce) : undefined;
        if (nonce === undefined) {
          try { nonce = crypto.getRandomValues(new Uint8Array(32)); }
          catch { state = { kind: 'refused', status: 'notReady' }; return; }
        }
        if (toWireCreate(value, nonce) === undefined) { clearRecovery(); nonce = undefined; state = { kind: 'refused', status: 'invalidSeed' }; return; }
        storeRecovery({ format: 1, kind: 'creating', startNonce: encodeCapability(nonce) });
      }
      connect();
    },
    start: () => {
      if (destroyed) return;
      running = true;
      if (state.kind === 'refused' && state.status === 'full') state = { kind: 'recovering' };
      connect();
    },
    stop: () => { running = false; clearTimeout(retryTimer); retryTimer = undefined; clearTimeout(fullTimer); fullTimer = undefined; disconnect(); },
    destroy: () => { destroyed = true; running = false; clearTimeout(retryTimer); retryTimer = undefined; clearTimeout(fullTimer); fullTimer = undefined; disconnect(); },
    session: () => session === undefined ? undefined : { epoch: session.epoch, sequence: session.sequence, mode: session.mode, gameTimeMs: session.gameTimeMs },
    setName: (value) => {
      if (destroyed) return;
      const accepted = rosterName(value);
      if (accepted === undefined || accepted === name) return;
      name = accepted;
      reconcile();
    },
    requestRoster: (afterId = 0) => {
      if (destroyed || !running || state.kind !== 'ready' || view === undefined || rosterRequest !== undefined || !Number.isSafeInteger(afterId) || afterId < 0 || requestId === Number.MAX_SAFE_INTEGER) return;
      const id = requestId + 1;
      if (!transmit(writeAuthorityFrame({ case: 'rosterRequest', value: create(RosterRequestSchema, { generation: BigInt(view.generation), requestId: BigInt(id), afterId: BigInt(afterId) }) }))) return;
      requestId = id;
      rosterRequest = { id, after: afterId };
      rosterTimeout = setTimeout(() => { rosterRequest = undefined; page = undefined; acceptedRosterCursor = undefined; rosterTimeout = undefined; }, 3000);
    },
    roster: () => page === undefined ? undefined : { players: page.players.map((player) => ({ ...player })), ...(page.nextAfter === undefined ? {} : { nextAfter: page.nextAfter }) },
    rosterCursor: () => acceptedRosterCursor,
    owner: () => view,
    authority: () => ({ ...state }),
    sendIntent,
    takeResults: () => { const taken = results; results = []; return taken; },
    others: () => peers,
    here: () => { suppressed = false; },
    away: () => { suppressed = true; peers = []; fives = []; },
    giveFive: (to) => { if (peers.some((peer) => peer.id === to && canHighFive(peer))) sendIntent({ kind: 'five', to }); },
    takeFives: () => { const taken = fives; fives = []; return taken; },
    othersSampledMs: () => othersSampledMs,
    roundTripMs: () => roundTripMs,
  };
}
