import { deflateSync } from 'node:zlib';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it, vi } from 'vitest';

import { contactSheetArguments, writeContactSheets } from './contact-sheet.mjs';
import { closeInspection, inspectionArguments, runInspection, until } from './headless.mjs';
import { cafeGeometryProblems, completeCafeFood } from './cafe-inspection.mjs';
import { reachStreetSchool, streetSchoolSnapshot } from './street-school-inspection.mjs';

const roots = [];
const SIZES = [[320, 568], [568, 320], [390, 844], [844, 390], [768, 1024], [1024, 768], [1440, 900]];

async function temporaryDirectory() {
  const scratch = fileURLToPath(new URL('../../../../.scratch/', import.meta.url));
  await mkdir(scratch, { recursive: true });
  const root = await mkdtemp(path.join(scratch, 'qa4-helpers-'));
  roots.push(root);
  return root;
}

function pngPixel(value) {
  const chunk = (name, data) => {
    const content = Buffer.concat([Buffer.from(name), data]);
    let crc = 0xffffffff;
    for (const byte of content) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    const size = Buffer.alloc(4), checksum = Buffer.alloc(4);
    size.writeUInt32BE(data.length); checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([size, content, checksum]);
  };
  const header = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from([0, value, 255 - value, 37, 255]))), chunk('IEND', Buffer.alloc(0))]);
}

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

it('builds seven ordered contact sheets from the exact original capture bytes and waits for image decode', async () => {
  const root = await temporaryDirectory(), directory = path.join(root, 'sheets');
  const sources = [path.join(root, 'source-a'), path.join(root, 'source-b')];
  for (const source of sources) await mkdir(source);
  const originals = new Map();
  for (const [width, height] of SIZES) {
    for (const phase of ['hall', 'question', 'wrong', 'correct', 'drill']) {
      for (const language of ['ka', 'ru', 'uk', 'en']) {
        const name = `${language}-${width}x${height}-${phase}.png`, bytes = pngPixel(originals.size);
        await writeFile(path.join(sources[originals.size % 2], name), bytes);
        originals.set(name, bytes);
      }
    }
  }
  let content, images;
  const captured = [], browser = { newPage: vi.fn(), close: vi.fn().mockResolvedValue(undefined) };
  const page = {
    setViewportSize: vi.fn().mockResolvedValue(undefined),
    setContent: vi.fn(async html => {
      content = [...html.matchAll(/<img alt="([^"]+)" src="([^"]+)">/g)].map(match => ({ name: match[1], uri: match[2] }));
      images = content.map(() => ({ decoded: false, async decode() { await Promise.resolve(); this.decoded = true; } }));
      vi.stubGlobal('document', { images });
    }),
    evaluate: vi.fn(async callback => callback()),
    screenshot: vi.fn(async options => { captured.push({ options, content, decoded: images.filter(image => image.decoded).length }); }),
  };
  browser.newPage.mockResolvedValue(page);
  const log = vi.fn();
  await writeContactSheets({ directory, sources, browser, log });
  expect(browser.newPage).toHaveBeenCalledOnce();
  expect(browser.close).toHaveBeenCalledOnce();
  expect(log).toHaveBeenCalledTimes(7);
  expect(captured).toHaveLength(7);
  for (const [index, [width, height]] of SIZES.entries()) {
    expect(page.setViewportSize.mock.calls[index]).toEqual([{ width: width * 4, height: height * 5 }]);
    const names = ['hall', 'question', 'wrong', 'correct', 'drill'].flatMap(phase => ['ka', 'ru', 'uk', 'en'].map(language => `${language}-${width}x${height}-${phase}.png`));
    expect(captured[index].content).toEqual(names.map(name => ({ name, uri: `data:image/png;base64,${originals.get(name).toString('base64')}` })));
    expect(captured[index].decoded).toBe(20);
    expect(captured[index].options).toEqual({ path: path.join(directory, `contact-${width}x${height}.png`), fullPage: true });
  }
});

