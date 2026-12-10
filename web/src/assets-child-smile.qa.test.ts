import { describe, expect, it } from 'vitest';

import { AGE_SMILE } from './assets';

const MOUTH_LEFT = 180;
const MOUTH_RIGHT = 220;
const MOUTH_TOP = 105;
const MOUTH_BOTTOM = 127;
const MIDDLE_X = 200;
const STEP = 0.25;
const ROW_WIDTH_MIN = 28;
const ROW_HEIGHT_MIN = 4;
const CENTER_TOLERANCE = 1;
const WHITE = '#FFFFFF';
const PALE_CHANNEL_MIN = 0xc0;
const WHITE_SHARE_MIN = 0.8;
const CURVE_POINTS = 24;

// the closed mouths that boy.svg and girl.svg draw, with their stroke; a thin edge may stay free for the anti-aliasing
const CLOSED_MOUTHS = [
  ['boy', 'M184 108 Q200 120 216 108'],
  ['girl', 'M186 110 Q200 122 214 110'],
] as const;
const CLOSED_MOUTH_RADIUS = 1.75;

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('./assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('./assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

type Point = { readonly x: number; readonly y: number };
type Line = readonly Point[];
type Shape = { readonly lines: readonly Line[]; readonly fill: string; readonly stroke: string; readonly strokeWidth: number };
type Run = { readonly left: number; readonly right: number };

function smileSvg(): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === AGE_SMILE.url);
  return path === undefined ? '' : (IMAGE_SVG_TEXTS[path] ?? '');
}

function curve(points: readonly Point[]): Point[] {
  return Array.from({ length: CURVE_POINTS }, (_, i) => {
    let level = points;
    const t = (i + 1) / CURVE_POINTS;
    while (level.length > 1) {
      level = level.slice(1).map((end, j) => {
        const start = level[j] ?? end;
        return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t };
      });
    }
    return level[0] ?? { x: Number.NaN, y: Number.NaN };
  });
}

function pathLines(d: string): Line[] {
  const lines: Point[][] = [];
  let at: Point = { x: 0, y: 0 };
  for (const [, command = '', args = ''] of d.matchAll(/([a-z])([^a-z]*)/gi)) {
    const kind = command.toUpperCase();
    expect('MLHVQCZ', `the path command ${command} is one this test reads`).toContain(kind);
    const numbers = Array.from(args.matchAll(/-?(?:\d+\.?\d*|\.\d+)/g), ([n]) => Number(n));
    if (kind === 'Z') {
      const start = lines.at(-1)?.[0] ?? at;
      lines.at(-1)?.push(start);
      at = start;
      continue;
    }
    const size = { M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6 }[kind] ?? 2;
    for (let i = 0; i + size <= numbers.length; i += size) {
      const base = command === kind ? { x: 0, y: 0 } : at;
      const group = numbers.slice(i, i + size);
      const points: Point[] = [];
      if (kind === 'H') {
        points.push({ x: base.x + (group[0] ?? 0), y: at.y });
      } else if (kind === 'V') {
        points.push({ x: at.x, y: base.y + (group[0] ?? 0) });
      } else {
        for (let j = 0; j < size; j += 2) {
          points.push({ x: base.x + (group[j] ?? 0), y: base.y + (group[j + 1] ?? 0) });
        }
      }
      if (kind === 'M' && i === 0) {
        lines.push(points);
      } else {
        lines.at(-1)?.push(...(points.length > 1 ? curve([at, ...points]) : points));
      }
      at = points.at(-1) ?? at;
    }
  }
  return lines;
}

function shapes(svg: string): Shape[] {
  const body = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<\/?svg\b[^>]*>/gi, '');
  return Array.from(body.matchAll(/<([a-z]\w*)\b([^>]*)>/gi), ([, tag = '', attributes = '']) => {
    expect(['path', 'rect', 'ellipse', 'circle', 'line'], `<${tag}> is a plain shape`).toContain(tag);
    expect(attributes, `<${tag}> has no transform, clip, mask, style or opacity`).not.toMatch(/\b(?:transform|clip-path|mask|style|opacity|fill-opacity|stroke-opacity)\s*=/);
    const text = (name: string): string | undefined => new RegExp(`(?:^|\\s)${name}\\s*=\\s*"([^"]*)"`).exec(attributes)?.[1];
    const number = (name: string): number => Number(text(name) ?? 0);
    const paint = { fill: tag === 'line' ? 'none' : (text('fill') ?? '#000000'), stroke: text('stroke') ?? 'none', strokeWidth: Number(text('stroke-width') ?? 1) };
    for (const color of [paint.fill, paint.stroke]) {
      expect(color, `the color of <${tag}>`).toMatch(/^(none|#[0-9a-f]{6})$/i);
    }
    if (tag === 'path') {
      return { ...paint, lines: pathLines(text('d') ?? '') };
    }
    if (tag === 'line') {
      return { ...paint, lines: pathLines(`M${number('x1')} ${number('y1')} L${number('x2')} ${number('y2')}`) };
    }
    if (tag === 'rect') {
      const [x, y, width, height] = [number('x'), number('y'), number('width'), number('height')];
      return { ...paint, lines: pathLines(`M${x} ${y} H${x + width} V${y + height} H${x} Z`) };
    }
    const [rx, ry] = tag === 'circle' ? [number('r'), number('r')] : [number('rx'), number('ry')];
    const round = Array.from({ length: 4 * CURVE_POINTS + 1 }, (_, i) => {
      const angle = (i / (4 * CURVE_POINTS)) * 2 * Math.PI;
      return { x: number('cx') + rx * Math.cos(angle), y: number('cy') + ry * Math.sin(angle) };
    });
    return { ...paint, lines: [round] };
  });
}

function segments(line: Line): (readonly [Point, Point])[] {
  return line.slice(1).map((end, i) => [line[i] ?? end, end]);
}

function distance(point: Point, line: Line): number {
  return Math.min(
    ...segments(line).map(([a, b]) => {
      const length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / length));
      return Math.hypot(point.x - a.x - t * (b.x - a.x), point.y - a.y - t * (b.y - a.y));
    }),
  );
}

