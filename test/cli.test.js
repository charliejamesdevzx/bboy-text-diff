import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../bin/cli.js', import.meta.url));
// Stands in for a terminal, which a test process does not have.
const AS_TTY = ['--import', 'data:text/javascript,process.stdout.isTTY=true'];

/** @param {import('node:test').TestContext} t @param {Record<string, string | Buffer>} files */
function setup(t, files) {
  const cwd = mkdtempSync(join(tmpdir(), 'bboy-diff-cli-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(cwd, name), content);
  /** @param {string[]} args @param {{ input?: string, tty?: boolean, noColor?: string }} [how] */
  return (args, { input = '', tty = false, noColor = '' } = {}) =>
    spawnSync(process.execPath, [...(tty ? AS_TTY : []), CLI, ...args], {
      cwd,
      input,
      encoding: 'utf8',
      timeout: 20_000,
      env: { ...process.env, NO_COLOR: noColor },
    });
}

test('exit codes and patch output', (t) => {
  const run = setup(t, { a: 'one\ntwo\n', b: 'one\n2\n', c: 'ONE\ntwo\n' });
  const same = run(['a', 'a']);
  assert.equal(same.status, 0);
  assert.equal(same.stdout, '');
  const changed = run(['a', 'b']);
  assert.equal(changed.status, 1);
  assert.equal(changed.stdout, '--- a\n+++ b\n@@ -1,2 +1,2 @@\n one\n-two\n+2\n');
  assert.equal(run(['a', 'c', '-i']).status, 0);
  assert.equal(run(['a', '-'], { input: 'one\ntwo\n' }).status, 0);
  assert.match(run(['a', 'b', '--label', 'x/y']).stdout, /^--- a\/x\/y\n\+\+\+ b\/x\/y\n/);
  assert.match(run(['a', 'b', '-U', '0']).stdout, /@@ -2 \+2 @@\n-two\n\+2\n$/);
});

test('usage and file errors', (t) => {
  const run = setup(t, { a: 'a', zero: 'a\0b', latin: Buffer.from([0x61, 0xe9]) });
  assert.equal(run(['--help']).status, 0);
  for (const args of [
    [],
    ['a'],
    ['a', 'a', 'a'],
    ['a', 'absent'],
    ['a', '.'],
    ['a', 'zero'],
    ['a', 'latin'],
    ['-', '-'],
    ['a', 'a', '-U', 'x'],
    ['a', 'a', '--context=-1'],
    ['a', 'a', '--color', 'maybe'],
    ['a', 'a', '--bogus'],
  ]) {
    const result = run(args);
    assert.equal(result.status, 2, args.join(' '));
    assert.equal(result.stdout, '');
  }
});

test('colour follows the terminal, NO_COLOR and --color', (t) => {
  const run = setup(t, { a: 'x\x1b[2J old\n', b: 'x\x1b[2J new\n' });
  assert.ok(run(['a', 'b']).stdout.includes('-x\x1b[2J old\n'), 'a pipe gets exact content');
  const colored = run(['a', 'b'], { tty: true }).stdout;
  assert.ok(colored.includes('\x1b[31m-x\\x1b[2J \x1b[7mold\x1b[27m\x1b[0m\n'));
  const plain = run(['a', 'b'], { tty: true, noColor: '1' }).stdout;
  assert.ok(plain.includes('-x\\x1b[2J old\n'));
  assert.ok(!plain.includes('\x1b'));
  assert.ok(!run(['a', 'b', '--color', 'never'], { tty: true }).stdout.includes('\x1b'));
  assert.equal(run(['a', 'b', '--color', 'always'], { noColor: '1' }).stdout, colored);
});

test('HTML output', (t) => {
  const run = setup(t, { a: '<b>\n', b: '<i>\n' });
  const result = run(['a', 'b', '--html']);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^<!doctype html>/);
  assert.doesNotMatch(result.stdout, /<b>|<i>/);

  const sides = run(['a', 'b', '--html', '--side-by-side']);
  assert.equal(sides.status, 1);
  assert.match(sides.stdout, /<th scope="col" class="n">New line<\/th><th scope="col">New text/);
  for (const args of [[], ['--json']]) {
    const wrong = run(['a', 'b', '--side-by-side', ...args]);
    assert.equal(wrong.status, 2);
    assert.equal(wrong.stdout, '');
    assert.match(wrong.stderr, /--side-by-side needs --html/);
  }
});

test('JSON output', (t) => {
  const run = setup(t, { a: 'one\ntwo\n', b: 'one\n2\n' });
  const result = run(['a', 'b', '--json']);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.deepEqual([report.oldName, report.added, report.removed], ['a', 1, 1]);
  assert.equal(run(['a', 'b', '--json'], { tty: true }).stdout, result.stdout);
  const same = run(['a', 'a', '--json']);
  assert.equal(same.status, 0);
  assert.equal(JSON.parse(same.stdout).changed, false);
  const both = run(['a', 'b', '--json', '--html']);
  assert.equal(both.status, 2);
  assert.equal(both.stdout, '');
});
