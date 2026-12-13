import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';

import { REPO } from './codec';

export const SCHEMA_FREE_BASE = 'refs/heads/qa-before-protocol';
export const SCHEMA_BASE = 'refs/heads/qa-protocol';

export function seedProtocolBases(gitDir: string): void {
  const config = readFileSync(join(REPO, 'buf.yaml'), 'utf8');
  const schema = readFileSync(join(REPO, 'proto/gladius/meet/v1/meet.proto'), 'utf8');
  const makefile = readFileSync(join(REPO, 'Makefile'), 'utf8');
  const result = spawnSync('git', ['--git-dir', gitDir, 'fast-import', '--quiet'], {
    encoding: 'utf8',
    input: `blob
mark :1
data ${Buffer.byteLength(config)}
${config}
blob
mark :2
data ${Buffer.byteLength(schema)}
${schema}
blob
mark :3
data ${Buffer.byteLength(makefile)}
${makefile}
commit ${SCHEMA_FREE_BASE}
committer QA Fixture <qa@example.invalid> 0 +0000
data 0

commit ${SCHEMA_BASE}
committer QA Fixture <qa@example.invalid> 1 +0000
data 0
M 100644 :1 buf.yaml
M 100644 :2 proto/gladius/meet/v1/meet.proto
M 100644 :3 Makefile

done
`,
  });
  expect(result.status, result.stderr).toBe(0);
}

export class ProtoCheckFixture {
  readonly root: string;
  private readonly trace: string;

  constructor() {
    mkdirSync(join(REPO, '.scratch'), { recursive: true });
    this.root = mkdtempSync(join(REPO, '.scratch', 'qa-proto-'));
    this.trace = join(this.root, 'buf-calls.jsonl');
    const gitDir = join(this.root, '.git');
    const initialized = spawnSync('git', ['init', '--bare', '--quiet', gitDir], { encoding: 'utf8' });
    expect(initialized.status, initialized.stderr).toBe(0);
    seedProtocolBases(gitDir);
    const pointed = spawnSync('git', ['--git-dir', gitDir, 'symbolic-ref', 'HEAD', SCHEMA_BASE], { encoding: 'utf8' });
    expect(pointed.status, pointed.stderr).toBe(0);
    expect(existsSync(join(gitDir, 'objects/info/alternates'))).toBe(false);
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
const { appendFileSync, copyFileSync, mkdirSync, writeFileSync } = require('node:fs');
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
  if (args[0] === 'breaking') {
    const against = args.indexOf('--against') + 1;
    const ref = args[against]?.match(/^\\.git#ref=([0-9a-f]{40})$/)?.[1];
    if (ref === undefined) process.exit(2);
    const baseline = join(process.cwd(), '.scratch', 'committed-baseline');
    for (const file of ['buf.yaml', 'proto/gladius/meet/v1/meet.proto']) {
      const object = spawnSync('git', ['show', ref + ':' + file], { encoding: 'utf8' });
      if (object.status !== 0) {
        process.stderr.write(object.stderr ?? '');
        process.exit(object.status ?? 1);
      }
      mkdirSync(dirname(join(baseline, file)), { recursive: true });
      writeFileSync(join(baseline, file), object.stdout);
    }
    args[against] = baseline;
  }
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
    expect(result.error, `${result.stdout}${result.stderr}`).toBeUndefined();
    return {
      status: result.status,
      output: `${result.stdout}${result.stderr}`,
      calls: readFileSync(this.trace, 'utf8').trim().split('\n').filter(Boolean).map((line: string): string[] => JSON.parse(line)),
    };
  }

  commit(ref: string): string {
    const result = spawnSync('git', ['rev-parse', ref], { cwd: this.root, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.trim();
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
