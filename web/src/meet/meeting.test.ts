import { afterEach, assert, beforeEach, expect, it, vi, describe } from 'vitest';
import { encode, AuthoritySocket, client, PUBLIC_PEER, ready, SNAPSHOT, APP_SEED, call, SESSION as AUTH_SESSION, view } from '../test-support/authority-harness';
import { type GameplayProfile, type BootstrapSeed, type PlaceState } from './gameplay';
import { type OtherPlayer, type SharedCharacter } from './wire';
import { GameClock } from '../game-clock';
import { serverMeeting, type Meeting } from './meeting';
import { EPOCH, BOY_PLAYER, FakeMeeting, live, meetIn, otherBodies, otherHands } from '../test-support/meet-server';
import { TRAIN_DOORS_OPEN } from '../assets';
import { buttonLayout, type HandButton, type RoomName, handPlace, type RoomPerson } from '../scenes/training';
import { characterLook } from '../character-look';
import { type StandingPerson } from '../scenes/person-place';
import { roomScale } from '../scenes/room-geometry';
import { TEXTS } from '../texts';
import { boxOf, FakeGame, goThroughTrainDoors, use, isHandAt, walkTo } from '../test-support/fake-game';
import { englishDevice, SchoolGame } from '../test-support/school-harness';
import { GameSettingsScene } from '../scenes/game-settings';
import { GAME_SETTINGS_SCENE_KEY } from '../scenes/scene-keys';
import { BufferedSocket, sessionFrame } from '../test-support/combined-game';
import { onNotice, type Notice } from '../notices';
import { comeInWithSettings } from '../test-support/scene-helpers';
import { addOthers, type OthersStage } from '../scenes/others';
import { create, toBinary } from '@bufbuild/protobuf';
import { ServerFrameSchema } from './gen/gladius/meet/v2/meet_pb';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) {} },
}));

describe('meeting', () => {
const ME: SharedCharacter = { x: 0.5, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('waits for membership before applying an early current-entry snapshot', () => {
  const { session: meeting, socket } = client();
  try {
    socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
    expect(meeting.others()).toEqual([]);
    ready(socket);
    socket.receive({ players: { generation: 1, sequence: 2, players: [PUBLIC_PEER] } });
    expect(meeting.others()).toMatchObject([{ id: 7, x: 0.25 }]);
    meeting.stop();
  } finally { meeting.destroy(); }
});

it('adopts current combat while paused without enabling writes or using a managed recovery fallback', () => {
  const { session, socket } = client();
  try {
    ready(socket);
    socket.raw(toBinary(ServerFrameSchema, create(ServerFrameSchema, { version: 2, payload: { case: 'players',
      value: { generation: 1n, sequence: 1n, entry: 0n, players: [{ id: 7n, character: {
        ...PUBLIC_PEER.character, busy: true,
        combat: { id: 9n, role: 1, move: 2, phase: 1, elapsedMs: 100, durationMs: 1950 },
      } }] } } })));
    expect(session.others()).toMatchObject([{ id: 7, combat: { id: 9, move: 'single-leg', phase: 'windup' } }]);
    socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, paused: true } });
    expect(session.sendIntent({ kind: 'combat-use', slot: 'attack', targetId: 7 })).toBeUndefined();
    expect(session.others()).toMatchObject([{ combat: { id: 9 } }]);
    socket.close();
    expect(session.authority()).toMatchObject({ kind: 'recovering' });
    expect(session.others()).toEqual([]);
    expect(session.sendIntent({ kind: 'combat-use', slot: 'attack' })).toBeUndefined();
  } finally { session.destroy(); }
});

it('keeps confirmed combat when stale or malformed public updates arrive', () => {
  const { session, socket } = client();
  try {
    ready(socket);
    for (const [generation, entry, sequence, id, elapsedMs] of [
      [1n, 0n, 2n, 9n, 100],
      [1n, 0n, 1n, 8n, 50],
      [2n, 0n, 3n, 10n, 100],
      [1n, 1n, 3n, 10n, 100],
      [1n, 0n, 3n, 10n, 900],
    ] as const) {
      socket.raw(toBinary(ServerFrameSchema, create(ServerFrameSchema, { version: 2, payload: { case: 'players',
        value: { generation, sequence, entry, players: [{ id: 7n, character: { ...PUBLIC_PEER.character, busy: true,
          combat: { id, role: 1, move: 2, phase: 1, elapsedMs, durationMs: 1950 },
        } }] } } })));
      expect(session.others()).toMatchObject([{ id: 7, combat: { id: 9, elapsedMs: 100, phase: 'windup' } }]);
    }
  } finally { session.destroy(); }
});

it.each(['another place', 'the same place after leaving'])('rejects snapshots from a previous entry into %s', (transition) => {
  const { session: meeting, socket } = client();
  try {
    ready(socket);
    socket.receive({ players: { generation: 1, sequence: 1, entry: 0, players: [PUBLIC_PEER] } });
    expect(meeting.others()).toMatchObject([{ id: 7, x: 0.25 }]);

    if (transition === 'another place') {
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, entry: 1 } });
    } else {
      meeting.away();
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, entry: 1 } });
      meeting.here('samgori', ME);
    }
    socket.receive({ players: { generation: 1, sequence: 2, entry: 0, players: [PUBLIC_PEER] } });
    expect(meeting.others(), 'old snapshot before the new entry arrives').toEqual([]);
    socket.receive({ players: { generation: 1, sequence: 3, entry: 1, players: [PUBLIC_PEER] } });
    expect(meeting.others(), 'the current entry').toMatchObject([{ id: 7, x: 0.25 }]);
    socket.receive({ players: { generation: 1, sequence: 4, entry: 0, players: [] } });
    socket.receive({ five: { generation: 1, publicSequence: 4, entry: 0, from: 7 } });
    expect(meeting.others(), 'old empty snapshot after the new entry').toMatchObject([{ id: 7, x: 0.25 }]);
    expect(meeting.takeFives(), 'old high five').toEqual([]);
  } finally { meeting.destroy(); }
});

it('ignores delayed events from a replaced connection', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const { session: meeting, socket: old } = client();
  try {
    ready(old);
    old.close();
    vi.advanceTimersByTime(1000);
    const current = AuthoritySocket.all[1];
    assert(current !== undefined);
    current.open();
    ready(current, 2, 0, 5);
    current.receive({ players: { generation: 2, sequence: 1, players: [PUBLIC_PEER] } });
    old.receive({ players: { generation: 1, sequence: 99, players: [] } });
    old.receive({ five: { generation: 1, publicSequence: 99, from: 7 } });
    expect(meeting.others()).toMatchObject([{ id: 7, x: 0.25 }]);
    expect(meeting.takeFives()).toEqual([]);
  } finally { meeting.destroy(); }
});

