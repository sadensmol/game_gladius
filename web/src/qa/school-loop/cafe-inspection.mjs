import assert from 'node:assert/strict';

// Serialize this observer into the native page. It reads actual Phaser bounds and drawing calls.
export function cafeSnapshot(t) {
  const game = window.qaGame, scene = game.scene.getScene('training'), nodes = scene.children.list;
  const box = n => { const b = n.getBounds(); return { x: b.x, y: b.y, width: b.width, height: b.height }; };
  const active = scene.sys.isActive() && scene.sys.isVisible();
  const commands = Object.entries({ hall: t.school.areas.hall, counter: t.school.takeSnack, seat: t.school.sit,
    occupied: t.school.getUp, sink: t.school.washHands, apple: t.inventory.items.apple, milk: t.inventory.items.milk, close: t.bjj.close, eat: t.inventory.eat })
    .flatMap(([id, words]) => {
      const label = nodes.find(n => active && n.visible && n.type === 'Text' && n.text === words);
      const hit = label && nodes.filter(n => n.visible && n.type === 'Rectangle' && n.input?.enabled && n.x === label.x && n.y === label.y).sort((a, b) => b.depth - a.depth)[0];
      return label ? [{ id: id === 'occupied' ? 'seat' : id, words, label: box(label), hit: hit && box(hit), font: parseFloat(label.style.fontSize) }] : [];
    });
  const drawings = nodes.filter(n => active && n.visible && n.type === 'Graphics' && n.depth === 2);
  const hands = drawings.flatMap(n => (n.qaDrawnCircles ?? []).map(c => {
    const x = n.x + c.x, y = n.y + c.y;
    const hit = nodes.find(h => h.visible && h.type === 'Rectangle' && h.depth === 2 && h.input?.enabled && h.x === x && h.y === y);
    const owner = commands.filter(c => ['hall', 'counter', 'seat', 'sink'].includes(c.id)).sort((a, b) => Math.abs((a.hit ?? a.label).x + (a.hit ?? a.label).width / 2 - x) - Math.abs((b.hit ?? b.label).x + (b.hit ?? b.label).width / 2 - x))[0];
    return { x, y, radius: c.radius, id: owner?.id, hit: hit && box(hit) };
  }));
  const schoolHits = nodes.filter(n => n.visible && n.type === 'Rectangle' && (n.depth === 3 || n.depth === 2 && commands.some(c => c.hit?.x === box(n).x && c.hit?.y === box(n).y) || hands.some(h => h.hit?.x === box(n).x && h.hit?.y === box(n).y)));
  const reserved = nodes.filter(n => active && n.visible && n.input?.enabled && n.depth >= 0 && !schoolHits.includes(n)).map(n => box(n));
  const hud = game.scene.scenes.filter(s => s.sys.isActive() && s.sys.isVisible() && s !== scene).flatMap(s => s.children.list).filter(n => n.visible && n.type === 'Text').map(n => box(n));
  return { width: innerWidth, height: innerHeight, commands, hands, reserved: [...reserved, ...hud],
    words: game.scene.scenes.filter(s => s.sys.isActive() && s.sys.isVisible()).flatMap(s => s.children.list).filter(n => n.visible && n.type === 'Text').map(n => n.text),
    water: active && nodes.some(n => n.visible && n.type === 'Graphics' && n.depth === 0.5),
    inventory: JSON.parse(localStorage.getItem('gladius.inventory') ?? 'null') };
}

export function cafeGeometryProblems(s) {
  const issues = [], gap = (a, b) => Math.max(a.x - b.x - b.width, b.x - a.x - a.width, a.y - b.y - b.height, b.y - a.y - a.height);
  const inside = (a, b) => a.x >= b.x - 0.1 && a.y >= b.y - 0.1 && a.x + a.width <= b.x + b.width + 0.1 && a.y + a.height <= b.y + b.height + 0.1;
  const controls = [...s.commands.map(c => ({ ...c, box: c.hit })), ...s.hands.map(h => ({ ...h, box: h.hit }))];
  for (const c of s.commands) if (!c.hit || c.font < 14 || !inside(c.label, c.hit)) issues.push(`label/target mismatch: ${c.id}`);
  for (const h of s.hands) if (!h.hit || !inside({ x: h.x - h.radius, y: h.y - h.radius, width: h.radius * 2, height: h.radius * 2 }, h.hit)) issues.push(`drawn hand/target mismatch: ${h.id}`);
  for (const [index, c] of controls.entries()) {
    if (!c.box || c.box.width < 44 || c.box.height < 44 || !inside(c.box, { x: 0, y: 0, width: s.width, height: s.height })) issues.push(`touch size/viewport: ${c.id}`);
    if (!c.box) continue;
    for (const other of controls.slice(index + 1)) if (other.box && c.id !== other.id && gap(c.box, other.box) < 8 - 0.1) issues.push(`competing targets: ${c.id}/${other.id}`);
    if (s.reserved.some(b => gap(c.box, b) < -0.1)) issues.push(`inventory/HUD/settings/control overlap: ${c.id}`);
  }
  return [...new Set(issues)];
}

