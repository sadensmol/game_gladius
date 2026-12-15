import { vi } from 'vitest';

import { TrainingScene } from '../../scenes/training';
import type { Shown } from '../club-entrance/fake-game';

type Circle = { readonly x: number; readonly y: number; readonly radius: number; readonly color: number };
export type PhoneInventoryRecording = {
  readonly rectangles: { readonly node: Shown; readonly color: number | undefined; readonly fillAlpha: number | undefined }[];
  readonly circles: Map<Shown['listeners'], Circle[]>;
  readonly flips: Map<Shown['listeners'], boolean>;
};

export function recordPhoneInventory(): PhoneInventoryRecording[] {
  const recordings: PhoneInventoryRecording[] = [];
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const recording: PhoneInventoryRecording = { rectangles: [], circles: new Map(), flips: new Map() };
    recordings.push(recording);
    const addRectangle = this.add.rectangle.bind(this.add);
    this.add.rectangle = (...params) => {
      const rectangle = addRectangle(...params);
      const node = rectangle as unknown as Shown;
      recording.rectangles.push({ node, color: params[4], fillAlpha: params[5] });
      rectangle.setSize = (width, height = width) => {
        node.displayWidth = width;
        node.displayHeight = height;
        return rectangle;
      };
      return rectangle;
    };
    const addImage = this.add.image.bind(this.add);
    this.add.image = (...params) => {
      const image = addImage(...params);
      const node = image as unknown as Shown;
      image.setFlipX = (flip) => { recording.flips.set(node.listeners, flip); return image; };
      return image;
    };
    const addGraphics = this.add.graphics.bind(this.add);
    this.add.graphics = (...params) => {
      const graphics = addGraphics(...params);
      const node = graphics as unknown as Shown;
      let color = 0;
      const clear = graphics.clear.bind(graphics);
      graphics.clear = () => { recording.circles.set(node.listeners, []); clear(); return graphics; };
      const fillStyle = graphics.fillStyle.bind(graphics);
      graphics.fillStyle = (next, alpha) => { color = next; fillStyle(next, alpha); return graphics; };
      graphics.fillCircle = (x, y, radius) => {
        const circles = recording.circles.get(node.listeners) ?? [];
        circles.push({ x, y, radius, color });
        recording.circles.set(node.listeners, circles);
        return graphics;
      };
      return graphics;
    };
    create.apply(this, args);
  });
  return recordings;
}