it('projects only busy eligibility metadata and rejects high fives until both participants are free', () => {
  const { session: meeting, socket } = client();
  try {
    ready(socket);
    const beforeIntent = socket.sent.length;
    const pollutedProfile = {
      gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1,
      name: 'Private', lesson: 'Private lesson',
    } as unknown as GameplayProfile;
    expect(meeting.sendIntent({ kind: 'edit-profile', profile: pollutedProfile })).toBe(1);
    expect(socket.sent).toHaveLength(beforeIntent + 1);
    expect(socket.messages().at(-1)?.intent).toMatchObject({
      generation: 1, request: 1,
      editProfile: { profile: { gender: 1, age: 8, kimono: 'black', belt: 2, homeStop: 'varketili', floor: 1 } },
    });
    expect(socket.sent.every((bytes) => !new TextDecoder().decode(bytes).includes('Private'))).toBe(true);
    expect(socket.messages().some((frame) => 'here' in frame)).toBe(false);
    socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, appliedRequest: 1 } });
    socket.receive({ intentResult: { generation: 1, request: 1, status: 1, ownerSequence: 2 } });

    const secret = new TextEncoder().encode('Private lesson');
    const busyFrame = encode('Server', { players: { generation: 1, sequence: 1, players: [{ ...PUBLIC_PEER, character: { ...PUBLIC_PEER.character, busy: true } }] } });
    socket.raw(Uint8Array.from([...busyFrame, 0xa2, 0x06, secret.length, ...secret]));
    expect(meeting.others()).toEqual([{ id: 7, x: 0.25, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white', busy: true }]);
    socket.receive({ five: { generation: 1, publicSequence: 1, from: 7 } });
    const whilePeerBusy = socket.sent.length;
    meeting.giveFive(7);
    expect(socket.sent).toHaveLength(whilePeerBusy);
    expect(meeting.takeFives()).toEqual([]);
    socket.receive({ players: { generation: 1, sequence: 2, players: [PUBLIC_PEER] } });
    meeting.giveFive(7);
    expect(socket.messages().at(-1)?.intent).toMatchObject({ generation: 1, request: 2, giveFive: { to: 7 } });
    socket.receive({ five: { generation: 1, publicSequence: 2, from: 7 } });
    expect(meeting.takeFives()).toEqual([7]);
  } finally { meeting.destroy(); }
});

it('sends restored eligibility before a high five requested during the presence batching interval', () => {
  const { session: meeting, socket } = client();
  try {
    ready(socket);
    socket.receive({ players: { generation: 1, sequence: 1, players: [{ ...PUBLIC_PEER, character: { ...PUBLIC_PEER.character, busy: true } }] } });
    const before = socket.sent.length;
    meeting.giveFive(7);
    expect(socket.sent, 'busy peer refuses high five').toHaveLength(before);
    socket.receive({ players: { generation: 1, sequence: 2, players: [PUBLIC_PEER] } });
    meeting.giveFive(7);
    expect(socket.messages().filter((frame) => frame.intent !== undefined)).toMatchObject([{ intent: { generation: 1, request: 1, giveFive: { to: 7 } } }]);
  } finally { meeting.destroy(); }
});

it('retains accepted public peers when the owner pauses without reopening gameplay controls', () => {
  // fails when authoritative Pause incorrectly clears the current public group.
  const { session: meeting, socket } = client();
  try {
    ready(socket);
    socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
    socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, paused: true } });
    expect(meeting.others()).toMatchObject([{ id: 7, x: 0.25 }]);
    expect(meeting.owner()).toMatchObject({ paused: true, actor: { worldX: 200 } });
    expect(meeting.sendIntent({ kind: 'move', direction: 1 })).toBeUndefined();
    expect(meeting.sendIntent({ kind: 'use-selected', action: 'eat' })).toBeUndefined();
    const sent = socket.sent.length;
    meeting.giveFive(7);
    expect(socket.sent).toHaveLength(sent);
    socket.receive({ five: { generation: 1, publicSequence: 1, from: 7 } });
    expect(meeting.takeFives()).toEqual([]);
    expect(meeting.sendIntent({ kind: 'resume' })).toBe(1);
    socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 3, appliedRequest: 1, entry: 1 } });
    socket.receive({ intentResult: { generation: 1, request: 1, status: 1, ownerSequence: 3 } });
    expect(meeting.sendIntent({ kind: 'move', direction: 1 })).toBe(2);
  } finally { meeting.destroy(); }
});

it('accepts scoped paused peer updates but rejects stale entries generations and high fives', () => {
  // fails when paused peers cannot refresh, or when visibility restores stale actions.
  const { session: meeting, socket } = client();
  try {
    ready(socket);
    socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, paused: true } });
    socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
    expect(meeting.others()).toMatchObject([{ id: 7, x: 0.25 }]);
    socket.receive({ players: { generation: 1, sequence: 2,
      players: [{ ...PUBLIC_PEER, character: { ...PUBLIC_PEER.character, x: 0.4, busy: true } }] } });
    expect(meeting.others()).toMatchObject([{ id: 7, x: 0.4, busy: true }]);
    for (const scope of [{ generation: 2, entry: 0 }, { generation: 1, entry: 1 }]) {
      socket.receive({ players: { ...scope, sequence: 99, players: [] } });
      socket.receive({ five: { ...scope, publicSequence: 2, from: 7 } });
    }
    expect(meeting.others()).toMatchObject([{ id: 7, x: 0.4, busy: true }]);
    expect(meeting.takeFives()).toEqual([]);
    expect(meeting.sendIntent({ kind: 'jump' })).toBeUndefined();
    socket.close();
    expect(meeting.others()).toEqual([]);
  } finally { meeting.destroy(); }
});
});

