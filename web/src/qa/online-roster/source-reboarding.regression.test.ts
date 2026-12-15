import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TRAIN_DOORS_OPEN } from '../../assets';
import { GameClock } from '../../game-clock';
import { TEXTS } from '../../texts';
import { FakeGame } from '../club-entrance/fake-game';
import { goThroughTrainDoors } from '../metro-stops/moves';
import { englishDevice } from '../school98/runtime';
import { EPOCH } from '../shared-time/codec';
import { FakeMeeting, meetIn } from '../together/fake-meeting';

vi.mock('phaser', () => ({
  Loader: { Events: { COMPLETE: 'complete', FILE_COMPLETE: 'filecomplete' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

beforeEach(() => { vi.useFakeTimers(); englishDevice(); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('source-corrected scheduled reboarding', () => {
  it.each(['forward correction', 'backward correction', 'demotion'] as const)(
    'keeps the remaining origin stop without claiming a new public run after %s', (transition) => {
      const meeting = new FakeMeeting();
      meetIn(meeting);
      const clock = new GameClock();
      clock.applySession({ epoch: EPOCH, sequence: 1, mode: 'shared', gameTimeMs: 480_750 });
      const game = new FakeGame({ room: 'varketili', from: 'street', kimonoOn: true }, { clock });
      goThroughTrainDoors(game, 'firstTrain');
      expect(meeting.sent.at(-1)?.place).toBe('ft-480000');
      clock.applySession({ epoch: EPOCH, sequence: 2, mode: 'shared', gameTimeMs: 481_000 });
      const epoch = 'abcdef0123456789abcdef0123456789';
      const correctedNow = transition === 'forward correction' ? 900_000 : transition === 'backward correction' ? 480_000 : 481_000;
      if (transition === 'demotion') clock.applySession({ epoch: EPOCH, sequence: 3, mode: 'solo', gameTimeMs: correctedNow });
      else {
        clock.disconnect();
        clock.applySession({ epoch, sequence: 1, mode: 'shared', gameTimeMs: correctedNow });
      }
      game.resize({ width: 820, height: 1180 });
      game.run(20);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      expect(game.texts()).toContain(TEXTS.en.stations.varketili);
      goThroughTrainDoors(game, 'varketili');
      goThroughTrainDoors(game, 'firstTrain');
      expect(meeting.sent.at(-1)?.place).toMatch(/^[A-Za-z0-9-]{1,32}$/);
      expect(meeting.sent.at(-1)?.place).not.toBe('firstTrain');
      expect(meeting.sent.at(-1)?.place).not.toMatch(/^(ft|ftb|st|stb)-/);
      expect(game.texts()).toContain(TEXTS.en.stations.varketili);
      let sequence = 1;
      const at = (gameTimeMs: number): void => {
        if (clock.shared()) clock.applySession({ epoch, sequence: ++sequence, mode: 'shared', gameTimeMs });
        else clock.run(3 * (gameTimeMs - clock.totalMs()));
        game.run(20);
      };
      at(correctedNow + 999);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      at(correctedNow + 1_000);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(0);
      expect(game.texts()).toContain(TEXTS.en.stations.samgori);
      at(correctedNow + 2_000);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      goThroughTrainDoors(game, 'samgori');
    },
  );
});
