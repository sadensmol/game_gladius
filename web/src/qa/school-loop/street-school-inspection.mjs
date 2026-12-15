import assert from 'node:assert/strict';

export async function reachStreetSchool({ read, move, stop, poll }) {
  try {
    return await poll(async () => {
      const view = await read();
      assert(view && Number.isFinite(view.portal.x) && Number.isFinite(view.personX), 'the actual street school and player must render');
      if (view.hand) return view.hand;
      await move(view.portal.x < view.personX ? 'ArrowLeft' : 'ArrowRight');
      return false;
    }, 60_000);
  } finally { await stop(); }
}

export function streetSchoolSnapshot() {
  const scene = window.qaGame.scene.getScene('training'), nodes = scene.children.list;
  const school = nodes.find(n => n.visible && n.type === 'Image' && n.input?.enabled && n.texture?.key.includes('school98'));
  const front = nodes.find(n => n.visible && n.type === 'Image' && /^tbilisi-frontage-/.test(n.texture?.key));
  const person = nodes.find(n => n.visible && /^room-(girl|boy)(-moving-(front|side))?$/.test(n.texture?.key));
  if (!school || !front || !person) return null;
  const facade = school.getBounds(), area = school.input.hitArea, anchor = front.getBounds(), scale = anchor.width / 3200;
  // The drawn SVG door is (158,168,84,112) in 400x280, independent of the image input's broader bounds.
  const portal = { x: facade.x + 200 * facade.width / 400, y: facade.y + 224 * facade.height / 280 };
  const hand = nodes.find(n => n.visible && n.input?.enabled && n.type === 'Arc' && Math.hypot(n.x - portal.x, n.y - portal.y) < 0.5);
  return { portal, hand: hand && { x: hand.x, y: hand.y }, personX: person.x + (0.5 - person.originX) * person.displayWidth,
    scale, worldAnchor: anchor.x, schoolWorldX: (portal.x - anchor.x) / scale, frontageWidth: anchor.width / scale,
    aperture: { x: area.x, y: area.y, width: area.width, height: area.height }, image: { width: school.width, height: school.height, bounds: facade },
    circles: nodes.filter(n => n.visible && n.type === 'Arc').map(n => ({ x: n.x, y: n.y, enabled: n.input?.enabled })) };
}

export async function inspectMergedSchool({ boot, press, use, door, lesson, state, capture, until, record, texts }) {
  for (const origin of ['avlabariStreet', 'street']) {
    const page = await boot('en', origin === 'street' ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    page.touchMode = true;
    await page.evaluate(origin => {
      const g = window.qaGame, character = { ...g.registry.get('character'), homeStop: origin === 'street' ? 'avlabari' : 'varketili' };
      g.registry.set('character', character); localStorage.setItem('gladius.character', JSON.stringify(character));
      const clock = g.registry.get('game-clock'); clock.run(Math.max(0, 860_000 - clock.totalMs()) * 3);
      g.scene.getScene('training').scene.restart({ room: origin, from: origin === 'street' ? 'ground' : 'avlabari', kimonoOn: true,
        inventory: { slots: [{ item: 'mug' }, { item: 'apple' }, undefined, undefined], selected: 0 } });
    }, origin);
    let latest;
    const view = async () => { latest = await page.evaluate(streetSchoolSnapshot); return latest; };
    const initial = await until(view);
    assert(Math.abs(initial.schoolWorldX - 2200) < 0.01, 'the actual aperture must keep the independent 2200-unit school anchor');
    record('merged-school-initial', { origin, view: initial });
    const hand = await reachStreetSchool({ read: view, move: async key => {
      await page.locator('canvas').evaluate(n => { n.tabIndex = -1; n.focus(); });
      await page.keyboard.up(key === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight'); await page.keyboard.down(key);
    }, stop: async () => { await page.keyboard.up('ArrowLeft'); await page.keyboard.up('ArrowRight'); record('merged-school-walk-stop', { origin, view: latest }); }, poll: until });
    const approached = await view(); assert(Math.abs(approached.worldAnchor - initial.worldAnchor) > 100, 'walking to school must move the real world view');
    await page.touchscreen.tap(hand.x, hand.y); await until(async () => (await state(page)).room.room === 'school98');
    const entered = await state(page); assert.equal(entered.room.schoolFrom, origin); const arrival = entered.day.arrival;
    assert.deepEqual(entered.inventory.slots.filter(Boolean).map(x => x.item), ['mug', 'apple']);
    await capture(page, `${origin}-entered`); await use(page, texts.school.areas.classroomA, 'classroomA'); await lesson(page, 0);
    await use(page, texts.school.areas.hall, 'hall'); await use(page, texts.school.areas.cafe, 'cafe');
    await use(page, texts.school.sit); await press(page, texts.school.getUp); await use(page, texts.school.washHands);
    for (const left of [false, true]) {
      const gear = await page.evaluate(left => { const n = window.qaGame.scene.getScene('training').children.list.find(n => n.visible && n.input?.enabled && n.type === 'Arc' && n.y < innerHeight / 4 && (left ? n.x < innerWidth / 4 : n.x > innerWidth * 3 / 4)); return { x: n.x, y: n.y }; }, left);
      await page.mouse.click(gear.x, gear.y); await page.waitForFunction(left => window.qaGame.scene.isActive(left ? 'character-setup' : 'game-settings'), left);
      const paused = await state(page); await capture(page, `${origin}-${left ? 'character' : 'game'}-settings`);
      const hidden = await state(page); if (paused.time.mode === 'solo') assert.equal(hidden.time.totalMs, paused.time.totalMs);
      if (left && origin === 'avlabariStreet') { await press(page, texts.stations.varketili); await press(page, texts.stations.samgori); }
      await press(page, left ? texts.ready : texts.back); await until(() => page.evaluate(() => window.qaGame.scene.isActive('training')));
      const resumed = await state(page); assert.equal(resumed.room.room, 'school98'); assert.equal(resumed.room.schoolFrom, origin);
      assert.equal(resumed.day.completed, 1); assert.equal(resumed.day.arrival, arrival);
    }
    await use(page, texts.school.areas.hall, 'hall'); await door(page, 'left', origin);
    const returned = await until(view), after = await state(page);
    assert.equal(after.room.room, origin); assert.equal(after.room.kimonoOn, true); assert.equal(after.day.completed, 1); assert.equal(after.day.arrival, arrival);
    assert.deepEqual(after.inventory.slots.filter(Boolean).map(x => x.item), ['mug', 'apple']);
    assert(Math.abs(returned.schoolWorldX - 2200) < 0.01); assert(!returned.hand, 'the actual return position must clear immediate school reentry');
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForFunction(() => window.qaGame.scale.width === 844);
    const rotated = await until(view); assert(Math.abs(rotated.schoolWorldX - 2200) < 0.01);
    assert(Math.abs((returned.personX - returned.worldAnchor) / returned.scale - (rotated.personX - rotated.worldAnchor) / rotated.scale) < 0.5, 'rotation preserves the actual canonical street position');
    if (origin === 'avlabariStreet') assert.equal(await page.evaluate(() => window.qaGame.registry.get('character').homeStop), 'samgori');
    record('merged-school-route', { origin, initial, approached, returned, rotated, arrival, completed: after.day.completed, time: after.time, inventory: after.inventory });
    await capture(page, `${origin}-returned-rotated`); await page.context().close();
  }
}
