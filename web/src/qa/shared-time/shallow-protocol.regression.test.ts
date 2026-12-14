import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { SCHEMA_FREE_BASE } from './proto-check-fixture';
import { ShallowProtocolFixture } from './shallow-protocol-fixture';

let fixture: ShallowProtocolFixture | undefined;
afterEach(() => { fixture?.close(); fixture = undefined; });

describe('permission-free shallow CI protocol guard', () => {
  it('refuses explicit invalid bases without fetching then prepares fixed main through the existing test entrypoint', () => {
    fixture = new ShallowProtocolFixture();
    const fetched = readFileSync(join(fixture.pull, '.git/FETCH_HEAD'), 'utf8');
    for (const base of ['', 'HEAD:Makefile', 'refs/remotes/origin/qa-missing', 'origin/main']) {
      const result = fixture.run(base);
      expect(result.status, result.output).not.toBe(0);
      expect(result.output).toContain('PROTO_BASE must resolve to an existing commit.');
      expect(result.output).not.toContain('initial Protobuf adoption');
      expect(result.calls.filter(({ tool }) => tool === 'buf').map(({ args }) => args[0])).toEqual(['lint']);
      expect(result.calls.filter(({ tool, args }) => tool === 'git' && args.includes('fetch'))).toEqual([]);
      expect(result.calls.filter(({ tool }) => tool === 'npm').map(({ args }) => args)).toEqual([['ci']]);
      expect(readFileSync(join(fixture.pull, '.git/FETCH_HEAD'), 'utf8')).toBe(fetched);
    }
    const valid = fixture.run();
    expect(valid.status, valid.output).toBe(0);
    expect(fixture.git('rev-parse', 'origin/main').trim()).toBe(fixture.comparison);
    expect(fixture.head).not.toBe(fixture.comparison);
    expect(valid.calls.filter(({ tool, args }) => tool === 'git' && args[0] === 'fetch').map(({ args }) => args)).toEqual([[
      'fetch', '--no-tags', '--depth=1', 'origin', 'refs/heads/main:refs/remotes/origin/main',
    ]]);
    expect(valid.calls.filter(({ tool }) => tool === 'buf').map(({ args }) => args[0])).toEqual(['lint', 'generate', 'breaking']);
    expect(valid.calls.find(({ tool, args }) => tool === 'buf' && args[0] === 'breaking')?.args).toEqual(['breaking', '--against', `.git#ref=${fixture.comparison}`]);
    expect(valid.calls.filter(({ tool }) => tool === 'npm').map(({ args }) => args)).toEqual([['ci'], ['run', 'typecheck'], ['test']]);
    expect(valid.output).not.toContain('initial Protobuf adoption');
  }, 60_000);

  it('rejects actual generated-output drift and actual Buf incompatibility instead of falling back or waiving the guard', () => {
    fixture = new ShallowProtocolFixture();
    const changed = join(fixture.pull, 'web/src/meet/gen/gladius/meet/v1/meet_pb.ts');
    const original = readFileSync(changed, 'utf8');
    writeFileSync(changed, `${original}\nQA generated-output drift\n`);
    const drift = fixture.run();
    expect(drift.status, drift.output).not.toBe(0);
    expect(drift.output).toContain('QA generated-output drift');
    expect(drift.calls.filter(({ tool }) => tool === 'buf').map(({ args }) => args[0])).toEqual(['lint', 'generate']);
    expect(drift.calls.filter(({ tool }) => tool === 'npm').map(({ args }) => args)).toEqual([['ci']]);
    writeFileSync(changed, original);
    fixture.breakSchemaAndRegenerate();
    const generated = readFileSync(changed, 'utf8');
    expect(generated).toContain('soloTimeMs?: string');
    const broken = fixture.run();
    expect(broken.status, broken.output).not.toBe(0);
    expect(broken.calls.filter(({ tool }) => tool === 'buf').map(({ args }) => args[0])).toEqual(['lint', 'generate', 'breaking']);
    expect(broken.calls.find(({ tool, args }) => tool === 'buf' && args[0] === 'breaking')?.args).toEqual(['breaking', '--against', `.git#ref=${fixture.comparison}`]);
    expect(broken.output).toMatch(/double.*string/);
    expect(broken.output).not.toContain('initial Protobuf adoption');
    expect(broken.calls.filter(({ tool }) => tool === 'npm').map(({ args }) => args)).toEqual([['ci']]);
  }, 60_000);

  it('allows initial adoption only for the fetched schema-free main despite the schema-bearing PR head', () => {
    fixture = new ShallowProtocolFixture(SCHEMA_FREE_BASE);
    const result = fixture.run();
    expect(result.status, result.output).toBe(0);
    expect(fixture.git('rev-parse', 'origin/main').trim()).toBe(fixture.comparison);
    expect(fixture.git('show', 'HEAD:proto/gladius/meet/v1/meet.proto')).toContain('message Join');
    expect(result.output).toContain('No schema in origin/main: initial Protobuf adoption');
    expect(result.calls.filter(({ tool }) => tool === 'buf').map(({ args }) => args[0])).toEqual(['lint', 'generate']);
  }, 60_000);
});
