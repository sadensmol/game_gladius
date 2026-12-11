import { afterEach, assert, expect, it, vi } from 'vitest';

import { CHARACTER_REGISTRY_KEY } from '../character';
import type { Meeting } from '../meet/meeting';
import { boxOf, FakeGame } from '../qa/club-entrance/fake-game';
import { FakeMeeting, meetIn } from '../qa/together/fake-meeting';
import { buttonLayout, TrainingScene } from './training';

const runtime = vi.hoisted(() => ({ scene: undefined as unknown, resume: undefined as (() => void) | undefined }));

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {
    constructor() {
      runtime.scene = this;
      let events: object;
      Object.defineProperty(this, 'events', {
        get: () => events,
        set: (value: { on: (event: string, listener: () => void) => unknown }) => {
          const on = value.on;
          value.on = (event, listener) => {
            if (event === 'resume') runtime.resume = listener;
            return on(event, listener);
          };
          events = value;
        },
      });
    }
  },
}));

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('keeps lesson presence suspended through global resizes until explicit resume', () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
  const meeting = new FakeMeeting();
  const transport: Meeting = meeting;
  const publish = vi.spyOn(transport, 'here');
  meetIn(transport);
  const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { hasSounds: false, player: { age: 30 } });
  const scene = runtime.scene;
  assert(scene instanceof TrainingScene);
  scene.scene.launch = vi.fn();
  scene.scene.pause = vi.fn();
  game.run(100);
  expect(publish.mock.calls.at(-1)?.[2], 'warm-up eligibility').toBe(true);
  for (let ms = 0; ms < 120_000 && !game.texts().includes('Practice'); ms += 100) game.run(100);
  const practice = game.shown().find(({ kind, text }) => kind === 'text' && text === 'Practice');
  assert(practice !== undefined);
  expect(publish.mock.calls.at(-1)?.[2], 'eligibility after preparation').toBe(false);
  const box = boxOf(practice);
  game.tap({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  game.run(1800);
  expect(publish.mock.calls.at(-1)?.[2], 'practice eligibility').toBe(true);
  game.tap(buttonLayout(game.window.width, game.window.height).settings);
  expect(meeting.aways).toBe(1);
  const published = meeting.sent.length;
  for (const size of [{ width: 820, height: 1180 }, { width: 0, height: 0 }, { width: 1280, height: 720 }]) {
    game.resize(size);
    expect(meeting.sent, 'global resize must not publish while settings are open').toHaveLength(published);
    game.run(1000);
    expect(meeting.sent, 'paused layouts must not re-enter the club').toHaveLength(published);
  }
  const get = scene.registry.get.bind(scene.registry);
  vi.spyOn(scene.registry, 'get').mockImplementation((key) => key === CHARACTER_REGISTRY_KEY
    ? { gender: 'boy', age: 50, name: 'Private', pet: 'none', belt: 'white', kimono: 'black', floor: 1 }
    : get(key));
  assert(runtime.resume !== undefined);
  runtime.resume();
  expect(publish.mock.calls.at(-1)?.[2], 'resumed practice remains unavailable for high fives').toBe(true);
  expect(meeting.sent.length).toBeGreaterThan(published);
  expect(meeting.sent.at(-1)?.character).toEqual(expect.objectContaining({ gender: 'boy', age: 50, kimono: 'black' }));
  game.run(3500);
  expect(game.texts()).not.toContain('Frame');
  game.run(100);
  expect(game.texts()).toContain('Frame');
});
