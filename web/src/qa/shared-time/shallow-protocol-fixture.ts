import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';

import { REPO } from './codec';
import { SCHEMA_BASE, seedProtocolBases } from './proto-check-fixture';

type Call = { readonly tool: string; readonly args: readonly string[] };

// This bounds the whole real generation/breaking pipeline, including the Go compiler plugin, not a game response.
const PROTOCOL_COMMAND_TIMEOUT_MS = 30_000;

export class ShallowProtocolFixture {
  readonly root: string;
  readonly pull: string;
  readonly head: string;
  readonly comparison: string;
  private readonly trace: string;
  private readonly bin: string;

  constructor(readonly main = SCHEMA_BASE) {
    mkdirSync(join(REPO, '.scratch'), { recursive: true });
    this.root = mkdtempSync(join(REPO, '.scratch', 'qa-shallow-proto-'));
    this.pull = join(this.root, 'pull');
    this.trace = join(this.root, 'calls.jsonl');
    this.bin = join(this.root, 'bin');
    const remote = join(this.root, 'origin.git');
    const incoming = spawnSync('git', ['rev-parse', '--verify', 'MERGE_HEAD'], { cwd: REPO, encoding: 'utf8' });
    this.head = incoming.status === 0 ? incoming.stdout.trim()
      : execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).trim();
    if (incoming.status === 0) {
      for (const file of [
        'Makefile', 'buf.yaml', 'buf.gen.yaml', 'proto/gladius/meet/v1/meet.proto',
        'internal/meet/meetv1/meet.pb.go', 'web/src/meet/gen/gladius/meet/v1/meet_pb.ts',
      ]) {
        const committed = spawnSync('git', ['show', `${this.head}:${file}`], { cwd: REPO, encoding: 'utf8' });
        expect(committed.status, committed.stderr).toBe(0);
        expect(readFileSync(join(REPO, file), 'utf8'), `${file}: merged protocol input matches the fixture commit`).toBe(committed.stdout);
      }
    }
    const cloned = spawnSync('git', ['clone', '--bare', '--shared', '--quiet', REPO, remote], { encoding: 'utf8' });
    expect(cloned.status, cloned.stderr).toBe(0);
    seedProtocolBases(remote);
    this.comparison = execFileSync('git', ['--git-dir', remote, 'rev-parse', main], { encoding: 'utf8' }).trim();
    for (const args of [
      ['--git-dir', remote, 'update-ref', 'refs/heads/main', this.comparison],
      ['--git-dir', remote, 'update-ref', 'refs/pull/140/merge', this.head],
      ['--git-dir', remote, 'config', 'core.compression', '0'],
      ['--git-dir', remote, 'config', 'pack.window', '0'],
      ['init', '--quiet', this.pull],
      ['-C', this.pull, 'config', 'core.compression', '0'],
      ['-C', this.pull, 'config', 'pack.window', '0'],
      ['-C', this.pull, 'remote', 'add', 'origin', `file://${remote}`],
      ['-C', this.pull, 'sparse-checkout', 'set', '--no-cone', '/Makefile', '/buf.yaml', '/buf.gen.yaml', '/proto/', '/internal/meet/meetv1/', '/web/src/meet/gen/'],
      ['-C', this.pull, 'fetch', '--quiet', '--no-tags', '--depth=1', 'origin', 'refs/pull/140/merge'],
      ['-C', this.pull, 'checkout', '--quiet', '--detach', 'FETCH_HEAD'],
    ]) {
      const result = spawnSync('git', args, { encoding: 'utf8', timeout: 10_000 });
      expect(result.error, result.stderr).toBeUndefined();
      expect(result.status, result.stderr).toBe(0);
    }
    expect(this.git('rev-parse', '--is-shallow-repository').trim()).toBe('true');
    expect(spawnSync('git', ['rev-parse', '--verify', 'origin/main'], { cwd: this.pull }).status).not.toBe(0);
    expect(existsSync(join(this.pull, '.git/objects/info/alternates'))).toBe(false);
    mkdirSync(this.bin);
    const tools = join(this.pull, 'web/node_modules/.bin');
    mkdirSync(tools, { recursive: true });
    symlinkSync(join(REPO, 'web/node_modules/.bin/protoc-gen-es'), join(tools, 'protoc-gen-es'));
    for (const tool of ['git', 'go', 'npm', 'buf']) {
      const target = tool === 'buf' ? join(REPO, 'web/node_modules/.bin/buf') : execFileSync('which', [tool], { encoding: 'utf8' }).trim();
      writeFileSync(join(tool === 'buf' ? tools : this.bin, tool), `#!/usr/bin/env node
const { appendFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const args = process.argv.slice(2);
const startedMs = Date.now();
appendFileSync(${JSON.stringify(this.trace)}, JSON.stringify({ tool: ${JSON.stringify(tool)}, args }) + '\\n');
if (${JSON.stringify(tool)} === 'npm' || (${JSON.stringify(tool)} === 'go' && args[0] === 'test')) process.exit(0);
const result = spawnSync(${JSON.stringify(target)}, args, { stdio: 'inherit' });
appendFileSync(${JSON.stringify(this.trace)}, JSON.stringify({ tool: ${JSON.stringify(tool)}, args, elapsedMs: Date.now() - startedMs, completed: true, status: result.status }) + '\\n');
process.exit(result.status ?? 1);
`, { mode: 0o700 });
    }
  }

  git(...args: string[]): string {
    return execFileSync('git', args, { cwd: this.pull, encoding: 'utf8' });
  }

  run(base?: string) {
    writeFileSync(this.trace, '');
    const result = spawnSync('make', ['test', ...(base === undefined ? [] : [`PROTO_BASE=${base}`])], {
      cwd: this.pull, encoding: 'utf8', timeout: PROTOCOL_COMMAND_TIMEOUT_MS,
      env: { ...process.env, PATH: `${this.bin}:${process.env.PATH}`, PROTO_BASE: undefined },
    });
    const trace: (Call & { readonly completed?: boolean; readonly elapsedMs?: number })[] = readFileSync(this.trace, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
    expect(result.error, `${result.stdout}${result.stderr}\nTool timings: ${JSON.stringify(trace)}`).toBeUndefined();
    const calls: Call[] = trace.filter((call) => !call.completed);
    expect(this.git('rev-parse', 'HEAD').trim()).toBe(this.head);
    return { status: result.status, output: `${result.stdout}${result.stderr}`, calls, timings: trace.filter((call) => call.completed) };
  }

  breakSchemaAndRegenerate(): void {
    const path = join(this.pull, 'proto/gladius/meet/v1/meet.proto');
    const source = readFileSync(path, 'utf8');
    expect(source.match(/optional double solo_time_ms = 1;/g)).toHaveLength(1);
    writeFileSync(path, source.replace('optional double solo_time_ms = 1;', 'optional string solo_time_ms = 1;'));
    const result = spawnSync(join(REPO, 'web/node_modules/.bin/buf'), ['generate'], { cwd: this.pull, encoding: 'utf8', timeout: PROTOCOL_COMMAND_TIMEOUT_MS });
    expect(result.error, result.stderr).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
  }

  close(): void { rmSync(this.root, { recursive: true, force: true }); }
}