it('refuses an incomplete contact sheet without capturing it and closes its owned browser', async () => {
  const root = await temporaryDirectory();
  const page = { screenshot: vi.fn(), setContent: vi.fn() };
  const browser = { newPage: vi.fn().mockResolvedValue(page), close: vi.fn().mockResolvedValue(undefined) };
  await expect(writeContactSheets({ directory: path.join(root, 'missing'), browser })).rejects.toMatchObject({ code: 'ERR_ASSERTION', message: expect.stringContaining('ka-320x568-hall.png') });
  expect(page.setContent).not.toHaveBeenCalled();
  expect(page.screenshot).not.toHaveBeenCalled();
  expect(browser.close).toHaveBeenCalledOnce();
});

it('resolves contact-sheet output and source arguments and refuses a missing output', () => {
  expect(contactSheetArguments(['out'])).toEqual({ directory: path.resolve('out'), sources: [path.resolve('out')] });
  expect(contactSheetArguments(['out', 'ka', 'ru'])).toEqual({ directory: path.resolve('out'), sources: [path.resolve('ka'), path.resolve('ru')] });
  expect(() => contactSheetArguments([])).toThrow(expect.objectContaining({ code: 'ERR_ASSERTION', message: expect.stringContaining('output directory') }));
});

it('keeps the native inspection defaults and accepts the actual bounded language/viewport invocation', () => {
  const defaults = inspectionArguments([], '/run');
  expect(defaults).toEqual({ mode: 'journey', renderer: 'webgl', url: 'http://127.0.0.1:8162',
    artifacts: '/run/.scratch/school-loop/qa-3/journey', languages: ['ka', 'ru', 'uk', 'en'], sizes: SIZES });
  expect(inspectionArguments(['--mode', 'matrix', '--renderer', 'canvas', '--base-url', 'http://localhost:8167',
    '--artifacts', 'school captures', '--language', 'uk', '--sizes', '320x568,768x1024'], '/run')).toEqual({
    mode: 'matrix', renderer: 'canvas', url: 'http://localhost:8167', artifacts: path.resolve('school captures'),
    languages: ['uk'], sizes: [[320, 568], [768, 1024]],
  });
});

it('refuses malformed or nonlocal native inputs before any runner side effects', async () => {
  for (const [args, reason] of [
    [['--unknown', 'x'], 'unknown inspection option'], [['--mode'], 'requires a value'],
    [['--mode', '--renderer', 'webgl'], 'requires a value'], [['--mode', 'drill', '--mode', 'shared'], 'duplicate'],
    [['--mode', 'not-a-mode'], 'unknown inspection mode'], [['--renderer', 'gpu'], 'unknown inspection renderer'],
    [['--language', 'xx'], 'unknown inspection language'], [['--sizes', '0x568'], 'invalid inspection viewport'],
    [['--sizes', '320'], 'invalid inspection viewport'], [['--sizes', '320x568,'], 'invalid inspection viewport'],
    [['--base-url', 'not a URL'], 'invalid inspection URL'], [['--base-url', 'http://example.invalid:8162'], 'loopback'],
    [['--base-url', 'https://localhost:8162'], 'loopback'], [['--base-url', 'http://localhost:8162/path'], 'loopback'],
  ]) {
    expect(() => inspectionArguments(args, '/run')).toThrow(expect.objectContaining({ code: 'ERR_ASSERTION', message: expect.stringContaining(reason) }));
  }
  await expect(runInspection(['--mode', 'not-a-mode'])).rejects.toMatchObject({ code: 'ERR_ASSERTION', message: 'unknown inspection mode' });
});

it('polls for complete inspection evidence and gives a specific bounded timeout', async () => {
  const evidence = { credited: true, captured: true };
  const check = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(null).mockResolvedValue(evidence);
  await expect(until(check)).resolves.toBe(evidence);
  expect(check).toHaveBeenCalledTimes(3);
  await expect(until(() => false, 0)).rejects.toMatchObject({ code: 'ERR_ASSERTION', message: expect.stringContaining('complete requested native state') });
});

