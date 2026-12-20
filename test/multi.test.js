import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../src/cli.js';

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'envmatch-multi-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const p = (name) => join(dir, name);
function write(name, text) {
  writeFileSync(p(name), text);
  return p(name);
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

test('checks every --env file and passes when all match', () => {
  const ex = write('.env.example', 'A=\nB=\n');
  const a = write('.env', 'A=1\nB=2\n');
  const b = write('.env.test', 'A=3\nB=4\n');
  const r = capture(['-x', ex, '-e', a, '-e', b]);
  assert.equal(r.code, 0);
  // Plain text, not a regex: Windows paths contain backslashes.
  assert.ok(r.out.includes(`✓ ${a} matches`));
  assert.match(r.out, /\.env\.test matches/);
});

test('exits 1 when any file is missing keys, and names that file', () => {
  const ex = write('.env.example', 'A=\nB=\n');
  const a = write('.env', 'A=1\nB=2\n');
  const b = write('.env.test', 'A=3\n');
  const r = capture(['-x', ex, '-e', a, '-e', b]);
  assert.equal(r.code, 1);
  assert.match(r.out, /\.env matches/);
  assert.match(r.out, /Missing in .*\.env\.test \(1\):\n  - B/);
});

test('fails before writing anything if one file does not exist', () => {
  const ex = write('.env.example', 'A=\n');
  const a = write('.env', 'A=1\n');
  const r = capture(['-x', ex, '-e', a, '-e', p('nope.env')]);
  assert.equal(r.code, 2);
  assert.match(r.err, /cannot find .*nope\.env/);
});

test('--json returns one result per file', () => {
  const ex = write('.env.example', 'A=\nB=\n');
  const a = write('.env', 'A=1\nB=2\nX: secret-value\n');
  const b = write('.env.test', 'A=3\n');
  const r = capture(['-x', ex, '-e', a, '-e', b, '--json']);
  assert.equal(r.code, 1);
  assert.ok(!r.out.includes('secret-value'));
  const j = JSON.parse(r.out);
  assert.equal(j.ok, false);
  assert.equal(j.example, ex);
  assert.deepEqual(
    j.files.map((f) => [f.env, f.ok, f.missing]),
    [
      [a, true, []],
      [b, false, ['B']],
    ],
  );
  assert.deepEqual(j.files[0].invalid, [{ line: 3 }]);
});

test('--json with one file keeps the old shape', () => {
  const ex = write('.env.example', 'A=\n');
  const a = write('.env', 'A=1\n');
  const j = JSON.parse(capture(['-x', ex, '-e', a, '--json']).out);
  assert.equal(j.env, a);
  assert.equal(j.files, undefined);
});

test('--fix fixes and creates each file', () => {
  const ex = write('.env.example', 'A=a\nB=b\n');
  const a = write('.env', 'A=1\n');
  const r = capture(['-x', ex, '-e', a, '-e', p('.env.test'), '--fix']);
  assert.equal(r.code, 0);
  assert.match(readFileSync(a, 'utf8'), /B=b/);
  assert.ok(existsSync(p('.env.test')));
  assert.match(readFileSync(p('.env.test'), 'utf8'), /A=a\nB=b/);
});

test('the same file passed twice is checked once', () => {
  const ex = write('.env.example', 'A=\n');
  const a = write('.env', 'A=1\n');
  const r = capture(['-x', ex, '-e', a, '-e', a]);
  assert.equal(r.out.match(/matches/g).length, 1);
});
