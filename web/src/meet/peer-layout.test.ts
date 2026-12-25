import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type PlaceState } from './gameplay';
import { type OtherPlayer } from './wire';
import { type Meeting } from './meeting';
import { characterLook } from '../character-look';
import { type StandingPerson } from '../scenes/person-place';
import { addOthers, type OthersStage } from '../scenes/others';
import { type HandButton, type RoomPerson } from '../scenes/training';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) {} },
}));

const FRAME_MS = 20;
const SAMPLE_MS = 100;
const SPEED = 0.25 / 1000;
const STREET: PlaceState = { room: 'clubStreet', instance: 'club-street', width: 800, floorY: 580, minX: 40, maxX: 760, targets: [], seats: [], npcs: [] };
const PEER: OtherPlayer = { id: 7, x: 0.1, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white' };
const ME: StandingPerson = { width: 1280, height: 720, heightShare: characterLook('girl', { age: 30 }).heightShare, offset: 0 };

type Scene = Readonly<{ elapsedMs: () => number; receive: (x: number, atMs: number) => void; frame: () => number | undefined }>;

function drawnObject() {
  return {
    setPosition() { return this; }, setDisplaySize() { return this; }, setScale() { return this; },
    setVisible() { return this; }, setAlpha() { return this; }, on() { return this; }, destroy() { return this; },
  };
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function peerSceneWithLayouts(framesPerLayout: number): Scene {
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
    receive: (x, atMs) => { players = [{ ...PEER, x }]; sampledMs = start + atMs; },
    frame: () => {
      frames += 1;
      if (frames % framesPerLayout === 0) others.move(0, { me: ME, isBusy: false, buttons: [], world: STREET, nowMs: performance.now() });
      vi.advanceTimersByTime(FRAME_MS);
      others.move(FRAME_MS, { me: ME, isBusy: false, buttons: [], world: STREET, nowMs: performance.now() });
      return drawn;
    },
  };
}

function walkUnderJitter(scene: Scene, samples: number): readonly Readonly<{ t: number; middle: number }>[] {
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

describe('peer layout', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }); });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // defect: a layout without time passing (an inventory slot, a drink, a kimono) restarted the peer track, so the peer stopped
  it('keeps a walking peer moving on every frame across layouts without time passing', () => {
    const walking = walkUnderJitter(peerSceneWithLayouts(7), 30).filter(({ t }) => t >= 400);
    expect(walking.length).toBeGreaterThan(50);
    for (const [index, frame] of walking.entries()) {
      const previous = walking[index - 1];
      if (previous !== undefined) expect(frame.middle - previous.middle, `moves on at ${frame.t} ms`).toBeGreaterThan(0);
    }
  });
});
