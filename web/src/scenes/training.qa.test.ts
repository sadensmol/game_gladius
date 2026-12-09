import { describe, expect, it, vi } from 'vitest';

import { TRAINING_SCENE_KEY, TrainingScene } from './training';

const constructed = vi.hoisted(() => ({ configs: [] as unknown[] }));

vi.mock('phaser', () => ({
  Scene: class {
    constructor(config: unknown) {
      constructed.configs.push(config);
    }
  },
}));

const TRAINING_KEY = 'training';

function sceneKeyOf(config: unknown): unknown {
  if (typeof config === 'object' && config !== null && 'key' in config) {
    return config.key;
  }
  return config;
}

function recorder(path: string, calls: string[]): unknown {
  return new Proxy(() => undefined, {
    get: (_target, property) => recorder(`${path}.${String(property)}`, calls),
    apply: () => {
      calls.push(path);
      return recorder(`${path}()`, calls);
    },
  });
}

describe('TrainingScene', () => {
  it('is the screen named training and draws nothing over the white game background', () => {
    const calls: string[] = [];
    constructed.configs.length = 0;

    const scene = new TrainingScene();
    Object.assign(scene, { add: recorder('add', calls), make: recorder('make', calls), cameras: recorder('cameras', calls) });
    const create: unknown = Reflect.get(scene, 'create');
    if (typeof create === 'function') {
      create.call(scene);
    }

    expect(TRAINING_SCENE_KEY).toBe(TRAINING_KEY);
    expect(constructed.configs.map(sceneKeyOf), 'scene key given to Phaser').toEqual([TRAINING_KEY]);
    expect(calls, 'drawing calls on create').toEqual([]);
  });
});
