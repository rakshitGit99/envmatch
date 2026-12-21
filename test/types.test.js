import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from '../src/parse.js';
import { checkValue, typeHints, checkTypes } from '../src/types.js';
import { run } from '../src/cli.js';

test('checkValue: number', () => {
  for (const v of ['0', '3000', '-1', '+2', '3.14', '.5', '1e3']) assert.ok(checkValue('number', v), v);
  for (const v of ['abc', '12px', '1.2.3', '', 'NaN']) assert.ok(!checkValue('number', v), v);
});

test('checkValue: integer', () => {
  assert.ok(checkValue('integer', '42'));
  assert.ok(!checkValue('integer', '4.2'));
});

test('checkValue: boolean', () => {
  for (const v of ['true', 'FALSE', '1', '0', 'yes', 'off']) assert.ok(checkValue('boolean', v), v);
  assert.ok(!checkValue('boolean', 'maybe'));
});

test('checkValue: url', () => {
  for (const v of ['https://example.com', 'postgres://u:p@db:5432/app', 'redis://localhost:6379']) {
    assert.ok(checkValue('url', v), v);
  }
  for (const v of ['example.com', 'localhost:3000', 'https://', 'not a url']) assert.ok(!checkValue('url', v), v);
});

test('checkValue: email', () => {
  assert.ok(checkValue('email', 'dev@example.com'));
  assert.ok(!checkValue('email', 'dev@example'));
});

test('parser keeps inline comments, including after quoted values', () => {
  const { comments, vars } = parseEnv('A=1 # type: number\nB="x # y"  # type: url\nC=plain\n');
  assert.equal(vars.get('B'), 'x # y');
  assert.deepEqual(comments.get('A'), { text: 'type: number', line: 1 });
  assert.deepEqual(comments.get('B'), { text: 'type: url', line: 2 });
  assert.equal(comments.has('C'), false);
});

test('typeHints finds hints inside longer comments and reports unknown types', () => {
  const { comments } = parseEnv('A=1 # server port, type: Number\nB=2 # note only\nC=3 # type: colour\n');
  const { hints, unknown } = typeHints(comments);
  assert.deepEqual([...hints], [['A', 'number']]);
  assert.deepEqual(unknown, [{ key: 'C', type: 'colour', line: 3 }]);
});

test('checkTypes skips missing and empty keys', () => {
  const hints = new Map([
    ['A', 'number'],
    ['B', 'number'],
    ['C', 'number'],
  ]);
  const vars = new Map([
    ['A', 'abc'],
    ['B', ''],
  ]);
  assert.deepEqual(checkTypes(vars, hints), [{ key: 'A', expected: 'number' }]);
});

// CLI

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'envmatch-types-'));
});
afterEach(() => {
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
  });
  return { code, out, err };
}

test('CLI fails on a wrong type and never prints the value', () => {
  const ex = write('.env.example', 'PORT=3000 # type: number\nTOKEN= # type: url\n');
  const env = write('.env', 'PORT=abc\nTOKEN=sk-secret-123\n');
  const r = capture(['-e', env, '-x', ex]);
  assert.equal(r.code, 1);
  assert.match(r.out, /Wrong type in .* \(2\):\n {2}- PORT \(expected number\)\n {2}- TOKEN \(expected url\)/);
  assert.ok(!r.out.includes('sk-secret-123'));
  assert.ok(!r.out.includes('abc'));
});

test('CLI passes when typed values are valid', () => {
  const ex = write('.env.example', 'PORT=3000 # type: number\nDEBUG=false # type: boolean\n');
  const env = write('.env', 'PORT=8080\nDEBUG=true\n');
  assert.equal(capture(['-e', env, '-x', ex]).code, 0);
});

test('CLI files without hints behave as before', () => {
  const ex = write('.env.example', 'PORT=3000 # the port\n');
  const env = write('.env', 'PORT=abc\n');
  assert.equal(capture(['-e', env, '-x', ex]).code, 0);
});

test('CLI warns about unknown types without failing', () => {
  const ex = write('.env.example', 'A=1\nB=2 # type: colour\n');
  const env = write('.env', 'A=1\nB=2\n');
  const r = capture(['-e', env, '-x', ex]);
  assert.equal(r.code, 0);
  assert.match(r.out, /:2 has unknown type "colour"/);
});

test('CLI --json reports wrongType and unknownTypes without values', () => {
  const ex = write('.env.example', 'PORT=3000 # type: number\nX=1 # type: colour\n');
  const env = write('.env', 'PORT=not-a-number\nX=1\n');
  const r = capture(['-e', env, '-x', ex, '--json']);
  assert.ok(!r.out.includes('not-a-number'));
  const j = JSON.parse(r.out);
  assert.equal(j.ok, false);
  assert.deepEqual(j.wrongType, [{ key: 'PORT', expected: 'number' }]);
  assert.deepEqual(j.unknownTypes, [{ key: 'X', type: 'colour', line: 2 }]);
});

test('CLI checks types in every file', () => {
  const ex = write('.env.example', 'PORT=3000 # type: number\n');
  const a = write('.env', 'PORT=1\n');
  const b = write('.env.test', 'PORT=x\n');
  const j = JSON.parse(capture(['-x', ex, '-e', a, '-e', b, '--json']).out);
  assert.deepEqual(
    j.files.map((f) => f.wrongType),
    [[], [{ key: 'PORT', expected: 'number' }]],
  );
});