describe('membership', () => {
  beforeEach(() => { globalThis.sessionStorage?.clear(); });
const ME = { x: 0.5, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' } as const;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  vi.stubGlobal('location', new URL('https://game.test/'));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.clearAllTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('game membership', () => {
  it('starts once without public presence and applies the server calendar in a private room', () => {
    AuthoritySocket.all = [];
    vi.stubGlobal('WebSocket', AuthoritySocket);
    const clock = new GameClock();
    const meeting = serverMeeting(clock);
    try {
      call(meeting, 'initialize', APP_SEED);
      meeting.start();
      meeting.start();
      expect(AuthoritySocket.all).toHaveLength(1);
      const socket = AuthoritySocket.all[0];
      assert(socket !== undefined);
      socket.open();
      expect(socket.binaryType).toBe('arraybuffer');
      expect(socket.messages()).toMatchObject([{ version: 2, openGame: { create: { soloTimeMs: 480_000 } } }]);
      socket.receive({ session: { ...AUTH_SESSION, gameTimeMs: 900_000 } });
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, gameTimeMs: 900_000, resumeCredential: new Uint8Array(32).fill(7) } });
      socket.receive({ openResult: { status: 1, generation: 1, ownerSequence: 1 } });
      expect(meeting.session()).toEqual({ epoch: AUTH_SESSION.epoch, sequence: 1, mode: 'shared', gameTimeMs: 900_000 });
      expect(clock.worldTime()).toEqual({ totalMs: 900_000, elapsedMs: 0, mode: 'shared' });
      meeting.stop();
      expect(socket.readyState).toBe(AuthoritySocket.CLOSED);
      vi.advanceTimersByTime(30_000);
      expect(AuthoritySocket.all).toHaveLength(1);
    } finally { meeting.destroy(); }
  });

  it('keeps invisible membership and shared time through repeated away and room changes', () => {
    const { session: meeting, socket, clock } = client();
    try {
      socket.receive({ session: { ...AUTH_SESSION, gameTimeMs: 900_000 } });
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, gameTimeMs: 900_000, resumeCredential: new Uint8Array(32).fill(7) } });
      socket.receive({ openResult: { status: 1, generation: 1, ownerSequence: 1 } });
      meeting.away();
      meeting.away();
      socket.receive({ session: { ...AUTH_SESSION, sequence: 2, gameTimeMs: 901_000 } });
      expect(meeting.session()).toEqual({ epoch: AUTH_SESSION.epoch, sequence: 2, gameTimeMs: 901_000, mode: 'shared' });
      expect(clock.totalMs()).toBe(901_000);
      expect(socket.readyState).toBe(AuthoritySocket.OPEN);
      expect(meeting.others()).toEqual([]);
      meeting.here('firstTrain', ME);
      vi.advanceTimersByTime(100);
      expect(AuthoritySocket.all).toHaveLength(1);
      expect(socket.messages().filter((frame) => frame.openGame !== undefined)).toHaveLength(1);
      expect(socket.messages().some((frame) => 'here' in frame)).toBe(false);
    } finally { meeting.destroy(); }
  });

  it('keeps current peers and high fives isolated from previous scene entries', () => {
    const { session: meeting, socket } = client();
    try {
      ready(socket);
      expect(call(meeting, 'authority')).toMatchObject({ kind: 'ready', generation: 1 });
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      expect(meeting.others()).toMatchObject([{ id: 7, x: 0.25 }]);
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, entry: 1 } });
      socket.receive({ players: { generation: 1, sequence: 2, entry: 1, players: [PUBLIC_PEER] } });
      const accepted = meeting.others();
      socket.receive({ players: { generation: 1, sequence: 3, entry: 0, players: [] } });
      socket.receive({ five: { generation: 1, publicSequence: 3, entry: 0, from: 7 } });
      expect(meeting.others()).toEqual(accepted);
      expect(meeting.takeFives()).toEqual([]);
      socket.receive({ five: { generation: 1, publicSequence: 2, entry: 1, from: 7 } });
      expect(meeting.takeFives()).toEqual([7]);
    } finally { meeting.destroy(); }
  });

  it('rejects old sockets stale sequences and malformed server frames without overwriting current state', () => {
    const { session: meeting, socket: old, clock } = client();
    try {
      ready(old);
      expect(call(meeting, 'authority')).toMatchObject({ kind: 'ready' });
      old.close();
      vi.advanceTimersByTime(1000);
      const current = AuthoritySocket.all[1];
      assert(current !== undefined, 'managed recovery creates a replacement socket');
      current.open(); ready(current, 2, 0, 5);
      expect(call(meeting, 'authority')).toMatchObject({ kind: 'ready', generation: 2 });
      current.receive({ players: { generation: 2, sequence: 5, players: [PUBLIC_PEER] } });
      const accepted = view(meeting);
      const peers = meeting.others();
      for (const bytes of [new Uint8Array([0]), new Uint8Array(4097)]) current.raw(bytes);
      current.receive({ ownerSnapshot: { ...SNAPSHOT, generation: 2, sequence: 4, gameTimeMs: 9_000_000 } });
      current.receive({ session: { ...AUTH_SESSION, generation: 2, sequence: 0, gameTimeMs: 8_000_000 } });
      old.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 99, gameTimeMs: 7_000_000 } });
      old.receive({ players: { generation: 1, sequence: 99, players: [] } });
      expect(view(meeting)).toEqual(accepted);
      expect(meeting.others()).toEqual(peers);
      expect(clock.totalMs()).toBe(480_000);
      expect(meeting.takeFives()).toEqual([]);
    } finally { meeting.destroy(); }
  });

  it('batches the latest binary presence and sends restored eligibility before a high five', () => {
    const { session: meeting, socket } = client();
    try {
      ready(socket);
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      meeting.here('club', ME, true);
      meeting.here('club', { ...ME, x: 0.6 });
      meeting.here('club', { ...ME, x: 0.7 });
      meeting.giveFive(7);
      vi.advanceTimersByTime(100);
      const messages = socket.messages();
      expect(messages.some((frame) => 'here' in frame)).toBe(false);
      expect(messages.filter((frame) => frame.intent !== undefined)).toMatchObject([{ intent: { generation: 1, request: 1, giveFive: { to: 7 } } }]);
      const sentCount = messages.length;
      meeting.here('club', { ...ME, x: 0.7 });
      vi.advanceTimersByTime(100);
      expect(socket.messages()).toHaveLength(sentCount);
    } finally { meeting.destroy(); }
  });

  it('uses bounded exponential retries and resets backoff after a valid invisible session', () => {
    AuthoritySocket.all = [];
    vi.stubGlobal('WebSocket', AuthoritySocket);
    const meeting = serverMeeting(new GameClock());
    try {
      call(meeting, 'initialize', APP_SEED);
      meeting.start();
      expect(AuthoritySocket.all).toHaveLength(1);
      for (const [index, delay] of [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000].entries()) {
        AuthoritySocket.all[index]?.close();
        vi.advanceTimersByTime(delay - 1);
        expect(AuthoritySocket.all).toHaveLength(index + 1);
        vi.advanceTimersByTime(1);
        expect(AuthoritySocket.all).toHaveLength(index + 2);
      }
      const last = AuthoritySocket.all.at(-1);
      assert(last !== undefined);
      last.open();
      ready(last);
      last.close();
      vi.advanceTimersByTime(1_000);
      expect(AuthoritySocket.all).toHaveLength(9);
    } finally { meeting.destroy(); }
  });

  it('caps silent shared interpolation at three seconds and falls back without ghost peers', () => {
    const { session: meeting, socket, clock } = client();
    try {
      socket.receive({ session: { ...AUTH_SESSION, gameTimeMs: 900_000 } });
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, gameTimeMs: 900_000, resumeCredential: new Uint8Array(32).fill(7) } });
      socket.receive({ openResult: { status: 1, generation: 1, ownerSequence: 1 } });
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      expect(clock.shared()).toBe(true);
      vi.advanceTimersByTime(3_100);
      expect(clock.shared()).toBe(false);
      expect(clock.totalMs()).toBe(901_000);
      expect(clock.worldTime().elapsedMs).toBe(1_000);
      expect(meeting.others()).toEqual([]);
      expect(socket.readyState).toBe(AuthoritySocket.CLOSED);
      expect(call(meeting, 'authority')).toEqual({ kind: 'recovering' });
    } finally { meeting.destroy(); }
  });
});
});

describe('connection', () => {
const APP_SEED: BootstrapSeed = {
  soloTimeMs: 480_000,
  profile: { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
  inventory: { slots: [undefined, undefined, undefined, undefined] },
};



function openPage(url: string): void {
  AuthoritySocket.all = [];
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  });
  vi.stubGlobal('location', new URL(url));
  vi.stubGlobal('WebSocket', AuthoritySocket);
}

function connection(index: number): AuthoritySocket {
  const socket = AuthoritySocket.all[index];
  expect(AuthoritySocket.all.length, 'connections').toBe(index + 1);
  assert(socket !== undefined);
  return socket;
}

function connect(url = 'http://game.test:8080/') {
  openPage(url);
  const meeting = serverMeeting();
  meeting.initialize(APP_SEED);
  meeting.start();
  const socket = connection(0);
  socket.open();
  ready(socket);
  return { meeting, socket };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  openPage('http://game.test:8080/');
});

