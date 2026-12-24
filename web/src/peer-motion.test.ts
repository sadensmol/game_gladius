import { describe, expect, it } from 'vitest';
import { addPeerSample, PEER_DELAY_MS, peerPlace, peerSampleTime, type PeerClock, type PeerTrack } from './peer-motion';

// share of the place per ms
const SPEED = 0.25 / 1000;
const FRAME = 20;
const SAMPLES = 40;
const MIN_LATENCY = 40;
const JITTER = 50;
const POSITION_AGE = 50;

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

type Published = Readonly<{ x: number; receivedMs: number }>;
type Drawn = Readonly<{ t: number; x: number; direction: number }>;
type Watched = Readonly<{ frames: readonly Drawn[]; reached: readonly Readonly<{ x: number; drawnX: number }>[] }>;

// the server publishes every 100 ms a position taken up to 50 ms earlier; it arrives 40 to 90 ms later
function publish(seed: number, direction: 1 | -1): readonly Published[] {
  const random = seeded(seed);
  const start = direction === 1 ? 0.1 : 0.9;
  return Array.from({ length: SAMPLES }, (_, k) => {
    const age = random() * POSITION_AGE;
    const jitter = random() * JITTER;
    return { x: start + direction * SPEED * (100 * k - age), receivedMs: 100 * k + MIN_LATENCY + jitter };
  });
}

function watch(published: readonly Published[]): Watched {
  let clock: PeerClock | undefined;
  let track: PeerTrack | undefined;
  let next = 0;
  const frames: Drawn[] = [];
  let due: Readonly<{ x: number; atMs: number }>[] = [];
  const reached: { x: number; drawnX: number }[] = [];
  for (let t = 0; t <= 100 * SAMPLES; t += FRAME) {
    for (let sample = published[next]; sample !== undefined && sample.receivedMs <= t; sample = published[++next]) {
      const timed = peerSampleTime(clock, sample.receivedMs);
      clock = timed.clock;
      track = addPeerSample(track, { x: sample.x, atMs: timed.atMs });
      due = [...due, { x: sample.x, atMs: sample.receivedMs + PEER_DELAY_MS }];
    }
    if (track === undefined) continue;
    const place = peerPlace(track, t);
    frames.push({ t, x: place.x, direction: place.direction });
    for (const { x } of due.filter(({ atMs }) => atMs <= t)) reached.push({ x, drawnX: place.x });
    due = due.filter(({ atMs }) => atMs > t);
  }
  return { frames, reached };
}

