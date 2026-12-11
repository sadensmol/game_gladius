import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';

import { REPO } from './codec';

export const SCHEMA_FREE_BASE = '795d445b5e2354859abf1252c9369b82c32820a8';
export const SCHEMA_BASE = '1ec2c6b16f478343971d2587f90dba4d9bab585f';

export class ProtoCheckFixture {
  readonly root: string;
  private readonly trace: string;

  constructor() {
    mkdirSync(join(REPO, '.scratch'), { recursive: true });
    this.root = mkdtempSync(join(REPO, '.scratch', 'qa-proto-'));
    this.trace = join(this.root, 'buf-calls.jsonl');
    const clone = spawnSync('git', ['clone', '--bare', '--shared', '--quiet', REPO, join(this.root, '.git')], { encoding: 'utf8' });
    expect(clone.status, clone.stderr).toBe(0);
    for (const file of ['Makefile', 'buf.yaml', 'proto/gladius/meet/v1/meet.proto']) {
      mkdirSync(dirname(join(this.root, file)), { recursive: true });
      copyFileSync(join(REPO, file), join(this.root, file));
    }
    for (const file of ['internal/meet/meetv1/meet.pb.go', 'web/src/meet/gen/gladius/meet/v1/meet_pb.ts']) {
      mkdirSync(dirname(join(this.root, file)), { recursive: true });
      writeFileSync(join(this.root, file), 'QA generation contract fixture\n');
    }
    const executable = join(this.root, 'web/node_modules/.bin/buf');
    mkdirSync(dirname(executable), { recursive: true });
    writeFileSync(executable, `#!/usr/bin/env node
const { appendFileSync, copyFileSync, mkdirSync } = require('node:fs');
const { dirname, join } = require('node:path');
const { spawnSync } = require('node:child_process');
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(this.trace)}, JSON.stringify(args) + '\\n');
if (args[0] === 'generate') {
  const out = args[args.indexOf('--output') + 1];
  for (const file of ['internal/meet/meetv1/meet.pb.go', 'web/src/meet/gen/gladius/meet/v1/meet_pb.ts']) {
    mkdirSync(dirname(join(out, file)), { recursive: true });
    copyFileSync(file, join(out, file));
  }
} else {
  const result = spawnSync(${JSON.stringify(join(REPO, 'web/node_modules/.bin/buf'))}, args, { encoding: 'utf8' });
  process.stdout.write(result.stdout ?? '');
  process.stderr.write(result.stderr ?? '');
  process.exit(result.status ?? 1);
}
`, { mode: 0o700 });
  }

  run(base: string): { readonly status: number | null; readonly output: string; readonly calls: readonly string[][] } {
    writeFileSync(this.trace, '');
    const result = spawnSync('make', ['proto-check', `PROTO_BASE=${base}`], { cwd: this.root, encoding: 'utf8', timeout: 10_000 });
    expect(result.error).toBeUndefined();
    return {
      status: result.status,
      output: `${result.stdout}${result.stderr}`,
      calls: readFileSync(this.trace, 'utf8').trim().split('\n').filter(Boolean).map((line: string): string[] => JSON.parse(line)),
    };
  }

  breakJoinType(): void {
    const schema = join(this.root, 'proto/gladius/meet/v1/meet.proto');
    const source = readFileSync(schema, 'utf8');
    expect(source.match(/optional double solo_time_ms = 1;/g)).toHaveLength(1);
    writeFileSync(schema, source.replace('optional double solo_time_ms = 1;', 'optional string solo_time_ms = 1;'));
  }

  close(): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}
