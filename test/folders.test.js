import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  compareFolders,
  formatHtml,
  formatJson,
  formatTerminal,
  formatUnified,
} from '../src/index.js';

const CLI = fileURLToPath(new URL('../bin/cli.js', import.meta.url));

// Windows does not allow quotes, tabs or backslashes in file names.
const ODD_NAME = process.platform === 'win32' ? "it's #1 %20.txt" : 'say "hi"\t\\.txt';

/** @typedef {Record<string, string | Buffer>} Tree */

/** @param {string} root @param {Tree} tree */
function write(root, tree) {
  mkdirSync(root, { recursive: true });
  for (const [path, content] of Object.entries(tree)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

/** @param {import('node:test').TestContext} t @param {Tree} before @param {Tree} after */
function setup(t, before, after) {
  const cwd = mkdtempSync(join(tmpdir(), 'bboy-diff-folders-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const [a, b] = [join(cwd, 'before'), join(cwd, 'after')];
  write(a, before);
  write(b, after);
  /** @param {string[]} args */
  const run = (...args) =>
    spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', timeout: 20_000 });
  return { cwd, a, b, run };
}

/** Reads a folder without the library. @param {string} root @returns {Record<string, string>} */
function snapshot(root) {
  /** @type {Record<string, string>} */
  const files = {};
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const content = readFileSync(path, 'base64');
    files[path.slice(root.length + 1)] = `${content} ${(statSync(path).mode & 0o100) !== 0}`;
  }
  return files;
}

/** @param {import('../src/index.js').FolderDiff} result */
const summary = (result) => result.files.map(({ path, status }) => `${status} ${path}`);

test('lists added, deleted and modified files in order', (t) => {
  const { a, b } = setup(
    t,
    { same: 'x\n', 'sub/edit': '1\n', 'sub/gone': '1\n', z: 'z' },
    { same: 'x\n', 'sub/edit': '2\n', 'sub/deep/new': '1\n', z: 'z' },
  );
  const result = compareFolders(a, b);
  assert.equal(result.changed, true);
  assert.deepEqual(summary(result), [
    'added sub/deep/new',
    'modified sub/edit',
    'deleted sub/gone',
  ]);
  assert.deepEqual(compareFolders(a, a), { changed: false, files: [] });
});

test('git apply turns the old folder into the new one', (t) => {
  const { cwd, a, b, run } = setup(
    t,
    {
      'edit me.txt': 'one\ntwo\nthree',
      'crlf.txt': 'a\r\nb\r\n',
      [ODD_NAME]: 'x\n',
      'deleted é 日本.txt': 'bye\n',
      'empty-deleted': '',
      'file-to-folder': 'x\n',
      'folder-to-file/inner': 'x\n',
      '-- a': 'x\n',
    },
    {
      'edit me.txt': 'one\n2\nthree\n',
      'crlf.txt': 'a\r\nc\r\n',
      [ODD_NAME]: 'y\n',
      'new folder/added é.txt': 'hello',
      'new folder/empty added': '',
      'file-to-folder/inner': 'x\n',
      'folder-to-file': 'x\n',
      '-- a': 'y\n',
      'run.sh': '#!/bin/sh\n',
    },
  );
  chmodSync(join(b, 'run.sh'), 0o755);
  const patch = run('before', 'after');
  assert.equal(patch.status, 1, patch.stderr);
  const copy = join(cwd, 'copy');
  cpSync(a, copy, { recursive: true });
  const applied = spawnSync('git', ['-c', 'core.autocrlf=false', 'apply', '-'], {
    cwd: copy,
    input: patch.stdout,
    encoding: 'utf8',
  });
  assert.equal(applied.status, 0, applied.stderr);
  assert.deepEqual(snapshot(copy), snapshot(b));

  // The label names the folder that the patch is for.
  const labelled = run('before', 'after', '--label', 'packages/x').stdout;
  const inner = join(cwd, 'packages/x');
  cpSync(a, inner, { recursive: true });
  const again = spawnSync('git', ['-c', 'core.autocrlf=false', 'apply', '-'], {
    cwd,
    input: labelled,
    encoding: 'utf8',
  });
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(snapshot(inner), snapshot(b));
});

test('exclusions', (t) => {
  const before = {
    'a.log': '1',
    'src/b.log': '1',
    'src/b.txt': '1',
    'dist/x': '1',
    'src/dist/y': '1',
    'src/one/two/z': '1',
    dist2: '1',
  };
  const { a, b } = setup(t, before, {});
  const all = Object.keys(before).sort();
  /** @param {string[]} exclude @param {string[]} gone */
  const check = (exclude, gone) =>
    assert.deepEqual(
      compareFolders(a, b, { exclude }).files.map((file) => file.path),
      all.filter((path) => !gone.includes(path)),
      exclude.join(' '),
    );
  check([], []);
  check(['*.log'], ['a.log', 'src/b.log']);
  check(['dist'], ['dist/x', 'src/dist/y']);
  check(['dist/'], ['dist/x', 'src/dist/y']);
  check(['dist2/'], []);
  check(['/dist'], ['dist/x']);
  check(['src/*.log'], ['src/b.log']);
  check(['src/*'], ['src/b.log', 'src/b.txt', 'src/dist/y', 'src/one/two/z']);
  check(['src/**/z'], ['src/one/two/z']);
  check(['**/b.*'], ['src/b.log', 'src/b.txt']);
  check(['src/**'], ['src/b.log', 'src/b.txt', 'src/dist/y', 'src/one/two/z']);
  check(['dist2/**'], []);
  check(['dist?'], ['dist2']);
  check(['?.log', 'dist2'], ['a.log', 'src/b.log', 'dist2']);
  check(['[ab].log', 'A.log', '.*'], []);
  for (const pattern of ['', '/']) {
    assert.throws(() => compareFolders(a, b, { exclude: [pattern] }), RangeError);
  }
});

test('a hostile pattern stays quick', { timeout: 10_000 }, (t) => {
  const { a, b } = setup(t, { ['a'.repeat(200)]: '' }, {});
  const exclude = [`${'*a'.repeat(60)}b`, `${'**/'.repeat(60)}b`];
  assert.equal(compareFolders(a, b, { exclude }).files.length, 1);
});

test('files that are not text are reported, never decoded', (t) => {
  const { a, b, run } = setup(
    t,
    { zero: 'a\0b', latin: Buffer.from([0xe9]), same: Buffer.from([0, 0xff]), gone: '\0' },
    { zero: 'a\0c', latin: Buffer.from([0xe8]), same: Buffer.from([0, 0xff]), new: '\0' },
  );
  const result = compareFolders(a, b);
  assert.deepEqual(summary(result), [
    'deleted gone',
    'modified latin',
    'added new',
    'modified zero',
  ]);
  assert.ok(result.files.every((file) => file.diff === undefined));
  const patch = run('before', 'after');
  assert.equal(patch.status, 1);
  assert.match(patch.stdout, /^Binary files a\/zero and b\/zero differ$/m);
  assert.match(patch.stdout, /^Binary files \/dev\/null and b\/new differ$/m);
  // Such a patch is incomplete, so applying it must fail rather than do half the work.
  const applied = spawnSync('git', ['apply', '-'], { cwd: a, input: patch.stdout });
  assert.notEqual(applied.status, 0);
});

test('a text file over the limit is reported, not fatal', (t) => {
  const { a, b } = setup(t, { big: 'aaaaaaaaaa', small: 'a' }, { big: 'aaaaaaaaab', small: 'b' });
  const [big, small] = compareFolders(a, b, { maxLength: 5 }).files;
  assert.equal(big?.diff, undefined);
  assert.equal(small?.diff?.changed, true);

  // Four-byte characters count as two each, so these are 8 bytes and 4 characters long.
  write(a, { edge: '😀😀' });
  write(b, { edge: '😀😁' });
  /** @param {number} maxLength */
  const edge = (maxLength) =>
    compareFolders(a, b, { maxLength }).files.find((file) => file.path === 'edge')?.diff;
  assert.equal(edge(4)?.changed, true);
  assert.equal(edge(3), undefined);
  assert.equal(edge(1), undefined);
});

test('links are compared, never followed', (t) => {
  const { cwd, a, b } = setup(t, { f: '1' }, { f: '1' });
  write(cwd, { 'secret/key': 'private' });
  for (const root of [a, b]) {
    symlinkSync('.', join(root, 'loop'));
    symlinkSync('../secret', join(root, 'outside'));
  }
  symlinkSync('f', join(a, 'moved'));
  symlinkSync('g', join(b, 'moved'));
  symlinkSync('../secret/key', join(b, 'new'));
  const result = compareFolders(a, b);
  assert.deepEqual(summary(result), ['modified moved', 'added new']);
  assert.doesNotMatch(formatJson(result) + formatUnified(result), /private/);
});

test('ignore options drop files that no longer differ', (t) => {
  const { a, b, run } = setup(t, { x: 'A\n', y: 'a\n' }, { x: 'a\n', y: 'b\n' });
  assert.deepEqual(summary(compareFolders(a, b, { ignoreCase: true })), ['modified y']);
  assert.equal(run('before', 'after', '-i', '--exclude', 'y').status, 0);
});

test('terminal, HTML and JSON output for folders', (t) => {
  const evil = 'b&b\u202e.txt';
  const { a, b, run } = setup(t, { [evil]: 'old\n', bin: '\0' }, { [evil]: 'new\n', empty: '' });
  const result = compareFolders(a, b);
  const terminal = formatTerminal(result);
  assert.ok(terminal.includes('--- a/b&b\\u202e.txt\n+++ b/b&b\\u202e.txt\n@@ -1 +1 @@\n'));
  assert.match(terminal, /^new file mode 100644$/m);
  assert.doesNotMatch(terminal, /\u202e/);

  const page = formatHtml(result, { oldName: 'before', newName: 'after' });
  assert.match(page, /<h1>before → after<\/h1>/);
  assert.match(
    page,
    /<h2 id="file-1">b&amp;b\\u202e\.txt <span class="e">\(modified\)<\/span><\/h2>/,
  );
  assert.match(page, /<a href="#file-2">bin<\/a>/);
  assert.match(page, /Not compared as text/);
  assert.match(page, /The file is empty/);
  assert.doesNotMatch(page, /b&b|\u202e/);
  assert.match(formatHtml(result, { sideBySide: true }), /<h2 id="file-1">[\s\S]*Old text/);
  assert.match(formatHtml(compareFolders(a, a)), /No differences/);

  const json = run('before', 'after', '--json');
  assert.equal(json.status, 1);
  const report = JSON.parse(json.stdout);
  assert.deepEqual(
    [report.oldName, report.newName, report.changed, report.added, report.removed],
    ['before', 'after', true, 1, 1],
  );
  assert.deepEqual(
    report.files.map((/** @type {any} */ f) => [f.path, f.status, f.binary, f.hunks.length]),
    [
      [evil, 'modified', false, 1],
      ['bin', 'deleted', true, 0],
      ['empty', 'added', false, 0],
    ],
  );
});

test('folder usage errors', (t) => {
  const { run } = setup(t, { f: '1' }, { f: '1' });
  for (const args of [
    ['before', 'after/f'],
    ['before', '-'],
    ['before', 'absent'],
    ['before/f', 'after/f', '--exclude', 'x'],
    ['before', 'after', '--exclude', ''],
  ]) {
    const result = run(...args);
    assert.equal(result.status, 2, args.join(' '));
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^Error: /);
  }
});
