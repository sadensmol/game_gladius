import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const RATE = 22050;
const SECONDS = 8;
const TAU = 2 * Math.PI;
const check = process.argv.includes('--check');
const onlyRoom = process.argv.find((arg) => arg.startsWith('--room='))?.slice('--room='.length);
const motifs = [
  ['bedroom', 60, 0.008, 1, 1200, 0.035],
  ['hall', 90, 0.012, 3, 1900, 0.18],
  ['kitchen', 100, 0.022, 2, 2300, 0.06],
  ['toilet', 120, 0.008, 3.5, 1500, 0.09],
  ['corridor', 80, 0.015, 2, 180, 0.18],
  ['lift', 55, 0.045, 0.25, 110, 0.6],
  ['ground', 75, 0.02, 4, 240, 0.22],
  ['street', 40, 0.045, 4, 300, 1.4],
  ['varketili', 135, 0.027, 4, 660, 0.4],
  ['firstTrain', 65, 0.055, 0.5, 160, 0.09],
  ['stationSquare', 150, 0.025, 4, 780, 0.5],
  ['passage', 95, 0.023, 1, 210, 0.2],
  ['stationSquare2', 165, 0.03, 2, 880, 0.35],
  ['secondTrain', 85, 0.05, 0.4, 195, 0.08],
  ['technicalUniversity', 180, 0.02, 4, 990, 0.45],
  ['universityStreet', 45, 0.035, 2, 2200, 0.16],
  ['clubStreet', 50, 0.028, 1.6, 280, 0.25],
  ['mcdonalds', 110, 0.032, 2, 2500, 0.04],
  ['club', 70, 0.012, 1, 130, 0.25],
  ['samgori', 140, 0.025, 4, 700, 0.35],
  ['isani', 145, 0.023, 4, 740, 0.4],
  ['aragveli300', 155, 0.024, 2, 800, 0.3],
  ['avlabari', 160, 0.022, 4, 840, 0.4],
  ['libertySquare', 170, 0.025, 4, 900, 0.35],
  ['rustaveli', 175, 0.024, 2, 940, 0.3],
  ['marjanishvili', 185, 0.026, 4, 1020, 0.35],
  ['tsereteli', 190, 0.023, 2, 1060, 0.3],
  ['varketiliStreet', 42, 0.03, 4, 320, 1.2],
  ['varketiliSight', 48, 0.02, 2, 1800, 0.15],
  ['samgoriStreet', 44, 0.04, 4, 340, 1.1],
  ['samgoriSight', 58, 0.03, 1, 1600, 0.08],
  ['isaniStreet', 46, 0.035, 4, 360, 1.3],
  ['isaniSight', 62, 0.023, 2, 1700, 0.1],
  ['aragveli300Street', 52, 0.025, 4, 380, 1.1],
  ['aragveli300Sight', 66, 0.018, 4, 1300, 0.2],
  ['avlabariStreet', 54, 0.028, 4, 400, 1.2],
  ['avlabariSight', 72, 0.017, 4, 1100, 0.5],
  ['libertySquareStreet', 56, 0.042, 4, 420, 1.4],
  ['libertySquareSight', 76, 0.025, 2, 1400, 0.15],
  ['rustaveliStreet', 58, 0.036, 4, 440, 1.2],
  ['rustaveliSight', 78, 0.02, 4, 1200, 0.4],
  ['marjanishviliStreet', 62, 0.033, 4, 460, 1.1],
  ['marjanishviliSight', 82, 0.022, 2, 1500, 0.18],
  ['tsereteliStreet', 64, 0.026, 4, 480, 1.3],
  ['tsereteliSight', 88, 0.018, 2, 2000, 0.16],
  ['stationSquareStreet', 66, 0.043, 4, 500, 1.2],
  ['stationSquareSight', 92, 0.03, 2, 620, 0.4],
  ['firstTrainBack', 75, 0.052, 0.5, 175, 0.08],
  ['secondTrainBack', 95, 0.048, 0.4, 215, 0.09],
  ['school98', 105, 0.014, 2, 260, 0.12],
  ['isaniShopping', 98, 0.019, 2, 1620, 0.09],
  ['varketiliShop', 92, 0.018, 2.7, 1450, 0.045],
];

function wav(samples) {
  const file = Buffer.alloc(44 + samples.length * 2);
  file.write('RIFF', 0);
  file.writeUInt32LE(file.length - 8, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(RATE, 24);
  file.writeUInt32LE(RATE * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((sample, index) => file.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), 44 + index * 2));
  return file;
}

function deliver(name, samples) {
  const file = wav(samples);
  const path = new URL(`../src/assets/sounds/${name}.wav`, import.meta.url);
  if (check) {
    if (!file.equals(readFileSync(path))) throw new Error(`audio does not match recipe: ${name}`);
  } else {
    writeFileSync(path, file);
  }
  const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  const rms = Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
  console.log(`${name} seconds=${samples.length / RATE} peak=${peak.toFixed(4)} rms=${rms.toFixed(4)} sha256=${createHash('sha256').update(file).digest('hex')}`);
}

for (const [number, [room, hum, noise, period, pitch, pulseLength]] of motifs.entries()) {
  if (onlyRoom !== undefined && room !== onlyRoom) continue;
  let seed = 138 + number;
  let air = 0;
  const samples = Array.from({ length: RATE * SECONDS }, (_, index) => {
    const t = index / RATE;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    air = 0.94 * air + 0.06 * (seed / 2147483648 - 1);
    const pulseTime = (t + number / 8) % period;
    const envelope = pulseTime < pulseLength ? Math.sin(Math.PI * pulseTime / pulseLength) ** 2 : 0;
    const pulse = room === 'club' || room === 'passage' || room === 'corridor'
      ? air * 1.5
      : Math.sin(TAU * (pitch * pulseTime + (room === 'hall' || room === 'universityStreet' ? 300 * pulseTime ** 2 : 0)));
    const sample = 0.02 * Math.sin(TAU * hum * t) + noise * air + 0.055 * envelope * pulse;
    // a short boundary taper joins deterministic noise to silence without a click
    return sample * Math.min(1, t / 0.015, (SECONDS - t - 1 / RATE) / 0.015);
  });
  deliver(`location-${room}`, samples);
}

const melody = [60, 64, 67, 69, 67, 64, 62, 64, 60, 62, 64, 67, 64, 62, 60, 55];
const roots = [48, 45, 53, 43];
const music = Array.from({ length: RATE * 16 }, (_, index) => {
  const t = index / RATE;
  const beat = Math.floor(t);
  const phase = t - beat;
  const note = melody[beat];
  const root = roots[Math.floor(t / 4)];
  const hz = 440 * 2 ** ((note - 69) / 12);
  const bassHz = 440 * 2 ** ((root - 69) / 12);
  const envelope = Math.sin(Math.PI * phase) ** 2;
  const bassPhase = (t % 4) / 4;
  return 0.14 * envelope * (Math.sin(TAU * hz * phase) + 0.2 * Math.sin(TAU * 2 * hz * phase))
    + 0.07 * Math.sin(Math.PI * bassPhase) ** 2 * Math.sin(TAU * bassHz * (t % 4));
});
if (onlyRoom === undefined) deliver('background-music', music);