it('closes the owned browser, terminates its live server and preserves the evidence file', async () => {
  const root = await temporaryDirectory(), order = [];
  const browser = { close: vi.fn(async () => { order.push('browser'); }) };
  const server = { exitCode: null, signalCode: null, kill: vi.fn(signal => { order.push(signal); server.signalCode = signal; }) };
  const evidence = [{ event: 'inspection-complete', mode: 'fixture' }], errors = [];
  await closeInspection({ browser, server, artifacts: root, evidence, errors });
  expect(order).toEqual(['browser', 'SIGTERM']);
  expect(server.kill).toHaveBeenCalledExactlyOnceWith('SIGTERM');
  expect(JSON.parse(await readFile(path.join(root, 'events.json'), 'utf8'))).toEqual({ evidence, errors });
});

it('still terminates its server and saves evidence when browser cleanup fails', async () => {
  const root = await temporaryDirectory(), failure = new Error('fixture browser close failed');
  const browser = { close: vi.fn().mockRejectedValue(failure) };
  const server = { exitCode: null, signalCode: null, kill: vi.fn(() => { server.exitCode = 0; }) };
  const evidence = [{ event: 'failure', message: 'fixture failure' }], errors = [{ type: 'page', text: 'fixture error' }];
  await expect(closeInspection({ browser, server, artifacts: root, evidence, errors })).rejects.toBe(failure);
  expect(server.kill).toHaveBeenCalledExactlyOnceWith('SIGTERM');
  expect(JSON.parse(await readFile(path.join(root, 'events.json'), 'utf8'))).toEqual({ evidence, errors });
});

it('does not signal an already exited server or require a browser after an early failure', async () => {
  const root = await temporaryDirectory(), server = { exitCode: 0, signalCode: null, kill: vi.fn() };
  await closeInspection({ server, artifacts: root, evidence: [], errors: [] });
  expect(server.kill).not.toHaveBeenCalled();
  expect(JSON.parse(await readFile(path.join(root, 'events.json'), 'utf8'))).toEqual({ evidence: [], errors: [] });
});

it('accepts minimum-size cafe targets with eight-pixel competing gaps and a matching drawn hand', () => {
  const seat = { x: 100, y: 100, width: 44, height: 44 }, sink = { ...seat, x: 152 };
  expect(cafeGeometryProblems({ width: 320, height: 568, reserved: [{ x: 0, y: 0, width: 320, height: 44 }],
    commands: [{ id: 'seat', label: seat, hit: seat, font: 14 }, { id: 'sink', label: sink, hit: sink, font: 14 }],
    hands: [{ id: 'seat', x: 122, y: 122, radius: 15, hit: seat }] })).toEqual([]);
});

it('refuses native cafe evidence with clipped text, undersized or overlapping targets, dead hands and reserved-control collisions', () => {
  const seat = { x: 100, y: 100, width: 44, height: 44 };
  expect(cafeGeometryProblems({ width: 320, height: 568, reserved: [seat],
    commands: [{ id: 'seat', label: { ...seat, width: 60 }, hit: seat, font: 13 },
      { id: 'sink', label: seat, hit: { ...seat, x: 130, width: 40 }, font: 14 }],
    hands: [{ id: 'seat', x: 122, y: 80, radius: 15 }] })).toEqual(expect.arrayContaining([
    'label/target mismatch: seat', 'drawn hand/target mismatch: seat', 'touch size/viewport: sink',
    'touch size/viewport: seat', 'competing targets: seat/sink', 'inventory/HUD/settings/control overlap: seat',
  ]));
});

