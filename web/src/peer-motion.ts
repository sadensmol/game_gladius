import type { WalkDirection } from './person-motion';

export const PEER_DELAY_MS = 150;
export const PEER_EXTRAPOLATION_MS = 100;
export const PEER_SAMPLE_MS = 100;

// an arrival this much later than the fitted rhythm moves the rhythm by this share, so a slower route is learned in seconds
const LATE_PULL = 0.05;
const RESTART_GAP_MS = 1000;
const KEPT_MS = 1000;

export type PeerClock = Readonly<{ atMs: number; receivedMs: number }>;
// x is the wire share 0–1 of the place; atMs is on the local performance.now() clock
export type PeerSample = Readonly<{ x: number; atMs: number }>;
export type PeerTrack = Readonly<{ samples: readonly PeerSample[] }>;
export type PeerPlace = Readonly<{ x: number; direction: WalkDirection }>;

// the earliest arrivals set the rhythm: an early one moves it at once, because a sample is never timed after its arrival
export function peerSampleTime(clock: PeerClock | undefined, receivedMs: number): Readonly<{ clock: PeerClock; atMs: number }> {
  const restart = { clock: { atMs: receivedMs, receivedMs }, atMs: receivedMs };
  if (clock === undefined || receivedMs - clock.receivedMs > RESTART_GAP_MS) return restart;
  const steps = Math.max(1, Math.round((receivedMs - clock.atMs - PEER_SAMPLE_MS / 4) / PEER_SAMPLE_MS));
  const expected = clock.atMs + steps * PEER_SAMPLE_MS;
  const atMs = receivedMs <= expected ? receivedMs : expected + (receivedMs - expected) * LATE_PULL;
  if (atMs < receivedMs - PEER_SAMPLE_MS) return restart;
  return { clock: { atMs, receivedMs }, atMs };
}

export function addPeerSample(track: PeerTrack | undefined, sample: PeerSample): PeerTrack {
  const earlier = (track?.samples ?? []).filter(({ atMs }) => atMs < sample.atMs);
  const kept = earlier.filter(({ atMs }, index) => atMs >= sample.atMs - KEPT_MS || index === earlier.length - 1);
  return { samples: [...kept, sample] };
}

function directionOf(way: number): WalkDirection {
  return way > 0 ? 1 : way < 0 ? -1 : 0;
}

export function peerPlace({ samples }: PeerTrack, nowMs: number): PeerPlace {
  const first = samples[0];
  const newest = samples.at(-1);
  if (first === undefined || newest === undefined) return { x: 0, direction: 0 };
  const at = nowMs - PEER_DELAY_MS;
  if (at <= first.atMs || samples.length === 1) return { x: first.x, direction: 0 };
  const after = samples.findIndex(({ atMs }) => atMs >= at);
  if (after > 0) {
    const from = samples[after - 1];
    const to = samples[after];
    if (from === undefined || to === undefined) return { x: newest.x, direction: 0 };
    return { x: from.x + (to.x - from.x) * (at - from.atMs) / (to.atMs - from.atMs), direction: directionOf(to.x - from.x) };
  }
  const before = samples.at(-2);
  if (before === undefined) return { x: newest.x, direction: 0 };
  const speed = (newest.x - before.x) / (newest.atMs - before.atMs);
  const ahead = at - newest.atMs;
  return { x: Math.min(1, Math.max(0, newest.x + speed * Math.min(ahead, PEER_EXTRAPOLATION_MS))), direction: ahead < PEER_EXTRAPOLATION_MS ? directionOf(speed) : 0 };
}
