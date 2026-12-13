import type * as Phaser from 'phaser';

import { STREET_DOG_BELLOPS, STREET_DOG_BUKHANKA, STREET_DOG_CHERNOPS, STREET_DOG_TATUSHKA } from '../assets';
import type { Station } from '../metro';
import { ROOM_HEIGHT, roomScale } from './room-geometry';

export const STREET_DOGS = [
  { name: 'Буханка', station: 'samgori', picture: STREET_DOG_BUKHANKA, coat: 0xe8983e, outline: 0x88421e },
  { name: 'Чернопс', station: 'samgori', picture: STREET_DOG_CHERNOPS, coat: 0x30333e, outline: 0x171922 },
  { name: 'Беллопс', station: 'aragveli300', picture: STREET_DOG_BELLOPS, coat: 0xfafaf5, outline: 0x686471 },
  { name: 'Татушка', station: 'libertySquare', picture: STREET_DOG_TATUSHKA, coat: 0x936344, outline: 0x493026 },
] as const;

export const STREET_DOG_SIZE = { width: 200, height: 140 };

export function addStreetDogs(scene: Phaser.Scene, station: Station | undefined): { readonly show: (elapsedMs: number) => void; readonly destroy: () => void } {
  const dogs = STREET_DOGS.filter((dog) => dog.station === station).map((dog, index) => ({
    ...dog,
    index,
    shadow: scene.add.graphics().setDepth(-1.8),
    backLegs: scene.add.graphics().setDepth(-1.7 + index * 0.2),
    body: scene.add.image(0, 0, dog.picture.key).setOrigin(0.5, 0).setDepth(-1.65 + index * 0.2),
    frontLegs: scene.add.graphics().setDepth(-1.6 + index * 0.2),
  }));

  const show = (elapsedMs: number): void => {
    const { width, height } = scene.scale;
    const scale = 0.7 * roomScale(width, height);
    const dogWidth = STREET_DOG_SIZE.width * scale;
    const dogHeight = STREET_DOG_SIZE.height * scale;
    const margin = 24 * roomScale(width, height);
    for (const { index, coat, outline, body, backLegs, frontLegs, shadow } of dogs) {
      const progress = (elapsedMs / (8_000 + index * 1_300) + 0.25 + index * 0.8) % 2;
      const direction = progress < 1 ? 1 : -1;
      const x = margin + dogWidth / 2 + (width - 2 * margin - dogWidth) * (progress < 1 ? progress : 2 - progress);
      const stride = (2 * Math.PI * elapsedMs) / 360 + index * Math.PI;
      const floorY = (height * (500 + index * 18)) / ROOM_HEIGHT;
      const y = floorY - dogHeight - scale * 3 * Math.sin(stride) ** 2;
      body.setPosition(x, y).setDisplaySize(dogWidth, dogHeight).setFlipX(direction < 0);
      shadow.clear().fillStyle(0x25232b, 0.16).fillEllipse(x, floorY - scale * 4, dogWidth * 0.8, scale * 9);
      for (const [legs, phase] of [[backLegs, Math.PI], [frontLegs, 0]] as const) {
        legs.clear().setPosition(x, y).setScale(direction * scale, scale);
        for (const [hipX, offset] of [[-39, 0], [32, Math.PI]] as const) {
          const swing = Math.sin(stride + phase + offset);
          const kneeX = hipX + 16 * swing;
          const pawX = hipX + 27 * swing;
          const pawY = 130 - 13 * Math.max(0, Math.cos(stride + phase + offset));
          for (const [lineWidth, color] of [[12, outline], [8, coat]] as const) {
            legs.lineStyle(lineWidth, color).beginPath().moveTo(hipX, 83).lineTo(kneeX, 106).lineTo(pawX, pawY).strokePath();
            legs.fillStyle(color).fillCircle(pawX, pawY, lineWidth / 2);
          }
        }
      }
    }
  };

  return {
    show,
    destroy: () => {
      for (const { shadow, backLegs, body, frontLegs } of dogs) {
        for (const object of [shadow, backLegs, body, frontLegs]) object.destroy();
      }
    },
  };
}