afterEach(() => {
  vi.clearAllTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the connection of the players', () => {
  it('forgets the others when it is lost, and comes back by itself (TECH-129 together AC23)', () => {
    const { meeting, socket } = connect();
    try {
      expect(socket.url).toBe('ws://game.test:8080/meet');
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      expect(meeting.others(), 'the others').toMatchObject([{ id: 7, x: 0.25 }]);

      socket.close();
      expect(meeting.others(), 'the others without a connection').toEqual([]);

      vi.advanceTimersByTime(1_000);
      const next = connection(1);
      next.open();
      expect(next.messages()[0]).toMatchObject({ version: 2, openGame: { resume: { confirmedSequence: 1 } } });
      ready(next, 2, 0, 2);
      next.receive({ players: { generation: 2, sequence: 1, players: [PUBLIC_PEER] } });
      expect(meeting.others(), 'the others after the return').toMatchObject([{ id: 7, x: 0.25 }]);
    } finally { meeting.destroy(); }
  });

  it('tries again later and later when it is refused, with one warning (TECH-129 together AC23)', () => {
    const meeting = serverMeeting();
    try {
      meeting.initialize(APP_SEED);
      meeting.start();
      connection(0).close();
      for (const [index, seconds] of [1, 2, 4].entries()) {
        vi.advanceTimersByTime(1_000 * seconds - 300);
        connection(index);
        vi.advanceTimersByTime(600);
        connection(index + 1).close();
      }
      expect(meeting.others(), 'the others').toEqual([]);
      expect(meeting.authority()).toEqual({ kind: 'recovering' });
    } finally { meeting.destroy(); }
  });

  it('is a safe one for a safe page (TECH-129 together AC23)', () => {
    openPage('https://game.test/');
    const meeting = serverMeeting();
    try {
      meeting.initialize(APP_SEED);
      meeting.start();
      expect(connection(0).url).toBe('wss://game.test/meet');
    } finally { meeting.destroy(); }
  });
});

describe('a message of another player', () => {
  it('that is damaged changes nothing (TECH-129 together AC24)', () => {
    const { meeting, socket } = connect();
    try {
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      const expected = meeting.others();
      expect(expected, 'the others').toMatchObject([{ id: 7, x: 0.25 }]);
      for (const damaged of ['', 'players', 'null', '[]', '{"type":"players"}', '{"type":"chat","text":"hi"}', '{"type":"players","players":[{"id":7']) {
        socket.raw(new TextEncoder().encode(damaged));
        expect(meeting.others(), `the others after ${damaged}`).toEqual(expected);
      }
    } finally { meeting.destroy(); }
  });

  it('with a high five is told once (TECH-129 together AC22)', () => {
    const { meeting, socket } = connect();
    try {
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      socket.receive({ five: { generation: 1, publicSequence: 1, from: 7 } });
      expect(meeting.takeFives(), 'the first time').toEqual([7]);
      expect(meeting.takeFives(), 'the second time').toEqual([]);

      meeting.giveFive(7);
      expect(socket.messages().at(-1)?.intent, 'the high five sent').toMatchObject({ generation: 1, request: 1, giveFive: { to: 7 } });
    } finally { meeting.destroy(); }
  });
});

describe('the messages of this player', () => {
  it('hold only the place, the position, the movement and the look (TECH-129 together AC24)', () => {
    const { meeting, socket } = connect();
    try {
      const before = socket.sent.length;
      const polluted = {
        gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'isani', floor: 3,
        name: 'Nika', petName: 'Rex',
      } as unknown as GameplayProfile;
      expect(meeting.sendIntent({ kind: 'edit-profile', profile: polluted })).toBe(1);
      expect(socket.sent).toHaveLength(before + 1);
      const sent = socket.messages();
      expect(sent[0]).toMatchObject({ version: 2, openGame: { create: { soloTimeMs: 480_000 } } });
      expect(sent.at(-1)?.intent).toMatchObject({
        generation: 1, request: 1,
        editProfile: { profile: { gender: 1, age: 8, kimono: 'black', belt: 2, homeStop: 'isani', floor: 3 } },
      });
      expect(sent.some((frame) => 'here' in frame)).toBe(false);
      for (const bytes of socket.sent) {
        const text = new TextDecoder().decode(bytes);
        expect(text).not.toContain('Nika');
        expect(text).not.toContain('Rex');
      }
      const secret = new TextEncoder().encode('name=Nika;petName=Rex');
      const playersFrame = encode('Server', { players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      socket.raw(Uint8Array.from([...playersFrame, 0xa2, 0x06, secret.length, ...secret]));
      expect(meeting.others()).toEqual([{ id: 7, x: 0.25, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white' }]);
    } finally { meeting.destroy(); }
  });
});
});

describe('batching-supplementary', () => {
const ME: SharedCharacter = { x: 0, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('outgoing presence batching', () => {
  it('limits bursts, flushes the final position without another frame, and suppresses unchanged state (TECH-129 B5)', () => {
    const { session: meeting, socket } = client();
    try {
      ready(socket);
      const afterOpen = socket.sent.length;
      for (const x of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
        vi.advanceTimersByTime(16);
        meeting.here('samgori', { ...ME, x });
      }
      expect(socket.sent, 'client-finalized here never emits wire frames').toHaveLength(afterOpen);

      const first = meeting.sendIntent({ kind: 'move', direction: 1 });
      const second = meeting.sendIntent({ kind: 'move', direction: 0 });
      expect(first).toBe(1);
      expect(second).toBe(2);
      expect(socket.messages().filter((frame) => frame.intent !== undefined), 'one intent in flight at a time').toHaveLength(1);

      socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, appliedRequest: 1 } });
      socket.receive({ intentResult: { generation: 1, request: 1, status: 1, ownerSequence: 2 } });
      expect(socket.messages().filter((frame) => frame.intent !== undefined), 'next queued intent flushes on confirmation').toMatchObject([
        { intent: { generation: 1, request: 1, move: { direction: 1 } } },
        { intent: { generation: 1, request: 2, move: {} } },
      ]);

      socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 3, appliedRequest: 2 } });
      socket.receive({ intentResult: { generation: 1, request: 2, status: 1, ownerSequence: 3 } });
      const finalCount = socket.messages().filter((frame) => frame.intent !== undefined).length;
      vi.advanceTimersByTime(1_000);
      expect(socket.messages().filter((frame) => frame.intent !== undefined), 'no repeats after final confirmation').toHaveLength(finalCount);
    } finally { meeting.destroy(); }
  });
});
});