it('finishes a positively observed circle-started apple without pressing the now absent Eat control again', async () => {
  const texts = { inventory: { eat: 'Eat', title: 'Inventory', empty: 'Empty' } };
  const empty = { words: ['Inventory · Empty'], inventory: { selected: 0 } };
  const press = vi.fn(() => { throw new Error('Eat must not be requested twice'); });
  const wait = vi.fn(async predicate => {
    expect(predicate({ words: ['Inventory · Empty'], inventory: { slots: [{ item: 'apple' }] } })).toBe(false);
    expect(predicate({ ...empty, inventory: { using: { slot: 0 } } })).toBe(false);
    expect(predicate({ ...empty, words: ['Inventory · Apple'] })).toBe(false);
    expect(predicate(empty)).toBe(true); return empty;
  });
  await expect(completeCafeFood({ started: true, press, wait, texts })).resolves.toBe(empty);
  expect(press).not.toHaveBeenCalled(); expect(wait).toHaveBeenCalledOnce();
});

it('starts the ordinary Eat path once and observes positive active use before the complete Empty state', async () => {
  const texts = { inventory: { eat: 'Eat', title: 'Inventory', empty: 'Empty' } }, order = [];
  const using = { words: ['Inventory · Apple'], inventory: { slots: [{ item: 'apple' }], using: { slot: 0 } } };
  const empty = { words: ['Inventory · Empty'], inventory: {} };
  const press = vi.fn(async words => { expect(words).toBe('Eat'); order.push('press'); });
  const wait = vi.fn().mockImplementationOnce(async predicate => {
    order.push('using'); expect(predicate(empty)).toBe(false); expect(predicate(using)).toBe(true); return using;
  }).mockImplementationOnce(async predicate => {
    order.push('empty'); expect(predicate(using)).toBe(false); expect(predicate(empty)).toBe(true); return empty;
  });
  await expect(completeCafeFood({ started: false, press, wait, texts })).resolves.toBe(empty);
  expect(press).toHaveBeenCalledOnce(); expect(order).toEqual(['press', 'using', 'empty']);
});

it('re-reads the moving street portal instead of clamping an old viewport target and releases keys at the real hand', async () => {
  const hand = { x: 271, y: 220 };
  const read = vi.fn().mockResolvedValueOnce({ portal: { x: 2800 }, personX: 400 })
    .mockResolvedValueOnce({ portal: { x: 250 }, personX: 300 }).mockResolvedValue({ portal: hand, personX: 300, hand });
  const move = vi.fn(), stop = vi.fn();
  await expect(reachStreetSchool({ read, move, stop, poll: until })).resolves.toBe(hand);
  expect(move.mock.calls).toEqual([['ArrowRight'], ['ArrowLeft']]); expect(stop).toHaveBeenCalledOnce();
});

it('releases the owned street movement keys when the actual portal observer fails', async () => {
  const failure = new Error('fixture street observer unavailable'), stop = vi.fn();
  await expect(reachStreetSchool({ read: vi.fn().mockRejectedValue(failure), move: vi.fn(), stop, poll: until })).rejects.toBe(failure);
  expect(stop).toHaveBeenCalledOnce();
});

it('observes the source-drawn school aperture and independent world anchor even when image input covers the whole facade', () => {
  const school = { visible: true, type: 'Image', texture: { key: 'school98' }, width: 800, height: 560,
    input: { enabled: true, hitArea: { x: 0, y: 0, width: 800, height: 560 } },
    getBounds: () => ({ x: 100, y: 140, width: 400, height: 280 }) };
  const frontage = { visible: true, type: 'Image', texture: { key: 'tbilisi-frontage-avlabari' }, getBounds: () => ({ x: -1900, width: 3200 }) };
  const person = { visible: true, texture: { key: 'room-girl' }, x: 280, originX: 0.5, displayWidth: 200 };
  const hand = { visible: true, type: 'Arc', input: { enabled: true }, x: 300, y: 364 };
  vi.stubGlobal('window', { qaGame: { scene: { getScene: () => ({ children: { list: [school, frontage, person, hand] } }) } } });
  expect(streetSchoolSnapshot()).toMatchObject({ portal: { x: 300, y: 364 }, hand: { x: 300, y: 364 }, schoolWorldX: 2200, frontageWidth: 3200 });
});