export async function completeCafeFood({ started, press, wait, texts }) {
  if (!started) {
    await press(texts.inventory.eat);
    await wait(s => s.inventory?.using?.slot === 0 && s.inventory?.slots?.some(entry => entry?.item === 'apple'));
  }
  return wait(s => s.words.includes(`${texts.inventory.title} · ${texts.inventory.empty}`)
    && !s.inventory?.slots?.some(entry => entry?.item === 'apple') && s.inventory?.using === undefined);
}

export async function inspectCafeMatrix({ languages, sizes, texts, boot, fixture, approach, press, capture, until, record, seatedFood = false }) {
  const outcomes = [];
  for (const language of languages) {
    const page = await boot(language), t = texts[language]; page.touchMode = true;
    await page.evaluate(() => {
      const sample = window.qaGame.scene.getScene('training').add.graphics(), p = Object.getPrototypeOf(sample), fill = p.fillCircle, clear = p.clear;
      p.fillCircle = function (x, y, radius) { (this.qaDrawnCircles ??= []).push({ x, y, radius }); return fill.call(this, x, y, radius); };
      p.clear = function (...args) { this.qaDrawnCircles = []; return clear.apply(this, args); }; sample.destroy();
    });
    const snap = () => page.evaluate(cafeSnapshot, t);
    const wait = predicate => until(async () => { const s = await snap(); return predicate(s) && s; }, 6000);
    for (const [width, height] of sizes) {
      const name = `${language}-${width}x${height}`, problems = [];
      let foodStarted = false;
      const observe = async phase => {
        const s = await snap(); const issues = cafeGeometryProblems(s);
        problems.push(...issues.map(issue => `${phase}: ${issue}`)); record('cafe-geometry', { name, phase, issues, snapshot: s });
        await capture(page, `${name}-${phase}`); return s;
      };
      await page.setViewportSize({ width, height }); await page.waitForFunction(width => window.qaGame.scale.width === width, width);
      await fixture(page, 'cafe', 860_000, { inventory: { slots: [{ item: 'apple' }, null, null, null], selected: 0 } }, language);
      await wait(s => s.words.includes(t.inventory.eat) && s.words.includes(`${t.inventory.title} · ${t.inventory.items.apple}`));
      await press(page, t.school.sit);
      await wait(s => s.words.includes(t.notices.comeCloser) && !s.words.includes(t.school.getUp));
      await approach(page, t.school.sit); const standing = await observe('food');
      const hand = standing.hands.find(h => h.id === 'seat'); assert(hand, 'the native seat hand must be drawn');
      await page.touchscreen.tap(hand.x, hand.y); await wait(s => s.words.includes(t.school.getUp));
      await observe('seated');
      for (const left of [true, false]) {
        const gear = await page.evaluate(left => { const n = window.qaGame.scene.getScene('training').children.list.find(n => n.visible && n.input?.enabled && n.type === 'Arc' && n.y < innerHeight / 4 && (left ? n.x < innerWidth / 4 : n.x > innerWidth * 3 / 4)); return { x: n.x, y: n.y }; }, left);
        await page.mouse.click(gear.x, gear.y); await page.waitForFunction(left => window.qaGame.scene.isActive(left ? 'character-setup' : 'game-settings'), left);
        const hiddenPoint = await page.evaluate(hand => {
          const flatten = nodes => nodes.flatMap(n => n.visible ? [n, ...(n.list ? flatten(n.list) : [])] : []);
          const nodes = window.qaGame.scene.scenes.filter(s => s.sys.isActive() && s.sys.isVisible()).flatMap(s => flatten(s.children.list));
          return [0, -21, 21].flatMap(dx => [0, -21, 21].map(dy => ({ x: hand.x + dx, y: hand.y + dy })))
            .find(p => !nodes.some(n => n.input?.enabled && n.getBounds().contains(p.x, p.y)));
        }, hand);
        assert(hiddenPoint, 'a point within the former hand target must be clear of actual settings controls for the hidden-input check');
        const beforeInputFrame = await page.evaluate(() => window.qaGame.loop.frame);
        await page.keyboard.press('Space'); await page.touchscreen.tap(hiddenPoint.x, hiddenPoint.y);
        await until(() => page.evaluate(frame => window.qaGame.loop.frame > frame + 2, beforeInputFrame));
        assert(await page.evaluate(left => window.qaGame.scene.isActive(left ? 'character-setup' : 'game-settings'), left), 'hidden school input must not close settings');
        if (width === 320 && height === 568) { await page.setViewportSize({ width: 568, height: 320 }); await page.waitForFunction(() => window.qaGame.scale.width === 568); }
        await press(page, left ? t.ready : t.back); await wait(s => s.words.includes(t.school.getUp) && s.hands.some(h => h.id === 'seat'));
        await page.keyboard.press('Space'); await wait(s => s.words.includes(t.school.sit) && !s.words.includes(t.school.getUp));
        await page.setViewportSize({ width, height }); await page.waitForFunction(width => window.qaGame.scale.width === width, width);
        await approach(page, t.school.sit); const next = await wait(s => s.hands.some(h => h.id === 'seat'));
        const seat = next.hands.find(h => h.id === 'seat'); await page.touchscreen.tap(seat.x, seat.y); await wait(s => s.words.includes(t.school.getUp));
        record('cafe-settings', { name, path: left ? 'character' : 'game', hiddenPoint, hiddenHandAndSpaceRefused: true, occupiedSeatResumed: true, spaceGetUp: true });
      }
      if (!seatedFood) { await press(page, t.school.getUp); await wait(s => s.words.includes(t.school.sit)); }
      if (width === 1024 && height === 768) {
        const food = await page.evaluate(() => {
          const n = window.qaGame.scene.getScene('training').children.list.find(n => n.visible && n.input?.enabled && n.type === 'Arc' && n.x > innerWidth * 0.6 && n.x < innerWidth * 0.9 && n.y > innerHeight * 0.7);
          return n && { x: n.x, y: n.y, radius: n.displayWidth / 2 };
        });
        assert(food, 'the actual lower food circle must be visible');
        const point = { x: food.x - food.radius * 0.28, y: food.y - food.radius * 0.83 };
        const frame = await page.evaluate(() => window.qaGame.loop.frame);
        await page.touchscreen.tap(point.x, point.y); await until(() => page.evaluate(frame => window.qaGame.loop.frame > frame + 2, frame));
        const after = await snap(), passed = after.inventory?.using !== undefined && after.words.includes(t.school.getUp) === seatedFood;
        foodStarted = passed;
        record('cafe-food-circle-dispatch', { name, seated: seatedFood, food, point, passed, words: after.words, inventory: after.inventory });
        if (!passed) problems.push('food-circle point toggles the chair instead of starting food use');
        await capture(page, `${name}-food-circle-dispatch`);
        if (!passed && after.words.includes(t.school.getUp)) { await press(page, t.school.getUp); await wait(s => s.words.includes(t.school.sit)); }
      }
      const finishedFood = await completeCafeFood({ started: foodStarted, press: words => press(page, words), wait, texts: t });
      record('cafe-food-finished', { name, alreadyStartedByCircle: foodStarted, words: finishedFood.words, inventory: finishedFood.inventory });
      if (seatedFood) { await press(page, t.school.getUp); await wait(s => s.words.includes(t.school.sit)); }
      await approach(page, t.school.washHands); const sinkState = await wait(s => s.hands.some(h => h.id === 'sink'));
      const sink = sinkState.hands.find(h => h.id === 'sink'); await page.touchscreen.tap(sink.x, sink.y); await wait(s => s.water);
      await observe('washing');
      await approach(page, t.school.takeSnack); const counterState = await wait(s => s.hands.some(h => h.id === 'counter'));
      const counter = counterState.hands.find(h => h.id === 'counter'); await page.touchscreen.tap(counter.x, counter.y);
      await wait(s => s.words.includes(t.inventory.items.apple) && s.words.includes(t.inventory.items.milk) && s.words.includes(t.bjj.close)
        && !s.words.some(words => words.startsWith(`${t.inventory.title} ·`)));
      await observe('serving'); await press(page, t.bjj.close);
      const outcome = { name, passed: problems.length === 0, problems }; outcomes.push(outcome); record('cafe-matrix-outcome', outcome);
    }
    await page.context().close();
  }
  assert(outcomes.every(o => o.passed), `native cafe geometry: ${outcomes.filter(o => !o.passed).map(o => `${o.name}: ${o.problems.join('; ')}`).join('\n')}`);
}
