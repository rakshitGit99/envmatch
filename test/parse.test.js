import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEnv } from '../src/parse.js';

const vars = (text) => Object.fromEntries(parseEnv(text).vars);

test('parses simple assignments', () => {
  assert.deepEqual(vars('A=1\nB=hello'), { A: '1', B: 'hello' });
});

test('ignores comments and blank lines', () => {
  assert.deepEqual(vars('# comment\n\nA=1\n   # indented comment\n'), { A: '1' });
});

test('strips export prefix', () => {
  assert.deepEqual(vars('export A=1'), { A: '1' });
});

test('handles quoted values', () => {
  assert.deepEqual(vars(`A="hello world"\nB='single # not comment'`), {
    A: 'hello world',
    B: 'single # not comment',
  });
});

test('an empty value followed by a comment is empty', () => {
  const { vars, comments } = parseEnv('A= # fill me in\nB=#notacomment\n');
  assert.equal(vars.get('A'), '');
  assert.deepEqual(comments.get('A'), { text: 'fill me in', line: 1 });
  assert.equal(vars.get('B'), '');
});

test('strips inline comments from unquoted values only', () => {
  assert.deepEqual(vars('A=value # comment\nB=pa#ss'), { A: 'value', B: 'pa#ss' });
});

test('handles escaped characters in double quotes', () => {
  assert.deepEqual(vars('A="line1\\nline2"\nB="say \\"hi\\""'), {
    A: 'line1\nline2',
    B: 'say "hi"',
  });
});

test('handles multi-line quoted values', () => {
  assert.deepEqual(vars('KEY="-----BEGIN\nabc\n-----END"\nNEXT=1'), {
    KEY: '-----BEGIN\nabc\n-----END',
    NEXT: '1',
  });
});

test('keeps empty values', () => {
  assert.deepEqual(vars('A=\nB=""'), { A: '', B: '' });
});

test('handles CRLF line endings and BOM', () => {
  assert.deepEqual(vars('\uFEFFA=1\r\nB=2\r\n'), { A: '1', B: '2' });
});

test('reports invalid lines with line numbers', () => {
  const { vars: v, invalid } = parseEnv('A=1\nnot a var\n1BAD=x\nB=2');
  assert.deepEqual(Object.fromEntries(v), { A: '1', B: '2' });
  assert.deepEqual(invalid.map((x) => x.line), [2, 3]);
});

test('reports an unterminated quote as invalid', () => {
  const { vars: v, invalid } = parseEnv('A="never closed\nB=2');
  assert.equal(v.has('A'), false);
  assert.equal(v.get('B'), '2');
  assert.deepEqual(invalid.map((x) => x.line), [1]);
});
