import type * as Phaser from 'phaser';
import { expect, vi } from 'vitest';

import { GAME_CLOCK_KEY } from '../../game-clock';
import { type Inventory, type InventoryEntry, emptyInventory, takeItem } from '../../inventory';
import { showNotice } from '../../notices';
import type { SchoolTime } from '../../school-day';
import { startSchoolVisit, type SchoolVisitParams } from '../../scenes/school';

type Node = {
  kind: string; text: string; x: number; y: number; displayWidth: number; displayHeight: number;
  visible: boolean; interactive: boolean; originX: number; originY: number; depth: number;
  listeners: Map<string, (() => void)[]>;
};
const PLAYER = { gender: 'girl', name: 'Test pupil', age: 30, belt: 'white', floor: 3, kimono: 'black', pet: 'none' } as const;

export function visitFixture(options: Partial<SchoolVisitParams> = {}, registry = new Map<string, unknown>(), initialTime?: SchoolTime) {
  const nodes: Node[] = [];
  const scale = { width: 1180, height: 820 };
  const clock = {
    snapshot: initialTime ?? { totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' } as SchoolTime,
    totalMs: vi.fn(() => 480_000),
    worldTime: () => ({ ...clock.snapshot }),
    run: vi.fn(), setPace: vi.fn(), setPaused: vi.fn(), nap: vi.fn(), fallAsleep: vi.fn(), applySession: vi.fn(),
  };
  if (!registry.has(GAME_CLOCK_KEY)) registry.set(GAME_CLOCK_KEY, clock);
  const draw = (kind: string, x = 0, y = 0, text = ''): object => {
    const node: Node = { kind, text, x, y, displayWidth: 100, displayHeight: 44, visible: true, interactive: false,
      originX: 0.5, originY: 0.5, depth: 0, listeners: new Map() };
    const set = (values: Partial<Node>): object => { Object.assign(node, values); return self; };
    const self: object = new Proxy(Object.assign(node, {
      setPosition: (x: number, y: number) => set({ x, y }),
      setOrigin: (originX: number, originY = originX) => set({ originX, originY }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setVisible: (visible: boolean) => set({ visible }), setDepth: (depth: number) => set({ depth }),
      setText: (text: string) => set({ text }), setInteractive: () => set({ interactive: true }),
      disableInteractive: () => set({ interactive: false }), destroy: () => set({ visible: false, interactive: false }),
      on: (event: string, call: () => void) => { node.listeners.set(event, [...(node.listeners.get(event) ?? []), call]); return self; },
    }), { get: (target, key) => key === 'width' ? node.displayWidth : key in target || key === 'then' ? Reflect.get(target, key) : () => self });
    nodes.push(node);
    return self;
  };
  let inventory: Inventory = emptyInventory();
  const acquire = vi.fn((entry: InventoryEntry): boolean => {
    const result = takeItem(inventory, entry);
    inventory = result.inventory;
    if (result.outcome === 'full') showNotice('inventoryFull');
    if (result.outcome === 'busy') showNotice('inventoryBusy');
    return result.outcome === 'taken';
  });
  const areaChanges = vi.fn();
  const scene = {
    scale, registry,
    add: {
      text: (x: number, y: number, text: string) => draw('text', x, y, text),
      rectangle: (x: number, y: number) => draw('rectangle', x, y),
      image: (x: number, y: number) => draw('image', x, y), graphics: () => draw('graphics'),
    },
  } as unknown as Phaser.Scene;
  const visit = startSchoolVisit(scene, {
    language: 'en', player: () => PLAYER, onStart: vi.fn(), near: () => true, acquire,
    itemBusy: () => inventory.using !== undefined, onAreaChange: areaChanges, ...options,
  });
  const pointerDownHandlers = (words: string): readonly (() => void)[] => {
    expect(words.trim().length, 'an interaction must have nonempty localized text').toBeGreaterThan(0);
    const label = nodes.find((node) => node.visible && node.kind === 'text' && node.text === words);
    expect(label, `the controller offers ${words}`).toBeDefined();
    if (label === undefined) return expect.fail(`the controller must offer ${words}`);
    const hit = nodes.filter((node) => node.visible && node.interactive
      && label.x >= node.x - node.originX * node.displayWidth && label.x <= node.x + (1 - node.originX) * node.displayWidth
      && label.y >= node.y - node.originY * node.displayHeight && label.y <= node.y + (1 - node.originY) * node.displayHeight)
      .sort((a, b) => a.depth - b.depth).at(-1);
    expect(hit, `${words} has an enabled action`).toBeDefined();
    const handlers = hit?.listeners.get('pointerdown') ?? [];
    expect(handlers.length, `${words} has a registered pointer action`).toBeGreaterThan(0);
    return [...handlers];
  };
  return {
    visit, registry, clock, scale, acquire, areaChanges,
    click: (words: string): void => { for (const handler of pointerDownHandlers(words)) handler(); },
    captureQueuedPointerDown: (words: string): (() => void) => {
      const handlers = pointerDownHandlers(words);
      return () => { for (const handler of handlers) handler(); };
    },
    words: () => nodes.filter((node) => node.visible && node.kind === 'text').map((node) => node.text).join('\n'),
    inventory: () => inventory,
    setInventory: (value: Inventory) => { inventory = value; },
  };
}