describe('places', () => {
let meeting: FakeMeeting;
beforeEach(() => { vi.useFakeTimers(); meeting = new FakeMeeting(); meetIn(meeting); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('public scene publication', () => {
  it('qualifies landings by home station and floor and preserves remote movement', () => {
    for (const [homeStop, floor, expected] of [
      ['samgori', 3, 'corridor-samgori-3'], ['samgori', 4, 'corridor-samgori-4'], ['isani', 3, 'corridor-isani-3'],
    ] as const) {
      const game = new FakeGame({ room: 'corridor', from: 'kitchen', kimonoOn: true }, { player: { homeStop, floor } });
      meeting.players = [{ ...BOY_PLAYER, x: 0.3 }];
      live(game, 500);
      expect(meeting.sent.at(-1)?.place).toBe(expected);
      expect(otherBodies(game)).toHaveLength(1);
      const before = otherBodies(game)[0]?.x ?? 0;
      meeting.players = [{ ...BOY_PLAYER, x: 0.7 }];
      live(game, 500);
      expect(otherBodies(game)[0]?.x).toBeGreaterThan(before);
    }
  });

  it('qualifies the common ground floor and cabin by station without an apartment floor', () => {
    for (const room of ['ground', 'lift'] as const) {
      for (const homeStop of ['samgori', 'technicalUniversity'] as const) {
        const game = new FakeGame({ room, from: 'corridor', kimonoOn: true }, { player: { homeStop, floor: 5 } });
        meeting.players = [BOY_PLAYER];
        live(game, 100);
        expect(meeting.sent.at(-1)?.place).toBe(`${room}-${homeStop}`);
        expect(otherBodies(game)).toHaveLength(1);
      }
    }
  });

  it('uses the same street for a resident and visitor and publishes the added public interiors', () => {
    for (const [room, from, expected] of [
      ['street', 'ground', 'samgoriStreet'], ['samgoriStreet', 'samgori', 'samgoriStreet'],
      ['mcdonalds', 'clubStreet', 'mcdonalds'], ['school98', 'avlabariStreet', 'school98'],
    ] satisfies readonly (readonly [RoomName, RoomName, string])[]) {
      const game = new FakeGame({ room, from, kimonoOn: true }, { player: { homeStop: 'samgori' } });
      meeting.players = [BOY_PLAYER];
      live(game, 500);
      expect(meeting.sent.at(-1)?.place).toBe(expected);
      expect(otherBodies(game)).toHaveLength(1);
      meeting.players = [];
      live(game, 100);
      expect(otherBodies(game)).toEqual([]);
    }
  });

  it('offers an eligible high five in the restaurant without replacing ordinary movement', () => {
    const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', kimonoOn: true });
    game.holdButton('right', 600);
    live(game, 100);
    const furnitureHands = new Set(otherHands(game));
    meeting.players = [{ ...BOY_PLAYER, x: meeting.sent.at(-1)?.character.x ?? 0 }];
    live(game, 500);
    expect(otherBodies(game)).toHaveLength(1);
    const actor = otherBodies(game)[0];
    if (!actor) return;
    const body = boxOf(actor);
    const peerHands = otherHands(game).filter((hand) => !furnitureHands.has(hand));
    expect(peerHands).toHaveLength(1);
    const hand = peerHands.find(({ x, y }) => x >= body.left && x <= body.left + body.width && y >= body.top && y <= body.top + body.height);
    expect(hand).toBeDefined();
    if (hand) game.tap(hand);
    live(game, 50);
    expect(meeting.given).toEqual([BOY_PLAYER.id]);
  });

  it('marks an open restaurant menu busy and refuses peer actions until it closes', () => {
    const publish = vi.fn<Meeting['here']>(meeting.here);
    Object.assign(meeting, { here: publish });
    const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', kimonoOn: true });
    use(game, 'counter');
    live(game, 100);
    expect(publish.mock.calls.at(-1)?.[2]).toBe(true);
    meeting.players = [{ ...BOY_PLAYER, x: meeting.sent.at(-1)?.character.x ?? 0 }];
    live(game, 500);
    expect(otherHands(game)).toEqual([]);
    expect(meeting.given).toEqual([]);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const train = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true });
    use(train, 'seat3');
    live(train, 100);
    expect(publish.mock.calls.at(-1)?.[2], 'a seated rider stays busy').toBe(true);
    vi.restoreAllMocks();
    englishDevice();
    const school = new SchoolGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true }, undefined, {}, meeting);
    expect(TEXTS.en.school, 'the school exposes its actual question flow').toHaveProperty('activities');
    const question = TEXTS.en.school.activities[0].question;
    for (let frame = 0; frame < 400 && !school.texts().includes(question); frame += 1) {
      const teacher = school.shown().find(({ kind, text }) => kind === 'text' && text === TEXTS.en.school.teacher)
        ?? expect.fail('the classroom offers its real teacher interaction');
      const target = boxOf(teacher);
      school.tapPoint({ x: target.left + target.width / 2, y: target.top + target.height / 2 });
      if (school.texts().includes(question)) break;
      const body = school.shown().find(({ kind, key }) => kind === 'image' && /^room-(girl|boy)(-moving-(front|side))?$/.test(key))
        ?? expect.fail('the classroom draws the player who approaches the teacher');
      const bounds = boxOf(body);
      const point = buttonLayout(school.scale.width, school.scale.height)[teacher.x < bounds.left + bounds.width / 2 ? 'left' : 'right'];
      const button = school.shown().find(({ kind, interactive, x, y }) => kind === 'circle' && interactive && x === point.x && y === point.y)
        ?? expect.fail('the classroom supplies its ordinary movement control');
      for (const event of ['pointerdown', 'pointerup'] as const) {
        for (const listener of button.listeners.filter((listener) => listener.event === event)) {
          listener.handler.call(listener.context, { id: 1, pointerId: 11 });
        }
        if (event === 'pointerdown') school.run(40);
      }
    }
    expect(school.texts(), 'the real teacher opens the required BJJ question').toContain(question);
    school.run(100);
    expect(publish.mock.calls.at(-1)?.[0]).toBe('school98');
    expect(publish.mock.calls.at(-1)?.[2], 'an active school question stays busy').toBe(true);
    school.tap(/^Frame$/i);
    school.tap(new RegExp(`^${TEXTS.en.school.continue}$`));
    school.run(100);
    expect(publish.mock.calls.at(-1)?.[0]).toBe('school98');
    expect(publish.mock.calls.at(-1)?.[2], 'an active lesson stays busy').toBe(true);
  });

  it('captures the shared train at boarding and keeps its run across downstream boarding', () => {
    englishDevice();
    const keys: (string | undefined)[] = [];
    for (const [station, totalMs] of [['varketili', 480_000], ['samgori', 483_000], ['varketili', 480_750]] as const) {
      const clock = new GameClock();
      clock.applySession({ epoch: EPOCH, sequence: 1, mode: 'shared', gameTimeMs: totalMs });
      const game = new FakeGame({ room: station, from: station === 'varketili' ? 'street' : 'samgoriStreet', kimonoOn: true }, { clock });
      goThroughTrainDoors(game, 'firstTrain');
      live(game, 100);
      keys.push(meeting.sent.at(-1)?.place);
      expect(meeting.sent.at(-1)?.place).toBe('ft-480000');
      let sequence = 1;
      const at = (gameTimeMs: number): void => {
        clock.applySession({ epoch: EPOCH, sequence: ++sequence, mode: 'shared', gameTimeMs });
        game.run(20);
      };
      at(486_500);
      expect(game.texts()).toContain(TEXTS.en.stations.isani);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      goThroughTrainDoors(game, 'isani');
      at(486_750);
      goThroughTrainDoors(game, 'firstTrain');
      expect(meeting.sent.at(-1)?.place).toBe('ft-480000');
      expect(game.texts()).toContain(TEXTS.en.stations.isani);
      at(487_999);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      at(488_000);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(0);
      expect(game.texts()).toContain(TEXTS.en.stations.aragveli300);
      at(489_000);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      goThroughTrainDoors(game, 'aragveli300');
      at(489_500);
      goThroughTrainDoors(game, 'firstTrain');
      expect(meeting.sent.at(-1)?.place).toBe('ft-480000');
      at(504_000);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      expect(game.texts()).toContain(TEXTS.en.stations.stationSquare);
      goThroughTrainDoors(game, 'stationSquare');
    }
    expect(keys).toEqual(['ft-480000', 'ft-480000', 'ft-480000']);
  });

  it('isolates retained solo carriages rather than publishing a bare scheduled train', () => {
    const keys: (string | undefined)[] = [];
    for (let index = 0; index < 2; index += 1) {
      const game = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true });
      live(game, 100);
      keys.push(meeting.sent.at(-1)?.place);
    }
    expect(keys[0]).toBeTypeOf('string');
    expect(keys[0]).not.toBe('firstTrain');
    expect(keys[0]).not.toMatch(/^ft-\d+$/);
    expect(keys[1]).not.toBe(keys[0]);
  });
});
});