describe('peer-motion', () => {
  const expectEvenWalk = (direction: 1 | -1): void => {
    for (const seed of [1, 42, 203]) {
      const { frames } = watch(publish(seed, direction));
      const walking = frames.filter(({ t }) => t >= 400 && t <= 100 * (SAMPLES - 1));
      for (const [index, frame] of walking.entries()) {
        expect(frame.direction, `seed ${seed}: legs at ${frame.t} ms`).toBe(direction);
        const previous = walking[index - 1];
        if (previous !== undefined) expect(direction * (frame.x - previous.x), `seed ${seed}: moves on at ${frame.t} ms`).toBeGreaterThan(0);
      }
      for (const frame of walking) {
        const later = walking.find(({ t }) => t === frame.t + 1000);
        if (later === undefined) continue;
        const covered = direction * (later.x - frame.x);
        expect(covered, `seed ${seed}: 1 s from ${frame.t} ms`).toBeGreaterThanOrEqual(0.9 * SPEED * 1000);
        expect(covered, `seed ${seed}: 1 s from ${frame.t} ms`).toBeLessThanOrEqual(1.1 * SPEED * 1000);
      }
    }
  };

  it('walks a peer right on every frame at its real speed under arrival jitter', () => {
    expectEvenWalk(1);
  });

  it('walks a peer left on every frame at its real speed under arrival jitter', () => {
    expectEvenWalk(-1);
  });

  it('reaches each server position 150 ms after the time of its sample', () => {
    let track: PeerTrack | undefined;
    const samples = [{ atMs: 1000, x: 0.1 }, { atMs: 1100, x: 0.2 }, { atMs: 1200, x: 0.35 }, { atMs: 1300, x: 0.4 }];
    for (const sample of samples) track = addPeerSample(track, sample);
    if (track === undefined) throw new Error('no track');
    for (const { atMs, x } of samples) expect(peerPlace(track, atMs + PEER_DELAY_MS).x, `the sample of ${atMs} ms`).toBeCloseTo(x, 9);
    expect(peerPlace(track, 1050 + PEER_DELAY_MS).x, 'half way between two samples').toBeCloseTo(0.15, 9);
    expect(peerPlace(track, 1050 + PEER_DELAY_MS).direction).toBe(1);
  });

  it('reaches each jittered server position no later than 150 ms after it arrives', () => {
    const { reached } = watch(publish(7, 1));
    expect(reached.length).toBeGreaterThan(SAMPLES / 2);
    for (const { x, drawnX } of reached) expect(drawnX, `the position ${x}`).toBeGreaterThanOrEqual(x - 1e-9);
  });

  it('stands a peer that stops exactly at its last server position', () => {
    let track: PeerTrack | undefined;
    for (const [atMs, x] of [[1000, 0.1], [1100, 0.12], [1200, 0.14], [1300, 0.14], [1400, 0.14]] as const) {
      track = addPeerSample(track, { atMs, x });
    }
    if (track === undefined) throw new Error('no track');
    for (const nowMs of [1400 + PEER_DELAY_MS, 1700, 5000]) {
      const place = peerPlace(track, nowMs);
      expect(place.x, `at ${nowMs} ms`).toBeCloseTo(0.14, 12);
      expect(place.direction, `at ${nowMs} ms`).toBe(0);
    }
  });

  it('holds a peer with one known position at that position', () => {
    const track = addPeerSample(undefined, { atMs: 1000, x: 0.3 });
    for (const nowMs of [1000, 1000 + PEER_DELAY_MS, 3000]) {
      expect(peerPlace(track, nowMs), `at ${nowMs} ms`).toEqual({ x: 0.3, direction: 0 });
    }
  });

  it('walks a peer on for at most 100 ms when samples come late, then waits', () => {
    let track: PeerTrack | undefined;
    for (let k = 0; k <= 5; k += 1) track = addPeerSample(track, { atMs: 1000 + 100 * k, x: 0.1 + 0.02 * k });
    if (track === undefined) throw new Error('no track');
    const newest = 1500 + PEER_DELAY_MS;
    expect(peerPlace(track, newest).x).toBeCloseTo(0.2, 9);
    expect(peerPlace(track, newest + 50).x, 'walks on').toBeCloseTo(0.21, 9);
    expect(peerPlace(track, newest + 50).direction).toBe(1);
    for (const nowMs of [newest + 100, newest + 101, newest + 400, newest + 5000]) {
      expect(peerPlace(track, nowMs).x, `waits at ${nowMs} ms`).toBeCloseTo(0.22, 9);
    }
    expect(peerPlace(track, newest + 5000).direction, 'stands while it waits').toBe(0);
  });

  it('keeps about one second of samples over a long walk', () => {
    let track: PeerTrack | undefined;
    for (let k = 0; k < 200; k += 1) track = addPeerSample(track, { atMs: 1000 + 100 * k, x: (k % 50) / 100 });
    if (track === undefined) throw new Error('no track');
    expect(track.samples.length).toBeGreaterThanOrEqual(2);
    expect(track.samples.length).toBeLessThanOrEqual(15);
    const times = track.samples.map(({ atMs }) => atMs);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(peerPlace(track, 1000 + 100 * 199 + PEER_DELAY_MS).x).toBeCloseTo(0.49, 9);
  });

  it('times the first sample at its arrival and fits jittered arrivals to the 100 ms rhythm', () => {
    const arrivals = publish(203, 1).map(({ receivedMs }) => receivedMs + 10_000);
    let clock: PeerClock | undefined;
    const times: number[] = [];
    for (const receivedMs of arrivals) {
      const timed = peerSampleTime(clock, receivedMs);
      clock = timed.clock;
      times.push(timed.atMs);
      expect(timed.atMs, `never after the arrival at ${receivedMs}`).toBeLessThanOrEqual(receivedMs);
      expect(timed.atMs, `not long before the arrival at ${receivedMs}`).toBeGreaterThanOrEqual(receivedMs - 100);
    }
    expect(times[0]).toBe(arrivals[0]);
    const deviation = (values: readonly number[]): number =>
      values.slice(1).reduce((sum, value, index) => sum + Math.abs(value - (values[index] ?? 0) - 100), 0) / (values.length - 1);
    expect(deviation(times), 'fitted spacing against arrival spacing').toBeLessThanOrEqual(deviation(arrivals) / 2);
  });

  it('fits skipped samples to whole 100 ms steps and starts again after a gap over 1 s', () => {
    let clock: PeerClock | undefined;
    const time = (receivedMs: number): number => {
      const timed = peerSampleTime(clock, receivedMs);
      clock = timed.clock;
      return timed.atMs;
    };
    expect([time(1000), time(1100), time(1200)]).toEqual([1000, 1100, 1200]);
    const skipped = time(1505);
    expect(skipped, 'three steps later').toBeGreaterThanOrEqual(1500);
    expect(skipped, 'three steps later').toBeLessThanOrEqual(1505);
    expect(time(2600), 'a gap over 1 s').toBe(2600);
    expect(time(2650), 'an early arrival').toBeLessThanOrEqual(2650);
  });
});
