import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile, open } from 'node:fs/promises';
import { createRequire, registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { inspectCafeMatrix } from './cafe-inspection.mjs';
import { inspectMergedSchool, reachStreetSchool, streetSchoolSnapshot } from './street-school-inspection.mjs';

export function inspectionArguments(args, base) {
  const flags = new Set(['--mode', '--renderer', '--base-url', '--artifacts', '--language', '--sizes']);
  const values = new Map();
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index], value = args[index + 1];
    assert(flags.has(flag), 'unknown inspection option');
    assert(!values.has(flag), 'duplicate inspection option');
    assert(value && !value.startsWith('--'), 'inspection option requires a value');
    values.set(flag, value);
  }
  const mode = values.get('--mode') ?? 'journey';
  const renderer = values.get('--renderer') ?? 'webgl';
  const url = values.get('--base-url') ?? 'http://127.0.0.1:8162';
  assert(['journey', 'setup', 'matrix', 'drill', 'edges', 'shared', 'review-inputs', 'review-rotation', 'cafe-matrix', 'cafe-seated-food', 'merge-school'].includes(mode), 'unknown inspection mode');
  assert(['canvas', 'webgl'].includes(renderer), 'unknown inspection renderer');
  assert(URL.canParse(url), 'invalid inspection URL');
  const target = new URL(url);
  assert(target.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(target.hostname)
    && !target.username && !target.password && target.pathname === '/' && !target.search && !target.hash, 'inspection requires an HTTP loopback origin');
  const languages = values.has('--language') ? [values.get('--language')] : ['ka', 'ru', 'uk', 'en'];
  assert(languages.every(language => ['ka', 'ru', 'uk', 'en'].includes(language)), 'unknown inspection language');
  const sizes = (values.get('--sizes') ?? '320x568,568x320,390x844,844x390,768x1024,1024x768,1440x900').split(',').map(size => {
    assert(/^\d+x\d+$/.test(size), 'invalid inspection viewport');
    const dimensions = size.split('x').map(Number);
    assert(dimensions.every(dimension => Number.isSafeInteger(dimension) && dimension > 0), 'invalid inspection viewport');
    return dimensions;
  });
  const artifacts = path.resolve(values.get('--artifacts') ?? path.join(base, '.scratch/school-loop/qa-3', mode));
  return { mode, renderer, url, artifacts, languages, sizes };
}

export async function until(check, limit = 20_000) {
  const deadline = Date.now() + limit;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await delay(60);
  }
  assert.fail('the complete requested native state did not arrive before its deadline');
}

export async function closeInspection({ browser, server, artifacts, evidence, errors }) {
  try {
    if (browser) await browser.close();
  } finally {
    try {
      if (server) {
        if (server.exitCode == null && server.signalCode == null) server.kill('SIGTERM');
        await until(() => server.exitCode != null || server.signalCode != null, 10_000);
      }
    } finally {
      await writeFile(path.join(artifacts, 'events.json'), JSON.stringify({ evidence, errors }, null, 2));
    }
  }
}

