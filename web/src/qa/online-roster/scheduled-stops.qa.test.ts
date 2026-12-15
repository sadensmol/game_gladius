import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TRAIN_DOORS_OPEN } from '../../assets';
import { GameClock } from '../../game-clock';
import { onNotice, type Notice } from '../../notices';
import { handPlace } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { FakeGame } from '../club-entrance/fake-game';
import { comeInWithSettings } from '../club-warm-up/warm-up-game';
import { isHandAt, walkTo } from '../metro-stops/moves';
import { englishDevice } from '../school98/runtime';
import { EPOCH } from '../shared-time/codec';
import { FakeMeeting, meetIn } from '../together/fake-meeting';

vi.mock('phaser', () => ({
  Loader: { Events: { COMPLETE: 'complete', FILE_COMPLETE: 'filecomplete' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Scene: class {},
}));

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
