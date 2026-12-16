import { afterEach, describe, expect, it, vi } from 'vitest';

import { metroPictures } from '../../scenes/metro-rooms';
import { boxOf, FakeGame, type Box } from '../club-entrance/fake-game';
import { clockAtMinute } from '../metro-stops/moves';

vi.mock('phaser', () => ({ Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } }, Scene: class {} }));
afterEach(() => vi.restoreAllMocks());

const STATIONS = ['varketili', 'samgori', 'isani', 'aragveli300', 'avlabari', 'libertySquare', 'rustaveli', 'marjanishvili', 'stationSquare', 'tsereteli'] as const;

function overlaps(a: Box, b: Box): boolean {
  return Math.min(a.left + a.width, b.left + b.width) > Math.max(a.left, b.left)
    && Math.min(a.top + a.height, b.top + b.height) > Math.max(a.top, b.top);
}

describe('review scenery composition regressions', () => {
  it('B2-frontage-sides renders local frontage beyond both landmark sides without covering the complete sight or return', () => {
    for (const station of STATIONS) {
      const room = `${station}Sight` as const;
      const game = new FakeGame({ room, from: `${station}Street`, kimonoOn: true }, {
        size: { width: 800, height: 600 }, player: { homeStop: station === 'varketili' ? 'isani' : 'varketili' },
      });
      const selected = metroPictures(room, 'varketili');
      const sightAsset = selected.find(({ part }) => part === 'sight')?.asset ?? expect.fail(`${room}: missing sight selection`);
      const sights = game.pictures(sightAsset);
      expect(sights, `${room}: exactly one complete, non-tiled landmark`).toHaveLength(1);
      const sight = sights[0] ?? expect.fail('missing actual landmark drawing');
      expect({ width: sight.displayWidth, height: sight.displayHeight }, 'the complete reference setting is not squeezed').toEqual({ width: 800, height: 420 });
      const frontage = selected.filter(({ part }) => part === 'frontage').flatMap(({ asset }) => game.pictures(asset));
      expect(frontage.length, `${room}: extended sides need actual local frontage, not only sky and boundary walls`).toBeGreaterThan(0);
      for (const drawing of frontage) {
        expect(drawing.interactive, 'decorative frontage never takes input').toBe(false);
        if (overlaps(boxOf(drawing), boxOf(sight))) expect(drawing.depth, 'frontage cannot cover the complete central setting').toBeLessThan(sight.depth);
      }
      game.holdButton('left', 12_000, 100);
      const leftSight = boxOf(sight);
      expect(frontage.some((drawing) => {
        const box = boxOf(drawing);
        return Math.min(box.left + box.width, leftSight.left, 800) > Math.max(0, box.left);
      }), `${room}: left-side frontage is drawn in the explored view`).toBe(true);
      game.holdButton('right', 12_000, 100);
      const rightSight = boxOf(sight);
      expect(frontage.some((drawing) => {
        const box = boxOf(drawing);
        return Math.min(box.left + box.width, 800) > Math.max(0, box.left, rightSight.left + rightSight.width);
      }), `${room}: right-side frontage is drawn in the explored view`).toBe(true);
      expect(game.room).toBe(room);
      game.approach('left');
      game.tapDoor('left');
      for (let elapsed = 0; elapsed < 1_000 && game.room !== `${station}Street`; elapsed += 20) game.run(20);
      expect(game.opened, 'the real left return remains usable exactly once').toEqual([`${station}Street`]);
      expect(game.room).toBe(`${station}Street`);
    }
  });

  it('B3-train-layers keeps selected station architecture behind an overlapping carriage and its visible door layer', () => {
    for (const minute of [1, 3.5, 9.5]) {
      const game = new FakeGame({ room: 'samgori', from: 'samgoriStreet', kimonoOn: true }, { size: { width: 800, height: 600 }, clock: clockAtMinute(minute) });
      const selected = metroPictures('samgori', 'varketili');
      const trainAsset = selected.find(({ part }) => part === 'train')?.asset ?? expect.fail('missing selected carriage');
      const trains = game.pictures(trainAsset);
      expect(trains, `minute ${minute}: an actual visible carriage`).toHaveLength(1);
      const train = trains[0] ?? expect.fail('missing drawn carriage');
      const architecture = selected.filter(({ part }) => part === 'architecture').flatMap(({ asset }) => game.pictures(asset));
      expect(architecture.length, 'retain real station architecture instead of deleting its cues').toBeGreaterThan(0);
      const order = game.shown();
      for (const { asset } of selected.filter(({ part }) => part === 'trainDoor')) {
        for (const door of game.pictures(asset)) {
          expect(overlaps(boxOf(door), boxOf(train)), 'the visible door layer stays attached to its actual carriage').toBe(true);
          expect(order.indexOf(door), 'a separate visible door belongs in front of its carriage').toBeGreaterThan(order.indexOf(train));
        }
      }
      const blockers = architecture.filter((drawing) => overlaps(boxOf(drawing), boxOf(train)) && order.indexOf(drawing) > order.indexOf(train));
      expect(blockers.map(({ key, depth }) => ({ key, depth, carriageDepth: train.depth })), `minute ${minute}: architecture cannot split the overlapping carriage/door render order`).toEqual([]);
    }
  });
});