describe('roster-transitions', () => {
const APP_SEED: BootstrapSeed = {
  soloTimeMs: 480_000,
  profile: { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
  inventory: { slots: [undefined, undefined, undefined, undefined] },
};



beforeEach(() => {
  vi.useFakeTimers();
  BufferedSocket.all = [];
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } });
  vi.stubGlobal('location', new URL('https://game.test/'));
  vi.stubGlobal('WebSocket', BufferedSocket);
  englishDevice();
});
afterEach(() => { vi.clearAllTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('accepted roster page completion', () => {
  it('finishes Refresh when the new first page equals the old last page after members leave', () => {
    const session = serverMeeting();
    try {
      session.initialize(APP_SEED);
      const game = new SchoolGame({ room: 'bedroom' }, undefined, {}, session);
      game.scene.scene.add(GAME_SETTINGS_SCENE_KEY, GameSettingsScene, false);
      game.resize({ width: 820, height: 1180 });
      const socket = BufferedSocket.all[0];
      assert(socket !== undefined);
      socket.open();
      sessionFrame(socket, 480_000);
      game.tapPoint(buttonLayout(game.scale.width, game.scale.height).gameSettings);
      expect(game.canTap(/^Online players$/)).toBe(true);
      game.tap(/^Online players$/);
      const first = socket.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
      assert(first?.payload.case === 'rosterRequest');
      expect(first.payload.value.requestId).toBeGreaterThan(0n);
      socket.receive({ payload: { case: 'roster', value: { requestId: first.payload.value.requestId, players: Array.from({ length: 20 }, (_, index) => ({ id: BigInt(index + 1), name: `Player ${index + 1}` })), nextAfterId: 20n } } });
      vi.advanceTimersByTime(100);
      expect(game.canTap(/^Next$/)).toBe(true);
      game.tap(/^Next$/);
      const last = socket.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
      assert(last?.payload.case === 'rosterRequest');
      expect(last.payload.value.requestId).toBeGreaterThan(first.payload.value.requestId);
      expect(last.payload.value.afterId).toBe(20n);
      const remaining = [{ id: 21n, name: 'Luka' }];
      socket.receive({ payload: { case: 'roster', value: { requestId: last.payload.value.requestId, players: remaining } } });
      vi.advanceTimersByTime(100);
      expect(game.texts()).toContain('Luka');
      expect(game.canTap(/^Refresh$/)).toBe(true);
      game.tap(/^Refresh$/);
      const refresh = socket.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
      assert(refresh?.payload.case === 'rosterRequest');
      expect(refresh.payload.value.requestId).toBeGreaterThan(last.payload.value.requestId);
      expect(refresh.payload.value.afterId).toBe(0n);
      socket.receive({ payload: { case: 'roster', value: { requestId: refresh.payload.value.requestId, players: remaining } } });
      expect(session.roster()).toEqual({ players: [{ id: 21, name: 'Luka' }] });
      vi.advanceTimersByTime(100);
      expect(game.texts()).toContain('Luka');
      expect(game.canTap(/^Refresh$/)).toBe(true);
      expect(game.canTap(/^Previous$/)).toBe(false);
      expect(game.canTap(/^Next$/)).toBe(false);
      expect(socket.readyState).toBe(BufferedSocket.OPEN);
    } finally { session.destroy(); }
  });
});
});