function isInside(point: Point, lines: readonly Line[]): boolean {
  const crossings = lines
    .flatMap((line) => segments([...line, line[0] ?? point]))
    .filter(([a, b]) => a.y > point.y !== b.y > point.y && point.x < a.x + ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y));
  return crossings.length % 2 === 1;
}

// the color of the top shape at the point, or undefined where the face stays visible
function colorAt(drawing: readonly Shape[], point: Point): string | undefined {
  for (const { lines, fill, stroke, strokeWidth } of [...drawing].reverse()) {
    if (stroke !== 'none' && lines.some((line) => distance(point, line) <= strokeWidth / 2)) {
      return stroke.toUpperCase();
    }
    if (fill !== 'none' && isInside(point, lines)) {
      return fill.toUpperCase();
    }
  }
  return undefined;
}

function isPale(color: string | undefined): boolean {
  return color !== undefined && [1, 3, 5].every((i) => Number.parseInt(color.slice(i, i + 2), 16) >= PALE_CHANNEL_MIN);
}

// the unbroken pale run through the middle of the face on the line y
function middleRun(drawing: readonly Shape[], y: number): Run {
  const edge = (step: number): number => {
    let x = MIDDLE_X;
    while (Math.abs(x - MIDDLE_X) < MIDDLE_X && isPale(colorAt(drawing, { x, y }))) {
      x += step;
    }
    return x;
  };
  return { left: edge(-STEP), right: edge(STEP) };
}

function mouthLines(): number[] {
  return Array.from({ length: (MOUTH_BOTTOM - MOUTH_TOP) / STEP + 1 }, (_, i) => MOUTH_TOP + i * STEP);
}

describe('the smile of a child', () => {
  it('shows one wide row of white teeth in the middle of the mouth, with no gap (AC1)', () => {
    const drawing = shapes(smileSvg());
    const rows = mouthLines()
      .map((y) => ({ y, ...middleRun(drawing, y) }))
      .filter(({ left, right }) => right - left >= ROW_WIDTH_MIN);

    expect(rows.length * STEP, `height of the teeth where they are at least ${ROW_WIDTH_MIN} wide`).toBeGreaterThanOrEqual(ROW_HEIGHT_MIN);
    for (const { y, left, right } of rows) {
      expect(left, `left end of the teeth at y ${y}, inside the mouth`).toBeGreaterThanOrEqual(MOUTH_LEFT);
      expect(right, `right end of the teeth at y ${y}, inside the mouth`).toBeLessThanOrEqual(MOUTH_RIGHT);
      expect(Math.abs(left + right - 2 * MIDDLE_X), `teeth at y ${y} from ${left} to ${right} in the middle of the face`).toBeLessThanOrEqual(2 * CENTER_TOLERANCE);
      const colors = Array.from({ length: (right - left) / STEP - 1 }, (_, i) => colorAt(drawing, { x: left + (i + 1) * STEP, y }));
      expect(colors.filter((color) => color === WHITE).length / colors.length, `white share of the teeth at y ${y}`).toBeGreaterThanOrEqual(WHITE_SHARE_MIN);
    }
  });

  it('covers the whole closed mouth of the girl and of the boy (AC1)', () => {
    const drawing = shapes(smileSvg());
    for (const [person, mouth] of CLOSED_MOUTHS) {
      const [line = []] = pathLines(mouth);
      const free: string[] = [];
      for (const y of mouthLines()) {
        for (let x = MOUTH_LEFT; x <= MOUTH_RIGHT; x += STEP) {
          if (distance({ x, y }, line) <= CLOSED_MOUTH_RADIUS && colorAt(drawing, { x, y }) === undefined) {
            free.push(`${x},${y}`);
          }
        }
      }

      expect(free, `points of the closed mouth of the ${person} that the smile leaves visible`).toEqual([]);
    }
  });
});
