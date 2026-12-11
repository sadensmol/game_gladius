import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { REPO } from './codec';
import { ProtoCheckFixture, SCHEMA_BASE, SCHEMA_FREE_BASE } from './proto-check-fixture';

let fixture: ProtoCheckFixture | undefined;
afterEach(() => { fixture?.close(); fixture = undefined; });

describe('protocol comparison base', () => {
  it('fetches complete branch history in the CI test checkout', () => {
    const ci = readFileSync(join(REPO, '.github/workflows/ci.yml'), 'utf8');
    const start = ci.indexOf('  test:');
    const end = ci.indexOf('  secret-scan:');
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    expect(ci.slice(start, end)).toMatch(/uses: actions\/checkout@[^\n]+\n\s+with:\n\s+fetch-depth: 0\b/);
  });

  it('refuses missing empty and noncommit bases before generation or compatibility checks', () => {
    fixture = new ProtoCheckFixture();
    for (const base of ['refs/remotes/origin/qa-no-such-protocol-base', '', 'HEAD:Makefile']) {
      const result = fixture.run(base);
      expect(result.status).not.toBe(0);
      expect(result.output).toContain('PROTO_BASE must resolve to an existing commit.');
      expect(result.output).not.toContain('initial Protobuf adoption');
      expect(result.calls).toEqual([['lint']]);
    }
  });

  it('permits initial adoption for a valid schema-free commit without running breaking', () => {
    fixture = new ProtoCheckFixture();
    const result = fixture.run(SCHEMA_FREE_BASE);
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain(`No schema in ${SCHEMA_FREE_BASE}: initial Protobuf adoption`);
    expect(result.calls.map(([command]) => command)).toEqual(['lint', 'generate']);
  });

  it('checks a schema-bearing commit through real Buf', () => {
    fixture = new ProtoCheckFixture();
    const valid = fixture.run(SCHEMA_BASE);
    expect(valid.status, valid.output).toBe(0);
    expect(valid.calls.map(([command]) => command)).toEqual(['lint', 'generate', 'breaking']);
    expect(valid.calls.at(-1)).toEqual(['breaking', '--against', `.git#ref=${SCHEMA_BASE}`]);
  });

  it('refuses an incompatible schema through real Buf instead of reporting initial adoption', () => {
    fixture = new ProtoCheckFixture();
    fixture.breakJoinType();
    const broken = fixture.run(SCHEMA_BASE);
    expect(broken.status).not.toBe(0);
    expect(broken.calls.at(-1)).toEqual(['breaking', '--against', `.git#ref=${SCHEMA_BASE}`]);
    expect(broken.output).toMatch(/double.*string/);
    expect(broken.output).not.toContain('initial Protobuf adoption');
  });
});