describe('scheduled-stops', () => {
const notices: Notice[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });
let meeting: FakeMeeting;
beforeEach(() => {
  vi.useFakeTimers();
  englishDevice();
  notices.length = 0;
  meeting = new FakeMeeting();
  meetIn(meeting);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('scheduled stops retain one route phase', () => {
  it.each([
    ['origin', 'varketili', 482_000, '8:10'],
    ['downstream', 'samgori', 485_000, '8:06'],
    ['midnight origin', 'varketili', 1_442_000, '0:10'],
  ] as const)('refuses boarding at the closed two-minute boundary of the %s stop', (_label, room, gameTimeMs, nextTime) => {
    const clock = new GameClock();
    clock.applySession({ epoch: EPOCH, sequence: 1, mode: 'shared', gameTimeMs });
    const game = new FakeGame({ room, from: room === 'varketili' ? 'street' : 'samgoriStreet', kimonoOn: true }, { clock });
    walkTo(game, 'trainDoor');
    game.tap(handPlace('trainDoor', game.window.width, game.window.height));
    game.run(1_000);
    expect({ notices, room: game.room }).toEqual({ notices: expect.arrayContaining(['trainMoving']), room });
    expect(game.room).toBe(room);
    expect(isHandAt(game, 'trainDoor')).toBe(false);
    expect(game.texts().join(' ')).toContain(nextTime);
  });

  it.each(['disconnect', 'demotion', 'forward correction', 'backward correction'] as const)(
    'retains the scheduled origin stop through %s with resize and settings', (transition) => {
      for (const viaSettings of [false, true]) {
        const game = comeInWithSettings('en', {
          roomData: { room: 'varketili', from: 'street', kimonoOn: true }, allowTravel: true,
        });
        const clock = game.clock;
        let epoch = EPOCH;
        let sequence = 1;
        clock.applySession({ epoch, sequence, mode: 'shared', gameTimeMs: 480_000 });
        game.run(20);
        game.useHand('trainDoor');
        game.run(1_000);
        expect(game.room()).toBe('firstTrain');
        expect(meeting.sent.at(-1)?.place).toBe('ft-480000');
        clock.applySession({ epoch, sequence: ++sequence, mode: 'shared', gameTimeMs: 481_000 });
        game.run(20);
        expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
        expect(game.texts()).toContain(TEXTS.en.stations.varketili);
        if (viaSettings) game.button('gameSettings');
        let correctedNow = 481_000;
        if (transition === 'disconnect') clock.disconnect();
        else if (transition === 'demotion') clock.applySession({ epoch, sequence: ++sequence, mode: 'solo', gameTimeMs: correctedNow });
        else {
          clock.disconnect();
          epoch = 'abcdef0123456789abcdef0123456789';
          sequence = 1;
          correctedNow = transition === 'forward correction' ? 900_000 : 480_000;
          clock.applySession({ epoch, sequence, mode: 'shared', gameTimeMs: correctedNow });
        }
        game.resize({ width: 820, height: 1180 });
        if (viaSettings) game.words('Back');
        game.run(20);
        expect({ openDoors: game.pictures(TRAIN_DOORS_OPEN).length, atOrigin: game.texts().includes(TEXTS.en.stations.varketili) }, transition)
          .toEqual({ openDoors: 1, atOrigin: true });
        expect(meeting.sent.at(-1)?.place).toMatch(/^[A-Za-z0-9-]{1,32}$/);
        expect(meeting.sent.at(-1)?.place).not.toMatch(/^(ft|ftb|st|stb)-/);
        const at = (gameTimeMs: number): void => {
          if (clock.shared()) clock.applySession({ epoch, sequence: ++sequence, mode: 'shared', gameTimeMs });
          else clock.run(3 * (gameTimeMs - clock.totalMs()));
          game.run(20);
        };
        at(correctedNow + 900);
        expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
        expect(game.texts()).toContain(TEXTS.en.stations.varketili);
        at(correctedNow + 1_000);
        expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(0);
        expect(game.texts()).toContain(TEXTS.en.stations.samgori);
        at(correctedNow + 2_000);
        expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
        expect(game.texts()).toContain(TEXTS.en.stations.samgori);
      }
    },
  );
});
});

describe('peer-lifecycle', () => {
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('healthy peer lifecycle', () => {
  it('keeps the drawable actor during a delayed appearance replacement and then removes a real departure', () => {
    const meeting = new FakeMeeting();
    let ready = false;
    const actors: RoomPerson[] = [];
    const circle = {
      x: 0, y: 0, visible: false,
      setVisible: (visible: boolean) => { circle.visible = visible; return circle; },
      setPosition: (x: number, y: number) => { circle.x = x; circle.y = y; return circle; },
      setDisplaySize: () => circle, setScale: () => circle, on: () => circle,
    };
    const stage: OthersStage = {
      loadPerson: (look) => look.kimono !== 'red' || ready,
      addPerson: () => {
        const actor: RoomPerson = { gait: { walkSpeed: 240, jumpHeight: 120, jumpMs: 600, stepMs: 400, stepSwing: 20 },
          show: vi.fn(), setDepth: vi.fn(), destroy: vi.fn() };
        actors.push(actor);
        return actor;
      },
      addHand: () => ({ circle, drawing: circle }) as unknown as ReturnType<OthersStage['addHand']>,
      addStar: vi.fn(), jump: () => false,
    };
    const others = addOthers(meeting, stage);
    const moment = { me: { width: 1180, height: 820, heightShare: 1, offset: 100 }, isBusy: true, buttons: [] };
    meeting.players = [BOY_PLAYER];
    others.move(0, moment);
    const actor = actors[0];
    assert(actor !== undefined);
    meeting.players = [{ ...BOY_PLAYER, x: 0.6, pose: 'jump' }];
    others.move(20, moment);
    expect(actors).toEqual([actor]);
    meeting.players = [{ ...BOY_PLAYER, age: 45, kimono: 'red', x: 0.7 }];
    others.move(20, moment);
    expect(actor.destroy, 'the old appearance must remain drawable until replacement textures finish').not.toHaveBeenCalled();
    expect(actors).toHaveLength(1);
    ready = true;
    others.move(20, moment);
    expect(actors).toHaveLength(2);
    expect(actor.destroy).toHaveBeenCalledOnce();
    meeting.players = [];
    others.move(20, moment);
    expect(actors[1]?.destroy).toHaveBeenCalledOnce();
  });

  it('does not send away or a new entry for a temporary zero-size layout', () => {
    const meeting = new FakeMeeting();
    meetIn(meeting);
    const game = new FakeGame({ room: 'passage', from: 'stationSquare' });
    game.run(20);
    const before = meeting.sent.at(-1);
    assert(before !== undefined);
    const sent = meeting.sent.length;
    game.resize({ width: 0, height: 0 });
    game.run(40);
    expect(meeting.aways, 'hidden geometry is not a departure').toBe(0);
    expect(meeting.sent).toHaveLength(sent);
    game.resize({ width: 1180, height: 820 });
    game.run(20);
    expect(meeting.sent.at(-1)).toEqual(before);
    expect(Number.isFinite(meeting.sent.at(-1)?.character.x)).toBe(true);
  });
});
});

describe('movement requests and round trip', () => {
  beforeEach(() => {
    globalThis.sessionStorage?.clear();
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const sentIntents = (socket: AuthoritySocket) => socket.messages().flatMap(({ intent }) => intent === undefined ? [] : [intent]);
  const answer = (socket: AuthoritySocket, request: number): void => {
    socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: request + 1, appliedRequest: request } });
    socket.receive({ intentResult: { generation: 1, request, status: 1, ownerSequence: request + 1 } });
  };

  it('keeps at most one held movement request waiting and lets a release replace it', () => {
    const { session, socket } = client();
    try {
      ready(socket);
      expect(session.sendIntent({ kind: 'move', direction: 1 })).toBe(1);
      for (let repeat = 0; repeat < 20; repeat += 1) {
        expect(session.sendIntent({ kind: 'move', direction: 1 }), `repeat ${repeat}`).toBe(2);
      }
      expect(session.sendIntent({ kind: 'move', direction: 0 }), 'the release').toBe(2);
      expect(sentIntents(socket), 'one request in flight').toHaveLength(1);
      answer(socket, 1);
      const sent = sentIntents(socket);
      expect(sent).toHaveLength(2);
      expect(sent[1]).toMatchObject({ generation: 1, request: 2 });
      expect(sent[1]?.move, 'the release replaced the waiting walk').toEqual({});
      answer(socket, 2);
      vi.advanceTimersByTime(1_000);
      expect(sentIntents(socket), 'nothing else waited').toHaveLength(2);
    } finally { session.destroy(); }
  });

  it('lets a turn replace a waiting move but never replaces or drops a waiting other request', () => {
    const { session, socket } = client();
    try {
      ready(socket);
      expect(session.sendIntent({ kind: 'move', direction: 1 })).toBe(1);
      expect(session.sendIntent({ kind: 'jump' })).toBe(2);
      expect(session.sendIntent({ kind: 'move', direction: 1 })).toBe(3);
      expect(session.sendIntent({ kind: 'move', direction: -1 }), 'the turn').toBe(3);
      answer(socket, 1);
      answer(socket, 2);
      expect(sentIntents(socket)).toMatchObject([
        { request: 1, move: { direction: 1 } },
        { request: 2, jump: {} },
        { request: 3, move: { direction: -1 } },
      ]);
    } finally { session.destroy(); }
  });

  it('measures the round trip of answered requests and forgets it with the connection', () => {
    const { session, socket } = client();
    try {
      ready(socket);
      expect(session.roundTripMs?.(), 'before the first answer').toBeUndefined();
      let request = 0;
      const exchange = (ms: number): void => {
        request = session.sendIntent({ kind: 'move', direction: request % 2 === 0 ? 1 : 0 }) ?? 0;
        expect(request).toBeGreaterThan(0);
        vi.advanceTimersByTime(ms);
        answer(socket, request);
      };
      for (let count = 0; count < 12; count += 1) exchange(300);
      const slow = session.roundTripMs?.();
      expect(slow, 'measured').toBeTypeOf('number');
      expect(slow).toBeGreaterThanOrEqual(285);
      expect(slow).toBeLessThanOrEqual(301);
      for (let count = 0; count < 12; count += 1) exchange(60);
      const fast = session.roundTripMs?.();
      expect(fast, 'measured').toBeTypeOf('number');
      expect(fast).toBeGreaterThanOrEqual(59);
      expect(fast).toBeLessThanOrEqual(75);
      socket.close();
      expect(session.roundTripMs?.(), 'after the connection is lost').toBeUndefined();
    } finally { session.destroy(); }
  });

  it('does not take the round trip from an answer to a replayed request', () => {
    const { session, socket } = client();
    try {
      ready(socket);
      for (let request = 1; request <= 12; request += 1) {
        expect(session.sendIntent({ kind: 'move', direction: request % 2 === 0 ? 0 : 1 })).toBe(request);
        vi.advanceTimersByTime(100);
        answer(socket, request);
      }
      expect(session.roundTripMs?.()).toBeCloseTo(100, 0);
      expect(session.sendIntent({ kind: 'move', direction: 1 })).toBe(13);
      vi.advanceTimersByTime(1_000);
      expect(sentIntents(socket).filter(({ request }) => request === 13).length, 'replayed').toBeGreaterThan(1);
      answer(socket, 13);
      expect(session.roundTripMs?.()).toBeCloseTo(100, 0);
    } finally { session.destroy(); }
  });

  it('times peer samples from their arrival and starts again on a new entry and a lost connection', () => {
    const { session, socket } = client();
    try {
      ready(socket);
      expect(session.othersSampledMs?.(), 'before any peers').toBeUndefined();
      vi.advanceTimersByTime(500);
      const first = performance.now();
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      expect(session.othersSampledMs?.(), 'the first sample').toBe(first);
      vi.advanceTimersByTime(110);
      socket.receive({ players: { generation: 1, sequence: 2, players: [PUBLIC_PEER] } });
      const second = session.othersSampledMs?.() ?? Number.NaN;
      expect(second).toBeGreaterThanOrEqual(first + 100);
      expect(second, 'never after the arrival').toBeLessThanOrEqual(performance.now());
      vi.advanceTimersByTime(30);
      socket.receive({ players: { generation: 1, sequence: 2, players: [] } });
      expect(session.othersSampledMs?.(), 'a stale frame').toBe(second);
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, entry: 1 } });
      vi.advanceTimersByTime(210);
      socket.receive({ players: { generation: 1, sequence: 3, entry: 1, players: [PUBLIC_PEER] } });
      expect(session.othersSampledMs?.(), 'a new entry').toBe(performance.now());
      socket.close();
      expect(session.othersSampledMs?.(), 'a lost connection').toBeUndefined();
    } finally { session.destroy(); }
  });
});

