import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SIGHTS } from '../../assets';
import { CITY_STATIONS, type CityStation } from '../../metro';
import { metroPictures } from '../../scenes/metro-rooms';
import { streetBox } from '../../scenes/street-world';
import { FakeRunGame, stubEnglishStorage } from './run-game';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

type SvgBox = {
  readonly tag: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly filled: boolean;
};

const WEB_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const SEAM_EPSILON = 0.5;
const MAX_LOCAL_FEATURE_WIDTH = 2000;

function readSvgText(url: string): string {
  if (url.startsWith('data:image/svg+xml;base64,')) {
    return Buffer.from(url.slice('data:image/svg+xml;base64,'.length), 'base64').toString('utf8');
  }
  if (url.startsWith('data:image/svg+xml,')) {
    return decodeURIComponent(url.slice('data:image/svg+xml,'.length));
  }
  const clean = url.split('?')[0]?.replace(/^\//, '') ?? '';
  return readFileSync(resolve(WEB_ROOT, clean), 'utf8');
}

function readAttr(attrs: string, name: string): string | undefined {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(attrs);
  return match?.[1] ?? match?.[2];
}

function parsePathSubpaths(d: string): readonly { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number }[] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const subpaths: { minX: number; maxX: number; minY: number; maxY: number }[] = [];
  let current: { minX: number; maxX: number; minY: number; maxY: number } | undefined;
  let cmd = '';
  let i = 0;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  const num = (): number => Number.parseFloat(tokens[i++] ?? '0');
  const addPoint = (x: number, y: number): void => {
    if (current === undefined) {
      current = { minX: x, maxX: x, minY: y, maxY: y };
      subpaths.push(current);
    } else {
      current.minX = Math.min(current.minX, x);
      current.maxX = Math.max(current.maxX, x);
      current.minY = Math.min(current.minY, y);
      current.maxY = Math.max(current.maxY, y);
    }
  };

  while (i < tokens.length) {
    const token = tokens[i] ?? '';
    if (/^[a-zA-Z]$/.test(token)) {
      cmd = token;
      i += 1;
    }
    switch (cmd) {
      case 'M':
      case 'm': {
        const rel = cmd === 'm';
        const nx = (rel ? cx : 0) + num();
        const ny = (rel ? cy : 0) + num();
        cx = nx;
        cy = ny;
        sx = nx;
        sy = ny;
        current = { minX: nx, maxX: nx, minY: ny, maxY: ny };
        subpaths.push(current);
        cmd = rel ? 'l' : 'L';
        break;
      }
      case 'L':
      case 'l':
      case 'T':
      case 't': {
        const rel = cmd === 'l' || cmd === 't';
        cx = (rel ? cx : 0) + num();
        cy = (rel ? cy : 0) + num();
        addPoint(cx, cy);
        break;
      }
      case 'H':
      case 'h': {
        cx = (cmd === 'h' ? cx : 0) + num();
        addPoint(cx, cy);
        break;
      }
      case 'V':
      case 'v': {
        cy = (cmd === 'v' ? cy : 0) + num();
        addPoint(cx, cy);
        break;
      }
      case 'Q':
      case 'q':
      case 'S':
      case 's': {
        const rel = cmd === 'q' || cmd === 's';
        const x1 = (rel ? cx : 0) + num();
        const y1 = (rel ? cy : 0) + num();
        const x2 = (rel ? cx : 0) + num();
        const y2 = (rel ? cy : 0) + num();
        addPoint(x1, y1);
        addPoint(x2, y2);
        cx = x2;
        cy = y2;
        break;
      }
      case 'C':
      case 'c': {
        const rel = cmd === 'c';
        const x1 = (rel ? cx : 0) + num();
        const y1 = (rel ? cy : 0) + num();
        const x2 = (rel ? cx : 0) + num();
        const y2 = (rel ? cy : 0) + num();
        const x3 = (rel ? cx : 0) + num();
        const y3 = (rel ? cy : 0) + num();
        addPoint(x1, y1);
        addPoint(x2, y2);
        addPoint(x3, y3);
        cx = x3;
        cy = y3;
        break;
      }
      case 'A':
      case 'a': {
        const rel = cmd === 'a';
        num();
        num();
        num();
        num();
        num();
        const nx = (rel ? cx : 0) + num();
        const ny = (rel ? cy : 0) + num();
        addPoint(nx, ny);
        cx = nx;
        cy = ny;
        break;
      }
      case 'Z':
      case 'z': {
        cx = sx;
        cy = sy;
        break;
      }
      default: {
        i += 1;
        break;
      }
    }
  }
  return subpaths;
}

