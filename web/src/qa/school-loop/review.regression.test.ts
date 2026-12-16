import { expect, it } from 'vitest';

import { visitFixture } from './visit-fixture';

it('keeps earned credit unchanged through a completed uncredited school revision', () => {
  const fixture = visitFixture({ area: 'classroomA' });
  try {
    for (const revision of [false, true]) {
      if (revision) fixture.click('Review'); else fixture.visit.begin();
      fixture.click('Frame');
      fixture.click('Continue');
      fixture.visit.passTime(5_400);
      for (const move of ['Frame', 'Hip escape', 'Technical stand-up']) {
        fixture.click(move);
        fixture.visit.passTime(1_500);
      }
      expect(fixture.registry.get('school-day')).toMatchObject({ completed: 1, arrival: 'onTime' });
      expect(fixture.visit.active).toBe(false);
    }
    fixture.visit.begin();
    expect(fixture.visit.active).toBe(false);
    expect(fixture.registry.get('school-day')).toMatchObject({ completed: 1 });
    expect(fixture.clock.snapshot).toEqual({ totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' });
  } finally { fixture.visit.destroy(); }
});