describe('peer interpolation', () => {
  const FRAME_MS = 20;
  const SAMPLE_MS = 100;
  const SPEED = 0.25 / 1000;
  const STREET: PlaceState = { room: 'clubStreet', instance: 'club-street', width: 800, floorY: 580, minX: 40, maxX: 760, targets: [], seats: [], npcs: [] };
  const PEER: OtherPlayer = { id: 7, x: 0.1, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white' };
  const WIDTH = 1280;
  const HEIGHT = 720;
  const ME: StandingPerson = { width: WIDTH, height: HEIGHT, heightShare: characterLook('girl', { age: 30 }).heightShare, offset: 0 };
  const drawnObject = () => ({
    setPosition() { return this; }, setDisplaySize() { return this; }, setScale() { return this; },
    setVisible() { return this; }, setAlpha() { return this; }, on() { return this; }, destroy() { return this; },
  });

  beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }); });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function seeded(seed: number): () => number {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  function peerScene() {
    let players: readonly OtherPlayer[] = [];
    let sampledMs: number | undefined;
    let drawn: number | undefined;
    const person: RoomPerson = {
      gait: { walkSpeed: 200, jumpHeight: 80, jumpMs: 400, stepMs: 400, stepSwing: 0.5 },
      show: (place) => { drawn = place.x + place.size / 2; },
      setDepth: () => undefined,
      destroy: () => undefined,
    };
    const stage: OthersStage = {
      loadPerson: () => true,
      addPerson: () => person,
      addHand: () => ({ circle: drawnObject(), drawing: drawnObject() }) as unknown as HandButton,
      addStar: () => drawnObject() as unknown as ReturnType<OthersStage['addStar']>,
      jump: () => true,
    };
    const meeting: Meeting = { others: () => players, here: () => undefined, away: () => undefined, giveFive: () => undefined,
      takeFives: () => [], othersSampledMs: () => sampledMs };
    const others = addOthers(meeting, stage);
    const start = performance.now();
    return {
      elapsedMs: () => performance.now() - start,
      receive: (x: number, atMs: number) => { players = [{ ...PEER, x }]; sampledMs = start + atMs; },
      frame: (): number | undefined => {
        vi.advanceTimersByTime(FRAME_MS);
        others.move(FRAME_MS, { me: ME, isBusy: false, buttons: [], world: STREET, nowMs: performance.now() });
        return drawn;
      },
    };
  }

  // positions taken up to 50 ms before each 100 ms publication arrive 40 to 90 ms after it
  function walkUnderJitter(scene: ReturnType<typeof peerScene>, samples: number): readonly Readonly<{ t: number; middle: number }>[] {
    const random = seeded(203);
    const published = Array.from({ length: samples }, (_, k) => {
      const age = random() * 50;
      return { x: PEER.x + SPEED * (SAMPLE_MS * k - age), atMs: SAMPLE_MS * k + 40, receivedMs: SAMPLE_MS * k + 40 + random() * 50 };
    });
    const frames: { t: number; middle: number }[] = [];
    let next = 0;
    while (next < published.length) {
      for (let sample = published[next]; sample !== undefined && sample.receivedMs <= scene.elapsedMs(); sample = published[++next]) {
        scene.receive(sample.x, sample.atMs);
      }
      const middle = scene.frame();
      if (middle !== undefined) frames.push({ t: scene.elapsedMs(), middle });
    }
    return frames;
  }

  function expectMovedOnEveryFrame(frames: readonly Readonly<{ t: number; middle: number }>[]): void {
    const walking = frames.filter(({ t }) => t >= 400);
    expect(walking.length).toBeGreaterThan(50);
    for (const [index, frame] of walking.entries()) {
      const previous = walking[index - 1];
      if (previous !== undefined) expect(frame.middle - previous.middle, `moves on at ${frame.t} ms`).toBeGreaterThan(0);
    }
  }

  it('draws a peer that walks under arrival jitter on every frame, never stopping or stepping back', () => {
    expectMovedOnEveryFrame(walkUnderJitter(peerScene(), 30));
  });

  it('still shows a peer move over half the place at once after a smooth walk', () => {
    const scene = peerScene();
    expectMovedOnEveryFrame(walkUnderJitter(scene, 20));
    const scale = roomScale(WIDTH, HEIGHT);
    const left = (WIDTH - STREET.width * scale) / 2;
    scene.receive(0.02, scene.elapsedMs());
    expect(scene.frame(), 'at the far place at once').toBeCloseTo(left + 0.02 * STREET.width * scale, 5);
  });

  // defect: a layout without time passing (an inventory slot, a drink, a kimono) restarted the peer track, so the peer stopped
  function peerSceneWithLayouts(framesPerLayout: number): ReturnType<typeof peerScene> {
    let players: readonly OtherPlayer[] = [];
    let sampledMs: number | undefined;
    let drawn: number | undefined;
    let frames = 0;
    const person: RoomPerson = {
      gait: { walkSpeed: 200, jumpHeight: 80, jumpMs: 400, stepMs: 400, stepSwing: 0.5 },
      show: (place) => { drawn = place.x + place.size / 2; },
      setDepth: () => undefined,
      destroy: () => undefined,
    };
    const stage: OthersStage = {
      loadPerson: () => true,
      addPerson: () => person,
      addHand: () => ({ circle: drawnObject(), drawing: drawnObject() }) as unknown as HandButton,
      addStar: () => drawnObject() as unknown as ReturnType<OthersStage['addStar']>,
      jump: () => true,
    };
    const meeting: Meeting = { others: () => players, here: () => undefined, away: () => undefined, giveFive: () => undefined,
      takeFives: () => [], othersSampledMs: () => sampledMs };
    const others = addOthers(meeting, stage);
    const start = performance.now();
    return {
      elapsedMs: () => performance.now() - start,
      receive: (x: number, atMs: number) => { players = [{ ...PEER, x }]; sampledMs = start + atMs; },
      frame: (): number | undefined => {
        frames += 1;
        if (frames % framesPerLayout === 0) others.move(0, { me: ME, isBusy: false, buttons: [], world: STREET, nowMs: performance.now() });
        vi.advanceTimersByTime(FRAME_MS);
        others.move(FRAME_MS, { me: ME, isBusy: false, buttons: [], world: STREET, nowMs: performance.now() });
        return drawn;
      },
    };
  }

  it('keeps a walking peer moving on every frame across layouts without time passing', () => {
    expectMovedOnEveryFrame(walkUnderJitter(peerSceneWithLayouts(7), 30));
  });
});
