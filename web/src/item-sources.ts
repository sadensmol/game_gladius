import type { ItemPart } from './scenes/storage';

export const ITEM_SOURCES: Readonly<Record<ItemPart, string>> = {
  plate: 'kitchen.wallCabinet.plate', mug: 'kitchen.baseCabinet.mug',
  pasta: 'kitchen.fridge.pasta', apple: 'kitchen.fridge.apple', milk: 'kitchen.fridge.milk',
  cake: 'kitchen.fridge.cake',
  waterBottle: 'kitchen.fridge.waterBottle',
  cookies: 'kitchen.wallCabinet.cookies', jam: 'kitchen.baseCabinet.jam',
  pie: 'kitchen.stove.pie', cookedPasta: 'kitchen.stove.cookedPasta',
  soap: 'toilet.washCabinet.soap', shampoo: 'toilet.washCabinet.shampoo', towel: 'toilet.wardrobe.towel',
  phone: 'bedroom.bedsideTable.phone',
  toothbrush: 'toilet.washCabinet.toothbrush',
};

export function matchesItemSource(item: ItemPart, sourceId: string): boolean {
  return ITEM_SOURCES[item] === sourceId
    || (item === 'cookies' && sourceId === 'bedroom.bedsideTable.cookies')
    || (item === 'apple' && sourceId === 'street.apple')
    || (item === 'waterBottle' && sourceId === 'varketiliShop.water')
    || (item === 'apple' && sourceId === 'varketiliShop.apple')
    || (item === 'cookies' && sourceId === 'varketiliShop.cookies')
    || (item === 'soap' && sourceId === 'varketiliShop.soap');
}