export async function runInspection(args = process.argv.slice(2)) {
const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const base = path.dirname(repo);
const { mode, renderer, url, artifacts, languages, sizes } = inspectionArguments(args, base);
const require = createRequire(import.meta.url);
const { chromium } = require('/home/agent/.npm/_npx/9833c18b2d85bc59/node_modules/playwright');
const executable = '/home/agent/.cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux-arm64/chrome-headless-shell';
registerHooks({ resolve(specifier, context, next) {
  try { return next(specifier, context); }
  catch (error) {
    if (!specifier.startsWith('.') || error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    return next(`${specifier}.ts`, context);
  }
} });
const { TEXTS } = await import('../../texts.ts');
const evidence = [], frames = [], errors = [];
const record = (event, values = {}) => { evidence.push({ event, wall: Date.now(), ...values }); console.log(event, JSON.stringify(values)); };
let browser, server, current;
await mkdir(artifacts, { recursive: true });

async function state(page) {
  return page.evaluate(() => {
    const g = window.qaGame, s = g.scene.getScene('training');
    return { room: s.sys.settings.data, time: g.registry.get('game-clock').worldTime(), day: g.registry.get('school-day') ?? null,
      words: g.scene.scenes.filter(s => s.sys.isActive() && s.sys.isVisible()).flatMap(s => s.children.list).filter(n => n.visible && n.type === 'Text').map(n => n.text),
      inventory: JSON.parse(localStorage.getItem('gladius.inventory') ?? 'null') };
  });
}
async function capture(page, name) {
  await page.screenshot({ path: path.join(artifacts, `${name}.png`), timeout: 30_000 });
  record('capture', { name, ...(await state(page)) });
}
async function press(page, words) {
  current = page;
  await page.bringToFront();
  const point = await until(() => page.evaluate(words => {
    const flatten = nodes => nodes.flatMap(n => n.visible ? [n, ...(n.list ? flatten(n.list) : [])] : []);
    const nodes = window.qaGame.scene.scenes.filter(s => s.sys.isActive() && s.sys.isVisible()).flatMap(s => flatten(s.children.list));
    const label = nodes.filter(n => n.visible && n.type === 'Text' && n.text === words).sort((a, b) => b.depth - a.depth)[0];
    if (!label) return null;
    const b = label.getBounds();
    return nodes.some(n => n.visible && n.input?.enabled && n.getBounds().contains(b.centerX, b.centerY)) ? { x: b.centerX, y: b.centerY } : null;
  }, words));
  if (page.touchMode) await page.touchscreen.tap(point.x, point.y); else await page.mouse.click(point.x, point.y);
  record('pointer', { words, ...point });
}
async function walk(page, target, precision) {
  current = page;
  await page.bringToFront();
  await page.locator('canvas').evaluate(canvas => { canvas.tabIndex = -1; canvas.focus(); });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const actor = () => page.evaluate(() => {
    const n = window.qaGame.scene.getScene('training').children.list.find(n => n.visible && /^room-(girl|boy)(-moving-(front|side))?$/.test(n.texture?.key));
    return n && { x: n.x + (0.5 - n.originX) * n.displayWidth, min: n.displayWidth * 0.3, max: innerWidth - n.displayWidth * 0.3 };
  });
  const start = await actor(); assert(start, 'the real player is visible');
  target = Math.max(start.min, Math.min(start.max, target));
  const tolerance = precision ?? (target === start.min || target === start.max ? 3
    : await page.evaluate(() => Math.max(8, 35 * Math.min(innerWidth / 800, innerHeight / 600))));
  record('movement-target', { target, start });
  for (let correction = 0; correction < (precision === undefined ? 12 : 48); correction += 1) {
    const before = await actor();
    if (Math.abs(before.x - target) < tolerance) {
      record('movement-reached', { target, actual: before.x, tolerance });
      return;
    }
    const direction = before.x < target ? 'ArrowRight' : 'ArrowLeft';
    if (correction > 0 && Math.abs(before.x - target) < 160) {
      if (precision === undefined) await page.keyboard.press(direction, { delay: 16 });
      else {
        await page.keyboard.down(direction);
        try { await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve))); }
        finally { await page.keyboard.up(direction); }
      }
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      continue;
    }
    await page.keyboard.down(direction);
    try {
      await until(async () => { const n = await actor(); return Math.abs(n.x - target) < tolerance || (before.x < target ? n.x >= target : n.x <= target); });
    } catch (error) {
      record('movement-stall', { target, start, last: await actor(), fps: await page.evaluate(() => window.qaGame.loop.actualFps) });
      throw error;
    } finally { await page.keyboard.up(direction); }
  }
  assert.fail('real movement must settle near its target');
}
async function approach(page, words) {
  const target = await until(() => page.evaluate(words => {
    const n = window.qaGame.scene.getScene('training').children.list.find(n => n.visible && n.type === 'Text' && n.text === words);
    return n && { x: n.x };
  }, words));
  const x = target.x;
  await walk(page, x);
}
async function use(page, words, area) {
  await approach(page, words); await press(page, words);
  if (area) await until(async () => (await state(page)).room.schoolArea === area);
}
async function door(page, side, destination) {
  const point = await page.evaluate(side => {
    const nodes = window.qaGame.scene.getScene('training').children.list.filter(n => n.visible && n.texture && n.input?.enabled).sort((a, b) => a.x - b.x);
    const n = side === 'left' ? nodes[0] : nodes.at(-1), b = n?.getBounds();
    return b && { x: b.centerX, y: b.centerY };
  }, side);
  assert(point); await walk(page, point.x); await page.mouse.click(point.x, point.y);
  await until(async () => (await state(page)).room.room === destination);
}
async function itemHand(page, key) {
  const point = await until(() => page.evaluate(key => {
    const nodes = window.qaGame.scene.getScene('training').children.list;
    const n = nodes.find(n => n.visible && n.texture?.key === key), b = n?.getBounds();
    if (!b) return null;
    const cabinet = nodes.find(n => n.visible && n.texture?.key === 'wardrobe')?.getBounds();
    return cabinet && (key === 'wardrobe' || key === 'room-kimono')
      ? { x: cabinet.x + cabinet.width * 0.15, y: cabinet.y + cabinet.height * (key === 'wardrobe' ? 0.63 : 0.33) }
      : { x: b.centerX, y: b.centerY };
  }, key));
  assert(point, `the real ${key} image exists`); await walk(page, point.x);
  const hand = await until(() => page.evaluate(point => window.qaGame.scene.getScene('training').children.list
    .filter(n => n.visible && n.type === 'Arc' && n.input?.enabled && n.displayWidth < 90)
    .sort((a, b) => Math.hypot(a.x - point.x, a.y - point.y) - Math.hypot(b.x - point.x, b.y - point.y))
    .map(n => ({ x: n.x, y: n.y }))[0], point));
  await page.mouse.click(hand.x, hand.y);
  record('household-hand', { key, target: point, hand });
}
async function settings(page, left, back) {
  const point = await page.evaluate(left => {
    const n = window.qaGame.scene.getScene('training').children.list.find(n => n.visible && n.input?.enabled && n.type === 'Arc' && n.y < innerHeight / 4 && (left ? n.x < innerWidth / 4 : n.x > innerWidth * 3 / 4));
    return n && { x: n.x, y: n.y };
  }, left);
  assert(point); await page.mouse.click(point.x, point.y); await press(page, back);
  await page.waitForFunction(() => window.qaGame.scene.isActive('training'));
}
async function boot(language = 'en', viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport, hasTouch: true });
  const page = await context.newPage(); current = page;
  page.on('pageerror', error => { errors.push({ type: 'page', text: error.message }); record('page-error', { text: error.message }); });
  page.on('requestfailed', request => errors.push({ type: 'request', path: new URL(request.url()).pathname, text: request.failure()?.errorText }));
  page.on('console', message => { if (['error', 'warning'].includes(message.type())) record('console', { type: message.type(), text: message.text() }); });
  page.on('websocket', socket => socket.on('framesent', event => frames.push(Buffer.isBuffer(event.payload) ? event.payload : Buffer.from(event.payload))));
  await page.addInitScript(language => {
    localStorage.setItem('gladius.language', language);
    localStorage.setItem('gladius.character', JSON.stringify({ gender: 'girl', name: 'QA pupil', age: 30, belt: 'white', floor: 1, homeStop: 'avlabari', pet: 'none', kimono: 'black' }));
    localStorage.setItem('gladius.inventory', JSON.stringify({ slots: [{ item: 'plate', sourceId: 'kitchen.wallCabinet.plate' }, null, null, null], selected: 0 }));
  }, language);
  await page.route('**/assets/*.js', async route => {
    const response = await route.fetch(), original = await response.text();
    const pattern = /new [\w$]+\(\{type:[\w$]+,parent:`game`/g;
    assert.equal(original.match(pattern)?.length, 1, 'instrument exactly the existing game construction');
    await route.fulfill({ response, body: original.replace(pattern, expression => `window.qaGame=${expression}`) });
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.qaGame?.scene.isActive('title'));
  const fighter = await page.evaluate(() => {
    const n = window.qaGame.scene.getScene('title').children.list.find(n => n.visible && n.input?.enabled && n.texture?.key === 'bjj-fighter');
    return n && { x: n.x, y: n.y };
  });
  assert(fighter); await page.mouse.click(fighter.x, fighter.y);
  await page.waitForFunction(() => window.qaGame.scene.isActive('character-setup'));
  await press(page, TEXTS[language].ready);
  await page.waitForFunction(() => window.qaGame.scene.isActive('training'));
  await page.evaluate(() => document.fonts.ready);
  return page;
}
async function fixture(page, area = 'hall', total = 860_000, extra = {}, language = 'en') {
  await page.evaluate(({ area, total, extra }) => {
    const g = window.qaGame, c = g.registry.get('game-clock');
    c.run(Math.max(0, total - c.totalMs()) * 3);
    if (extra.inventory) extra.inventory = { ...extra.inventory, slots: extra.inventory.slots.map(entry => entry ?? undefined) };
    g.scene.getScene('training').scene.restart({ room: 'school98', from: 'avlabariStreet', schoolArea: area, kimonoOn: true, ...extra });
  }, { area, total, extra });
  await until(async () => { const s = await state(page); return s.room.room === 'school98' && s.room.schoolArea === area; });
  await until(() => page.evaluate(({ area, texts }) => window.qaGame.scene.getScene('training').children.list.some(n => n.visible && n.type === 'Text'
    && (area === 'hall' ? /14:20/.test(n.text) : n.text === (area === 'cafe' ? texts.takeSnack : texts.teacher))), { area, texts: TEXTS[language].school }));
  record('explicit-fixture', { area, total });
}
async function lesson(page, index, language = 'en') {
  const t = TEXTS[language], right = ['frame', 'hip-escape', 'bridge', 'hip-switch', 'technical-stand-up'][index];
  await use(page, t.school.teacher);
  await until(async () => (await state(page)).words.some(words => words.includes(t.school.activities[index].question)));
  await capture(page, `${language}-question-${index}`);
  if (index === 0) {
    await press(page, t.bjj.moves.bridge); await capture(page, `${language}-wrong`);
    await press(page, t.school.tryAgain);
  }
  await press(page, t.bjj.moves[right]); await capture(page, `${language}-correct-${index}`);
  await press(page, t.school.continue); await capture(page, `${language}-demonstration-${index}`);
  const sequences = [['frame', 'hip-escape', 'technical-stand-up'], ['bridge', 'hip-escape', 'technical-stand-up'], ['frame', 'bridge', 'hip-switch'], ['hip-switch', 'frame', 'hip-escape'], ['bridge', 'hip-switch', 'technical-stand-up']];
  for (const [step, move] of sequences[index].entries()) {
    await press(page, t.bjj.moves[move]);
    await until(async () => {
      const s = await state(page);
      return step === 2 ? s.day.completed === index + 1 && s.words.some(words => words.includes(t.school.nextAt) || words.includes(t.school.complete))
        : s.words.some(words => words.includes(`${step + 1} / 3`)) && await page.evaluate(words => {
          const nodes = window.qaGame.scene.getScene('training').children.list;
          const label = nodes.find(n => n.visible && n.type === 'Text' && n.text === words);
          return label && nodes.some(n => n.visible && n.type === 'Rectangle' && n.input?.enabled && n.getBounds().contains(label.x, label.y));
        }, t.bjj.moves[move]);
    }, 45_000);
  }
  record('earned', { index, ...(await state(page)) });
}

try {
  let occupied = false;
  try { occupied = (await fetch(`${url}/healthz`)).ok; } catch {}
  assert(!occupied, 'use a fresh QA-owned local server, never an existing service');
  const serverLog = await open(path.join(artifacts, 'server.log'), 'a');
  server = spawn(path.join(repo, 'bin/game_gladius'), ['serve'], { env: { ...process.env, GLADIUS_HTTP_ADDR: new URL(url).host }, stdio: ['ignore', serverLog.fd, serverLog.fd] });
  await until(async () => { assert.equal(server.exitCode, null); try { return (await fetch(`${url}/healthz`)).ok; } catch { return false; } });
  browser = await chromium.launch({ headless: true, executablePath: executable, timeout: 30_000,
    args: ['--no-sandbox', '--disable-dev-shm-usage', ...(renderer === 'canvas' ? ['--disable-webgl'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])],
    env: { ...process.env, LD_LIBRARY_PATH: path.join(base, '.scratch/school-loop/sysroot/usr/lib/aarch64-linux-gnu'), FONTCONFIG_FILE: path.join(base, '.scratch/school-loop/fonts.conf') } });
  record('browser', { version: browser.version(), executable, mode });
  const page = ['matrix', 'cafe-matrix', 'cafe-seated-food', 'merge-school'].includes(mode) ? undefined : await boot();
  if (page) record('renderer', { type: await page.evaluate(() => window.qaGame.renderer.type) });
  if (mode === 'merge-school') {
    await inspectMergedSchool({ boot, press, use, door, lesson, state, capture, until, record, texts: TEXTS.en });
  } else if (mode === 'cafe-matrix' || mode === 'cafe-seated-food') {
    await inspectCafeMatrix({ languages, sizes, texts: TEXTS, boot, fixture, approach, press, capture, until, record, seatedFood: mode === 'cafe-seated-food' });
  } else if (mode === 'journey' || mode === 'setup') {
    const toilet = await page.evaluate(() => { const n = window.qaGame.scene.getScene('training').children.list.find(n => n.texture?.key === 'toilet-door'); const b = n.getBounds(); return { x: b.centerX, y: b.centerY }; });
    await walk(page, toilet.x); await page.mouse.click(toilet.x, toilet.y);
    await until(async () => (await state(page)).room.room === 'toilet');
    await itemHand(page, 'wardrobe'); await itemHand(page, 'room-kimono');
    await page.waitForFunction(() => window.qaGame.scene.getScene('training').children.list.some(n => n.visible && n.texture?.key.startsWith('room-girl-gi')));
    await door(page, 'left', 'bedroom'); await door(page, 'right', 'hall'); await door(page, 'right', 'kitchen');
    await door(page, 'right', 'corridor'); await door(page, 'right', 'lift');
    await until(async () => (await state(page)).room.room === 'ground'); await door(page, 'left', 'street');
    const school = await reachStreetSchool({ read: () => page.evaluate(streetSchoolSnapshot), move: async key => {
      await page.locator('canvas').evaluate(n => { n.tabIndex = -1; n.focus(); });
      await page.keyboard.up(key === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight'); await page.keyboard.down(key);
    }, stop: async () => { await page.keyboard.up('ArrowLeft'); await page.keyboard.up('ArrowRight'); }, poll: until });
    await page.mouse.click(school.x, school.y);
    await until(async () => (await state(page)).room.room === 'school98');
    assert.equal((await state(page)).day.arrival, 'onTime'); await capture(page, 'ordinary-school-arrival');
    if (mode === 'journey') {
    await page.evaluate(() => { const c = window.qaGame.registry.get('game-clock'); c.run((859_000 - c.totalMs()) * 3); });
    const initial = await state(page), wall = Date.now();
    await until(async () => (await state(page)).time.totalMs - initial.time.totalMs >= 1000, 15_000);
    const minute = await state(page); record('normal-minute', { realMs: Date.now() - wall, gameUnits: minute.time.totalMs - initial.time.totalMs });
    assert(Date.now() - wall >= 2800 && Date.now() - wall < 6000);
    for (let index = 0; index < 5; index += 1) {
      await use(page, TEXTS.en.school.areas[index % 2 ? 'classroomB' : 'classroomA'], index % 2 ? 'classroomB' : 'classroomA');
      await until(async () => (await state(page)).time.totalMs >= 860_000 + index * 50_000, 180_000);
      record('normal-release', { index, realFromFixture: Date.now() - wall, calendar: (await state(page)).time.totalMs });
      await lesson(page, index);
      await use(page, 'Hall', 'hall');
      if (index === 0) {
        await use(page, 'Kitchen / café', 'cafe'); await use(page, 'Take a snack'); await press(page, 'Apple');
        await use(page, 'Sit'); await capture(page, 'cafe-seated-food'); await press(page, 'Eat');
        await until(async () => (await state(page)).inventory.slots.filter(Boolean).length === 1);
        await press(page, 'Get up'); await use(page, 'Wash hands'); await capture(page, 'cafe-washing');
        await settings(page, false, 'Back'); await settings(page, true, 'Done');
        await use(page, 'Hall', 'hall');
      }
    }
    const completed = await state(page); assert.equal(completed.day.completed, 5); assert.equal(completed.day.arrival, 'onTime');
    await capture(page, 'five-complete'); await door(page, 'left', 'street');
    assert.equal((await state(page)).room.kimonoOn, true); await capture(page, 'original-home-street');
    }
  } else if (mode === 'matrix') {
    if (page) await page.context().close();
    for (const language of languages) {
      const p = await boot(language), t = TEXTS[language];
      p.touchMode = true;
      await fixture(p);
      for (const [width, height] of sizes) {
        await p.setViewportSize({ width, height });
        await p.waitForFunction(({ width, height }) => window.qaGame.scale.width === width && window.qaGame.scale.height === height, { width, height });
        await capture(p, `${language}-${width}x${height}-hall`);
        await use(p, t.school.areas.classroomA, 'classroomA'); await use(p, t.school.teacher);
        await capture(p, `${language}-${width}x${height}-question`);
        await press(p, t.bjj.moves.bridge); await capture(p, `${language}-${width}x${height}-wrong`);
        await press(p, t.school.tryAgain); await press(p, t.bjj.moves.frame); await capture(p, `${language}-${width}x${height}-correct`);
        await press(p, t.school.continue); await capture(p, `${language}-${width}x${height}-drill`);
        await press(p, t.bjj.close); await use(p, t.school.areas.hall, 'hall');
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      }
      await p.context().close();
    }
  } else if (mode === 'review-inputs' || mode === 'review-rotation') {
    page.touchMode = true;
    await page.evaluate(() => {
      const sample = window.qaGame.scene.getScene('training').add.graphics();
      const prototype = Object.getPrototypeOf(sample), fillCircle = prototype.fillCircle, clear = prototype.clear;
      prototype.fillCircle = function (x, y, radius) { (this.qaDrawnCircles ??= []).push({ x, y, radius }); return fillCircle.call(this, x, y, radius); };
      prototype.clear = function (...args) { this.qaDrawnCircles = []; return clear.apply(this, args); };
      sample.destroy();
    });
    const outcomes = [];
    const check = (id, passed, details) => { outcomes.push({ id, passed, ...details }); record('review-input-outcome', outcomes.at(-1)); };
    const hands = () => page.evaluate(() => {
      const s = window.qaGame.scene.getScene('training');
      return !s.sys.isActive() || !s.sys.isVisible() ? [] : s.children.list.filter(n => n.visible && n.type === 'Graphics' && n.depth === 2)
        .flatMap(n => (n.qaDrawnCircles ?? []).map(c => ({ ...c, x: n.x + c.x, y: n.y + c.y })));
    });
    const resetCafe = async () => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.waitForFunction(() => window.qaGame.scale.width === 320);
      await fixture(page, 'cafe');
    };
    const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    if (mode === 'review-inputs') {
    for (const [object, label] of [['seat', 'Sit'], ['sink', 'Wash hands']]) {
      await resetCafe(); await approach(page, label); await frame();
      const drawn = await hands();
      const x = await page.evaluate(label => window.qaGame.scene.getScene('training').children.list.find(n => n.visible && n.type === 'Text' && n.text === label).x, label);
      const hand = drawn.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
      assert(hand, `the product must draw the nearby ${object} hand`);
      await capture(page, `b3-${object}-before-hand`);
      await page.touchscreen.tap(hand.x, hand.y); await frame();
      const after = await state(page);
      const passed = object === 'seat' ? after.words.includes('Get up') : await page.evaluate(() => window.qaGame.scene.getScene('training').children.list.some(n => n.type === 'Graphics' && n.depth === 0.5 && n.visible));
      check(`B3-${object}`, passed, { hand, words: after.words });
      await capture(page, `b3-${object}-after-hand`);
    }
    await resetCafe(); await approach(page, 'Sit');
    const bounds = await page.evaluate(() => {
      const nodes = window.qaGame.scene.getScene('training').children.list;
      return Object.fromEntries(['Sit', 'Wash hands'].map(words => {
        const label = nodes.find(n => n.visible && n.type === 'Text' && n.text === words);
        const hit = nodes.filter(n => n.visible && n.type === 'Rectangle' && n.input?.enabled && n.x === label.x && n.y === label.y).sort((a, b) => b.depth - a.depth)[0];
        const b = hit.getBounds(); return [words, { left: b.x, top: b.y, width: b.width, height: b.height }];
      }));
    });
    const a = bounds.Sit, b = bounds['Wash hands'];
    const gap = Math.max(a.left - b.left - b.width, b.left - a.left - a.width, a.top - b.top - b.height, b.top - a.top - a.height);
    check('B4-separation', gap >= 8 && [a, b].every(box => box.width >= 44 && box.height >= 44), { bounds, gap });
    const edge = { x: a.left + a.width - 8, y: a.top + 10 };
    await page.touchscreen.tap(edge.x, edge.y); await frame();
    check('B4-dispatch', (await state(page)).words.includes('Get up'), { point: edge, words: (await state(page)).words });
    await capture(page, 'b4-overlap-edge');
    }
    await page.evaluate(() => {
      const g = window.qaGame;
      g.registry.set('character', { ...g.registry.get('character'), age: 50 });
    });
    for (const hidden of [false, true]) {
      for (const input of ['pointer', 'Space']) {
        await resetCafe(); await approach(page, 'Sit'); await frame();
        const chairHand = (await hands())[0]; assert(chairHand, 'the chair hand must be drawn before sitting');
        await walk(page, chairHand.x, 0.5);
        const standing = await page.evaluate(() => { const n = window.qaGame.scene.getScene('training').children.list.find(n => n.visible && /^room-girl(-moving-(front|side))?$/.test(n.texture?.key)); return n.x + (0.5 - n.originX) * n.displayWidth; });
        assert(Math.abs(standing - chairHand.x) < 0.5, 'native B5 setup must stand at the actual chair center');
        await press(page, 'Sit'); await until(async () => (await state(page)).words.includes('Get up'));
        if (hidden) {
          const gear = await page.evaluate(() => { const n = window.qaGame.scene.getScene('training').children.list.find(n => n.visible && n.type === 'Arc' && n.input?.enabled && n.x > innerWidth * 0.75 && n.y < innerHeight * 0.25); return { x: n.x, y: n.y }; });
          await page.mouse.click(gear.x, gear.y);
          await page.waitForFunction(() => window.qaGame.scene.isActive('game-settings'));
        }
        await page.setViewportSize({ width: 568, height: 320 });
        await page.waitForFunction(() => window.qaGame.scale.width === 568);
        if (hidden) await press(page, 'Back');
        await frame(); const afterRotationHands = await hands();
        if (input === 'pointer') await press(page, 'Get up'); else { await page.bringToFront(); await page.keyboard.press('Space'); }
        await frame(); const after = await state(page);
        check(`B5-hidden-${hidden}-${input}`, after.words.includes('Sit') && !after.words.includes('Get up'), { adultAge: 50, standing, chairX: chairHand.x, afterRotationHands, words: after.words });
        await capture(page, `b5-hidden-${hidden}-${input}`);
      }
    }
    assert(outcomes.every(outcome => outcome.passed), `school interaction regressions: ${outcomes.filter(outcome => !outcome.passed).map(outcome => outcome.id).join(', ')}`);
  } else if (mode === 'drill') {
    page.touchMode = true;
    await page.setViewportSize({ width: 320, height: 568 });
    await page.waitForFunction(() => window.qaGame.scale.width === 320);
    await fixture(page, 'classroomA', 860_000, { inventory: { slots: [{ item: 'plate', sourceId: 'kitchen.wallCabinet.plate' }, { item: 'apple' }, null, null], selected: 1 } });
    await lesson(page, 0);
    const result = await state(page);
    assert.equal(result.day.completed, 1);
    assert(result.words.includes('Eat') && result.words.includes('Review'));
    await capture(page, 'phone-touch-complete');
    await use(page, 'Hall', 'hall');
    assert.deepEqual((await state(page)).inventory.slots.filter(Boolean), [{ item: 'plate', sourceId: 'kitchen.wallCabinet.plate' }, { item: 'apple' }]);
    await capture(page, 'phone-food-preserved-hall');
  } else if (mode === 'edges') {
    page.touchMode = true;
    await fixture(page, 'classroomA', 850_000);
    await use(page, TEXTS.en.school.teacher);
    await until(async () => (await state(page)).words.includes(TEXTS.en.notices.schoolWait));
    assert.equal((await state(page)).day.completed, 0);
    await capture(page, 'early-refusal');
    await fixture(page, 'classroomB'); await use(page, TEXTS.en.school.teacher);
    await until(async () => (await state(page)).words.some(words => words.includes(TEXTS.en.school.wrongClassroom)));
    assert.equal((await state(page)).room.schoolArea, 'classroomB');
    await capture(page, 'wrong-classroom-refusal');
    await page.context().close();
    await browser.close();
    browser = await chromium.launch({ headless: true, executablePath: executable, timeout: 30_000,
      args: ['--no-sandbox', '--disable-dev-shm-usage', ...(renderer === 'canvas' ? ['--disable-webgl'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])],
      env: { ...process.env, LD_LIBRARY_PATH: path.join(base, '.scratch/school-loop/sysroot/usr/lib/aarch64-linux-gnu'), FONTCONFIG_FILE: path.join(base, '.scratch/school-loop/fonts.conf') } });
    const visitor = await boot(); visitor.touchMode = true;
    const full = { slots: [{ item: 'plate', sourceId: 'kitchen.wallCabinet.plate' }, { item: 'apple' }, { item: 'milk' }, { item: 'mug' }], selected: 1 };
    await visitor.evaluate(inventory => {
      const g = window.qaGame, c = g.registry.get('character');
      g.registry.set('character', { ...c, homeStop: 'samgori' });
      localStorage.setItem('gladius.character', JSON.stringify({ ...c, homeStop: 'samgori' }));
      g.scene.getScene('training').scene.restart({ room: 'avlabariStreet', from: 'avlabari', kimonoOn: true, inventory });
    }, full);
    await until(async () => (await state(visitor)).room.room === 'avlabariStreet');
    const entry = await visitor.evaluate(() => {
      const n = window.qaGame.scene.getScene('training').children.list.find(n => n.input?.enabled && n.texture?.key.includes('school98'));
      const b = n.getBounds(); return { x: b.centerX, y: b.centerY };
    });
    await walk(visitor, entry.x); await visitor.touchscreen.tap(entry.x, entry.y);
    await until(async () => (await state(visitor)).room.room === 'school98');
    await press(visitor, 'Kitchen / café');
    await until(async () => (await state(visitor)).words.includes(TEXTS.en.notices.comeCloser));
    assert.equal((await state(visitor)).room.schoolArea ?? 'hall', 'hall');
    await capture(visitor, 'distant-cafe-refusal');
    await approach(visitor, 'Kitchen / café'); await visitor.keyboard.press('Space'); await visitor.keyboard.press('Space');
    await until(async () => (await state(visitor)).room.schoolArea === 'cafe');
    await use(visitor, 'Take a snack'); await press(visitor, 'Apple');
    await until(async () => (await state(visitor)).words.includes(TEXTS.en.notices.inventoryFull));
    assert.deepEqual((await state(visitor)).inventory, full); await capture(visitor, 'full-refusal');
    await press(visitor, 'Close'); await press(visitor, 'Eat'); await press(visitor, 'Take a snack'); await press(visitor, 'Apple');
    await until(async () => (await state(visitor)).words.includes(TEXTS.en.notices.inventoryBusy));
    const busy = await state(visitor);
    assert.deepEqual(busy.inventory.slots, full.slots); assert.equal(busy.inventory.using.slot, 1);
    await capture(visitor, 'busy-refusal'); await press(visitor, 'Close');
    await until(async () => !(await state(visitor)).inventory.using);
    await use(visitor, 'Sit'); await capture(visitor, 'seated');
    await press(visitor, 'Hall'); await until(async () => (await state(visitor)).words.includes(TEXTS.en.notices.getUp));
    assert.equal((await state(visitor)).room.schoolArea, 'cafe');
    await capture(visitor, 'seated-departure-refusal'); await press(visitor, 'Get up');
    await use(visitor, 'Wash hands'); await press(visitor, 'Wash hands');
    await capture(visitor, 'washing');
    await settings(visitor, false, 'Back'); await settings(visitor, true, 'Done');
    const gear = await visitor.evaluate(() => {
      const n = window.qaGame.scene.getScene('training').children.list.find(n => n.visible && n.type === 'Arc' && n.input?.enabled && n.x < innerWidth / 4 && n.y < innerHeight / 4);
      return { x: n.x, y: n.y };
    });
    await visitor.mouse.click(gear.x, gear.y);
    await press(visitor, 'Samgori'); await press(visitor, 'Avlabari'); await press(visitor, 'Done');
    await until(() => visitor.evaluate(() => window.qaGame.scene.isActive('training') && window.qaGame.registry.get('character').homeStop === 'avlabari'));
    await visitor.setViewportSize({ width: 390, height: 844 });
    await visitor.waitForFunction(() => window.qaGame.scale.width === 390);
    await capture(visitor, 'cafe-after-settings-rotation');
    await use(visitor, 'Hall', 'hall'); await door(visitor, 'left', 'avlabariStreet');
    const returned = await state(visitor);
    assert.equal(returned.room.kimonoOn, true);
    assert.deepEqual(returned.inventory.slots.filter(Boolean), [full.slots[0], full.slots[2], full.slots[3]]);
    await capture(visitor, 'original-visitor-street');
  } else if (mode === 'shared') {
    await fixture(page, 'classroomA', 860_000, { inventory: { slots: [{ item: 'plate', sourceId: 'kitchen.wallCabinet.plate' }, null, null, null], selected: 0 } });
    const other = await boot('en', { width: 768, height: 1024 });
    await until(async () => (await state(page)).time.mode === 'shared' && (await state(other)).time.mode === 'shared');
    await page.bringToFront();
    record('shared-focus', await page.evaluate(() => ({ visibility: document.visibilityState, focused: document.hasFocus(),
      activeElement: document.activeElement?.tagName, scenes: window.qaGame.scene.scenes.map(s => ({ key: s.sys.settings.key, active: s.sys.isActive(), visible: s.sys.isVisible() })),
      text: window.qaGame.scene.getScene('training').children.list.filter(n => n.visible && n.type === 'Text').map(n => n.text) })));
    const start = await state(page);
    await use(page, 'Learn with the teacher'); await press(page, 'Bridge');
    await settings(page, false, 'Back'); await settings(page, true, 'Done');
    assert((await state(page)).words.some(words => words.includes(TEXTS.en.school.activities[0].feedback[1])));
    await press(page, 'Try again'); await press(page, 'Frame'); await press(page, 'Continue');
    for (const move of ['Frame', 'Hip escape', 'Technical stand-up']) {
      await press(page, move);
      await until(async () => { const s = await state(page); return move === 'Technical stand-up' ? s.day.completed === 1 : s.words.some(words => words.includes(move === 'Frame' ? '1 / 3' : '2 / 3')) && await page.evaluate(() => window.qaGame.scene.getScene('training').children.list.some(n => n.visible && n.type === 'Rectangle' && n.input?.enabled && n.y > innerHeight / 2)); }, 45_000);
    }
    await use(page, 'Hall', 'hall'); await use(page, 'Kitchen / café', 'cafe'); await use(page, 'Take a snack'); await press(page, 'Milk');
    const first = await state(page), second = await state(other);
    assert.equal(second.day, null); assert.equal(first.day.completed, 1);
    assert.equal(first.inventory.slots.filter(Boolean).length, 2); assert.equal(second.inventory.slots.filter(Boolean).length, 1);
    assert.equal(first.time.mode, 'shared'); assert.equal(second.time.mode, 'shared');
    assert(Math.abs(first.time.totalMs - second.time.totalMs) < 150); assert(first.time.totalMs > start.time.totalMs);
    const root = require(path.join(repo, 'web/node_modules/protobufjs')).loadSync(path.join(repo, 'proto/gladius/meet/v1/meet.proto'));
    const type = root.lookupType('gladius.meet.v1.ClientFrame');
    const fields = [...new Set(frames.flatMap(frame => Object.keys(type.toObject(type.decode(frame)))))];
    assert(fields.every(field => ['version', 'join', 'soloClock', 'away'].includes(field)));
    assert(frames.every(frame => !frame.includes('QA pupil') && !frame.includes('classroomA') && !frame.includes('inventory')));
    record('shared-private-state-not-authority', { first, second, fields, frames: frames.length });
    await capture(page, 'shared-cafe');
  } else assert.fail('unknown inspection mode');
  assert.equal(errors.length, 0, 'no page or failed-request errors');
  record('inspection-complete', { mode, errors: errors.length });
} catch (error) {
  record('failure', { message: error.stack }); process.exitCode = 1;
  if (current && !current.isClosed()) { try { await capture(current, 'failure'); } catch {} }
} finally {
  await closeInspection({ browser, server, artifacts, evidence, errors });
}
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runInspection().catch(error => { console.error(error.message); process.exitCode = 1; });
}
