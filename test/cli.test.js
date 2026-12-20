import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../src/cli.js';

let dir;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'envmatch-'));
});
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

function write(name, text) {
  const p = join(dir, name);
  writeFileSync(p, text);
  return p;
}

function capture(argv) {
  let out = '';
  let err = '';
  const code = run(argv, {
    stdout: { write: (s) => (out += s), isTTY: false },
    stderr: { write: (s) => (err += s) },
    version: '1.2.3',
  });
  return { code, out, err };
}

test('exits 0 when files match', () => {
  const env = write('ok.env', 'A=1\nB=2');
  const ex = write('ok.example', 'A=\nB=');
  const r = capture(['-e', env, '-x', ex]);
  assert.equal(r.code, 0);
  assert.match(r.out, /matches/);
});

test('exits 1 and lists missing keys', () => {
  const env = write('miss.env', 'A=1');
  const ex = write('miss.example', 'A=\nB=\nC=');
  const r = capture(['-e', env, '-x', ex]);
  assert.equal(r.code, 1);
  assert.match(r.out, /Missing .*\(2\)/);
  assert.match(r.out, /- B/);
  assert.match(r.out, /- C/);
});

test('extra keys warn by default and fail with --strict', () => {
  const env = write('extra.env', 'A=1\nZ=9');
  const ex = write('extra.example', 'A=');
  assert.equal(capture(['-e', env, '-x', ex]).code, 0);
  assert.equal(capture(['-e', env, '-x', ex, '--strict']).code, 1);
});

test('empty values fail with --strict', () => {
  const env = write('empty.env', 'A=');
  const ex = write('empty.example', 'A=changeme');
  assert.equal(capture(['-e', env, '-x', ex]).code, 0);
  assert.equal(capture(['-e', env, '-x', ex, '-s']).code, 1);
});

test('--json prints a machine-readable result', () => {
  const env = write('json.env', 'A=1');
  const ex = write('json.example', 'A=\nB=');
  const r = capture(['-e', env, '-x', ex, '--json']);
  assert.equal(r.code, 1);
  const data = JSON.parse(r.out);
  assert.equal(data.ok, false);
  assert.deepEqual(data.missing, ['B']);
});

test('--quiet prints nothing', () => {
  const env = write('q.env', 'A=1');
  const ex = write('q.example', 'B=');
  const r = capture(['-e', env, '-x', ex, '-q']);
  assert.equal(r.code, 1);
  assert.equal(r.out, '');
});

test('missing file exits 2', () => {
  const r = capture(['-e', join(dir, 'nope.env'), '-x', join(dir, 'nope.example')]);
  assert.equal(r.code, 2);
  assert.match(r.err, /cannot find/);
});

test('unknown option exits 2', () => {
  assert.equal(capture(['--bogus']).code, 2);
});

test('--help and --version', () => {
  assert.match(capture(['--help']).out, /Usage/);
  assert.equal(capture(['-v']).out, '1.2.3\n');
});

test('--json never includes the text of invalid lines', () => {
  const env = write('leak.env', 'A=1\nAPI_KEY: sk-secret-123');
  const ex = write('leak.example', 'A=');
  const r = capture(['-e', env, '-x', ex, '--json']);
  assert.doesNotMatch(r.out, /sk-secret-123/);
  assert.deepEqual(JSON.parse(r.out).invalid.env, [{ line: 2 }]);
});

test('warns about invalid lines', () => {
  const env = write('bad.env', 'A=1\noops');
  const ex = write('bad.example', 'A=');
  const r = capture(['-e', env, '-x', ex]);
  assert.equal(r.code, 0);
  assert.match(r.out, /bad\.env:2 is not a valid/);
});

test('suggests likely typos for missing keys in text and --json output', () => {
  const env = write('typo.env', 'REDIS_ULR=redis://localhost');
  const ex = write('typo.example', 'REDIS_URL=');

  const textRes = capture(['-e', env, '-x', ex]);
  assert.equal(textRes.code, 1);
  assert.match(textRes.out, /- REDIS_URL\s+\(did you mean REDIS_ULR\?\)/);

  const jsonRes = capture(['-e', env, '-x', ex, '--json']);
  assert.equal(jsonRes.code, 1);
  assert.deepEqual(JSON.parse(jsonRes.out).suggestions, {
    REDIS_URL: 'REDIS_ULR',
  });
});