function parseSvgShapes(svg: string): readonly SvgBox[] {
  const shapes: SvgBox[] = [];
  const stack: { readonly tx: number; readonly ty: number; readonly fill?: string }[] = [{ tx: 0, ty: 0 }];
  const tagRegex = /<(\/?)(g|path|rect|circle|ellipse|polygon|polyline|line)\b([^>]*)>/gi;

  for (const match of svg.matchAll(tagRegex)) {
    const closing = match[1] === '/';
    const tag = (match[2] ?? '').toLowerCase();
    const attrs = match[3] ?? '';
    const selfClosing = attrs.trimEnd().endsWith('/');

    if (tag === 'g') {
      if (closing) {
        if (stack.length > 1) stack.pop();
      } else if (!selfClosing) {
        const parent = stack.at(-1) ?? { tx: 0, ty: 0 };
        const transform = readAttr(attrs, 'transform') ?? '';
        const tr = /translate\(\s*([-+]?\d*\.?\d+)(?:[\s,]+([-+]?\d*\.?\d+))?\s*\)/.exec(transform);
        const tx = parent.tx + (tr?.[1] !== undefined ? Number.parseFloat(tr[1]) : 0);
        const ty = parent.ty + (tr?.[2] !== undefined ? Number.parseFloat(tr[2]) : 0);
        const fill = readAttr(attrs, 'fill') ?? parent.fill;
        stack.push({ tx, ty, ...(fill === undefined ? {} : { fill }) });
      }
      continue;
    }
    if (closing) continue;

    const ctx = stack.at(-1) ?? { tx: 0, ty: 0 };
    const fill = readAttr(attrs, 'fill') ?? ctx.fill;
    const stroke = readAttr(attrs, 'stroke');
    const strokeWidth = stroke !== undefined && stroke !== 'none' ? Number.parseFloat(readAttr(attrs, 'stroke-width') ?? '1') : 0;
    const pad = strokeWidth / 2;
    const filled = fill !== 'none' && (fill !== undefined || stroke === undefined);

    if (tag === 'path') {
      const d = readAttr(attrs, 'd') ?? '';
      for (const box of parsePathSubpaths(d)) {
        shapes.push({
          tag,
          minX: ctx.tx + box.minX - pad,
          maxX: ctx.tx + box.maxX + pad,
          minY: ctx.ty + box.minY - pad,
          maxY: ctx.ty + box.maxY + pad,
          filled,
        });
      }
    } else if (tag === 'rect') {
      const x = Number.parseFloat(readAttr(attrs, 'x') ?? '0');
      const y = Number.parseFloat(readAttr(attrs, 'y') ?? '0');
      const w = Number.parseFloat(readAttr(attrs, 'width') ?? '0');
      const h = Number.parseFloat(readAttr(attrs, 'height') ?? '0');
      if (w > 0 && h > 0) {
        shapes.push({ tag, minX: ctx.tx + x - pad, maxX: ctx.tx + x + w + pad, minY: ctx.ty + y - pad, maxY: ctx.ty + y + h + pad, filled });
      }
    } else if (tag === 'circle') {
      const cx = Number.parseFloat(readAttr(attrs, 'cx') ?? '0');
      const cy = Number.parseFloat(readAttr(attrs, 'cy') ?? '0');
      const r = Number.parseFloat(readAttr(attrs, 'r') ?? '0');
      if (r > 0) {
        shapes.push({ tag, minX: ctx.tx + cx - r - pad, maxX: ctx.tx + cx + r + pad, minY: ctx.ty + cy - r - pad, maxY: ctx.ty + cy + r + pad, filled });
      }
    } else if (tag === 'ellipse') {
      const cx = Number.parseFloat(readAttr(attrs, 'cx') ?? '0');
      const cy = Number.parseFloat(readAttr(attrs, 'cy') ?? '0');
      const rx = Number.parseFloat(readAttr(attrs, 'rx') ?? '0');
      const ry = Number.parseFloat(readAttr(attrs, 'ry') ?? '0');
      if (rx > 0 && ry > 0) {
        shapes.push({ tag, minX: ctx.tx + cx - rx - pad, maxX: ctx.tx + cx + rx + pad, minY: ctx.ty + cy - ry - pad, maxY: ctx.ty + cy + ry + pad, filled });
      }
    } else if (tag === 'polygon' || tag === 'polyline') {
      const coords = (readAttr(attrs, 'points') ?? '').match(/[-+]?(?:\d+\.?\d*|\.\d+)/g)?.map(Number) ?? [];
      const xs = coords.filter((_, idx) => idx % 2 === 0);
      const ys = coords.filter((_, idx) => idx % 2 === 1);
      if (xs.length > 0 && ys.length > 0) {
        shapes.push({
          tag,
          minX: ctx.tx + Math.min(...xs) - pad,
          maxX: ctx.tx + Math.max(...xs) + pad,
          minY: ctx.ty + Math.min(...ys) - pad,
          maxY: ctx.ty + Math.max(...ys) + pad,
          filled,
        });
      }
    } else if (tag === 'line') {
      const x1 = Number.parseFloat(readAttr(attrs, 'x1') ?? '0');
      const y1 = Number.parseFloat(readAttr(attrs, 'y1') ?? '0');
      const x2 = Number.parseFloat(readAttr(attrs, 'x2') ?? '0');
      const y2 = Number.parseFloat(readAttr(attrs, 'y2') ?? '0');
      shapes.push({
        tag,
        minX: ctx.tx + Math.min(x1, x2) - pad,
        maxX: ctx.tx + Math.max(x1, x2) + pad,
        minY: ctx.ty + Math.min(y1, y2) - pad,
        maxY: ctx.ty + Math.max(y1, y2) + pad,
        filled: false,
      });
    }
  }
  return shapes;
}

function seamViolations(station: CityStation): readonly { readonly seam: number; readonly minX: number; readonly maxX: number }[] {
  const room = `${station}Sight` as const;
  const homeStop = station === 'varketili' ? 'isani' : 'varketili';
  const game = new FakeRunGame({ room, from: `${station}Street`, kimonoOn: true }, { player: { homeStop } });
  const descriptor = metroPictures(room, homeStop).find(({ part }) => part === 'frontage');
  expect(descriptor, `${room}: must select a frontage asset`).toBeDefined();
  const asset = descriptor?.asset ?? expect.fail(`${room}: missing frontage`);
  const rendered = game.pictures(asset);
  expect(rendered.length, `${room}: frontage must render`).toBeGreaterThan(0);

  const sight = streetBox(room, 'sight');
  const seams = new Set<number>([sight.x, sight.x + sight.width]);
  for (const drawing of rendered) {
    if (drawing.crop !== undefined) {
      if (drawing.crop.x > 0) seams.add(drawing.crop.x);
      if (drawing.crop.x + drawing.crop.width < 3200) seams.add(drawing.crop.x + drawing.crop.width);
    }
  }

  const shapes = parseSvgShapes(readSvgText(asset.url));
  const violations: { readonly seam: number; readonly minX: number; readonly maxX: number }[] = [];
  for (const shape of shapes) {
    if (shape.maxX - shape.minX >= MAX_LOCAL_FEATURE_WIDTH) continue;
    for (const seam of seams) {
      if (shape.minX < seam - SEAM_EPSILON && shape.maxX > seam + SEAM_EPSILON) {
        violations.push({ seam, minX: shape.minX, maxX: shape.maxX });
      }
    }
  }
  return violations;
}

beforeEach(() => {
  vi.useFakeTimers();
  stubEnglishStorage();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('TECH-161 city scenery geometry (AC4, AC5, AC7)', () => {
  it('AC4-happy keeps Varketili multi-storey housing and playground instead of right-side sheds', () => {
    const sightShapes = parseSvgShapes(readSvgText(SIGHTS.varketili.url));
    expect(
      sightShapes.some(({ filled, minY, maxY }) => filled && minY <= 150 && maxY - minY >= 180),
      'sight-varketili keeps tall multi-storey residential blocks',
    ).toBe(true);

    const frontage = metroPictures('varketiliSight', 'isani').find(({ part }) => part === 'frontage')?.asset;
    expect(frontage, 'varketiliSight selects a frontage').toBeDefined();
    const shapes = parseSvgShapes(readSvgText(frontage?.url ?? ''));
    const rightBuildings = shapes.filter(({ filled, minX, maxX }) => filled && minX >= 2100 && maxX <= 3145);
    expect(rightBuildings.length, 'Varketili has complete right-side buildings past x=2100').toBeGreaterThan(0);
    const highestTopY = Math.min(...rightBuildings.map(({ minY }) => minY));
    expect(highestTopY, 'Varketili right-side housing reaches substantial multi-storey height (not <=90px sheds)').toBeLessThanOrEqual(150);
    expect(seamViolations('varketili'), 'Varketili frontage has no shapes sliced across internal seams').toEqual([]);
  });

  it('AC5-happy keeps Isani shopping centre with complete adjacent urban buildings on both sides', () => {
    const game = new FakeRunGame({ room: 'isaniSight', from: 'isaniStreet', kimonoOn: true }, { player: { homeStop: 'varketili' } });
    const sights = game.pictures(SIGHTS.isani);
    expect(sights, 'isaniSight renders one complete shopping centre landmark').toHaveLength(1);
    expect({ width: sights[0]?.displayWidth, height: sights[0]?.displayHeight }).toEqual({ width: 800, height: 420 });

    const frontage = metroPictures('isaniSight', 'varketili').find(({ part }) => part === 'frontage')?.asset;
    expect(frontage, 'isaniSight selects a frontage').toBeDefined();
    const shapes = parseSvgShapes(readSvgText(frontage?.url ?? ''));
    const leftBuildings = shapes.filter(({ filled, minX, maxX, minY }) => filled && minX >= 55 && maxX <= 1300 && minY <= 150);
    const rightBuildings = shapes.filter(({ filled, minX, maxX, minY }) => filled && minX >= 2100 && maxX <= 3145 && minY <= 150);
    expect(leftBuildings.length, 'Isani has complete substantial building(s) left of the mall').toBeGreaterThan(0);
    expect(rightBuildings.length, 'Isani has complete substantial building(s) right of the mall').toBeGreaterThan(0);
    expect(seamViolations('isani'), 'Isani frontage has no shapes sliced across x=1300 or x=2100').toEqual([]);
  });

  it('AC7-happy prevents internal scenery seams from slicing neighboring buildings across every station while keeping scrolling natural', () => {
    const allViolations = CITY_STATIONS.flatMap((station) =>
      seamViolations(station).map((violation) => ({ station, ...violation })),
    );
    expect(allViolations, 'no station frontage shape may cross an internal crop/sight seam').toEqual([]);

    const scroll = new FakeRunGame({ room: 'isaniSight', from: 'isaniStreet', kimonoOn: true });
    const sight = scroll.pictures(SIGHTS.isani)[0];
    expect(sight).toBeDefined();
    const initialX = sight?.x ?? 0;
    scroll.keyDown('ArrowRight');
    scroll.run(8_000);
    scroll.keyUp('ArrowRight');
    expect(sight?.x ?? initialX, 'viewport scrolling moves naturally past the central setting').toBeLessThan(initialX - 400);
    expect(scroll.room).toBe('isaniSight');
  });
});
