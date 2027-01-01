import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  diff,
  formatHtml,
  formatJson,
  formatTerminal,
  formatUnified,
  highlightWords,
  safeText,
  toHunks,
} from '../src/index.js';
import { applyPatch, random } from './helpers.js';

/** @param {(limit: number) => number} next @param {number} length @param {number} variety */
function randomText(next, length, variety) {
  const alphabet = ['', ' ', '-', '+', '\\', '-- a', '++ b', '@@ -1 +1 @@', 'x\r', 'é', 'a', 'b'];
  const lines = Array.from({ length: next(length + 1) }, () => alphabet[next(variety)] ?? 'z');
  return lines.join('\n') + (next(2) ? '\n' : '');
}

/**
 * Edits a text at random, so inputs also cover small changes.
 * @param {(limit: number) => number} next
 * @param {string} text
 */
function mutate(next, text) {
  const lines = text.split('\n');
  for (let i = next(4); i >= 0; i--) {
    lines.splice(next(lines.length + 1), next(3), ...Array(next(3)).fill(`new ${next(5)}`));
  }
  return lines.join('\n');
}

/**
 * Textbook dynamic programming, as an oracle for the shortest edit.
 * @param {string[]} a
 * @param {string[]} b
 */
function commonLength(a, b) {
  let row = new Array(b.length + 1).fill(0);
  for (const item of a) {
    const next = [0];
    b.forEach((other, j) => {
      next.push(item === other ? row[j] + 1 : Math.max(row[j + 1], next[j] ?? 0));
    });
    row = next;
  }
  return row[b.length];
}

/** @param {import('../src/diff.js').Diff} result @param {'old' | 'new'} side */
const rebuild = (result, side) =>
  result.lines
    .filter((line) => line.type !== (side === 'old' ? 'insert' : 'delete'))
    .map((line) => line.text + (line.newline ? '\n' : ''))
    .join('');

test('applying the diff to the old text gives the new text', () => {
  const next = random(1);
  for (let round = 0; round < 4000; round++) {
    const before = randomText(next, 25, 1 + next(12));
    const after = next(2) ? mutate(next, before) : randomText(next, 25, 1 + next(12));
    const maxWork = next(3) === 0 ? next(60) : undefined;
    const result = diff(before, after, maxWork === undefined ? {} : { maxWork });
    assert.equal(rebuild(result, 'old'), before);
    assert.equal(rebuild(result, 'new'), after);
    assert.equal(result.changed, before !== after);
    const patch = formatUnified(result, { context: next(5) });
    assert.equal(applyPatch(before, patch), after, JSON.stringify({ before, after, maxWork }));
  }
});

test('finds a shortest edit', () => {
  const next = random(2);
  for (let round = 0; round < 3000; round++) {
    const make = () => Array.from({ length: next(30) }, () => `${next(1 + next(6))}\n`);
    const [a, b] = [make(), make()];
    const { lines } = diff(a.join(''), b.join(''));
    const kept = lines.filter((line) => line.type === 'equal').length;
    assert.equal(kept, commonLength(a, b), JSON.stringify([a, b]));
  }
});

test('stays correct and quick when the work limit is reached', { timeout: 60_000 }, () => {
  const next = random(3);
  const before = Array.from({ length: 200_000 }, () => next(1000)).join('\n');
  const after = Array.from({ length: 200_000 }, () => next(1000)).join('\n');
  const result = diff(before, after);
  assert.equal(rebuild(result, 'old'), before);
  assert.equal(rebuild(result, 'new'), after);
});

test('the fallback still lines up unique lines', () => {
  const block = Array.from({ length: 200 }, (_, i) => `line ${i}`);
  const after = block.flatMap((line, i) => (i % 2 ? [line] : ['same', line, 'same']));
  const result = diff(block.join('\n'), after.join('\n'), { maxWork: 1 });
  assert.equal(result.lines.filter((line) => line.type === 'delete').length, 0);
  assert.equal(result.lines.filter((line) => line.type === 'insert').length, 200);
});

test('writes the documented unified format', () => {
  const before = 'a\nb\nc\nd\ne\nf\ng\nh\ni';
  const after = 'a\nB\nc\nd\ne\nf\ng\nh\ni\n';
  assert.equal(
    formatUnified(diff(before, after), { oldName: 'x', newName: 'y', context: 1 }),
    [
      '--- x',
      '+++ y',
      '@@ -1,3 +1,3 @@',
      ' a',
      '-b',
      '+B',
      ' c',
      '@@ -8,2 +8,2 @@',
      ' h',
      '-i',
      '\\ No newline at end of file',
      '+i',
      '',
    ].join('\n'),
  );
  assert.equal(formatUnified(diff('same', 'same')), '');
  assert.match(formatUnified(diff('', 'a\nb\n')), /^@@ -0,0 \+1,2 @@$/m);
  assert.match(formatUnified(diff('a\nb\n', '')), /^@@ -1,2 \+0,0 @@$/m);
});

test('file names cannot add header lines', () => {
  const patch = formatUnified(diff('a', 'b'), { oldName: 'x\n+++ evil', newName: 'q"\\\t' });
  assert.deepEqual(patch.split('\n').slice(0, 2), ['--- "x\\012+++ evil"', '+++ "q\\"\\\\\\011"']);
});

for (const tool of ['patch', 'git']) {
  const available = spawnSync(tool, ['--version']).status === 0;
  test(`${tool} accepts the patches`, { skip: !available }, (t) => {
    const cwd = mkdtempSync(join(tmpdir(), 'bboy-diff-'));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const next = random(4);
    const cases = [
      ['', 'a\n'],
      ['a\n', ''],
      ['a', 'a\n'],
      ['a\n', 'a'],
      ['a\r\nb\r\n', 'a\r\nc\r\n'],
      ['a\nb', 'a\nb\nc'],
    ];
    while (cases.length < 60) {
      const before = randomText(next, 20, 12);
      cases.push([before, mutate(next, before)]);
    }
    for (const [before = '', after = ''] of cases) {
      const name = 'some file.txt';
      const patch = formatUnified(diff(before, after), {
        oldName: `a/${name}`,
        newName: `b/${name}`,
      });
      if (patch === '') continue;
      writeFileSync(join(cwd, name), before);
      const args =
        tool === 'git'
          ? ['-c', 'core.autocrlf=false', 'apply', '--whitespace=nowarn', '-']
          : ['--binary', '-s', name];
      const result = spawnSync(tool, args, { cwd, input: patch, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stdout + result.stderr + JSON.stringify(patch));
      let actual = '';
      try {
        actual = readFileSync(join(cwd, name), 'utf8');
      } catch {
        // Both tools may remove a file that becomes empty.
      }
      assert.equal(actual, after);
    }
  });
}

test('ignore options', () => {
  /** @param {string} a @param {string} b @param {import('../src/diff.js').DiffOptions} options */
  const same = (a, b, options) => !diff(a, b, options).changed;
  assert.ok(same('a  b \n', 'a b\n', { ignoreWhitespace: 'change' }));
  assert.ok(!same('ab\n', 'a b\n', { ignoreWhitespace: 'change' }));
  assert.ok(!same(' a\n', 'a\n', { ignoreWhitespace: 'change' }));
  assert.ok(same(' ab\n', 'a\tb\n', { ignoreWhitespace: 'all' }));
  assert.ok(same('É\n', 'é\n', { ignoreCase: true }));
  assert.ok(same('a\r\nb', 'a\nb', { ignoreLineEndings: true }));
  assert.ok(!same('a\r\n', 'a\n', {}));
  assert.ok(!same('a', 'a\n', { ignoreWhitespace: 'all', ignoreLineEndings: true }));
  // Kept lines come from the old text.
  assert.match(formatUnified(diff('A\nb\n', 'a\nc\n', { ignoreCase: true })), /^ A$/m);
});

test('highlights changed words only', () => {
  const { lines } = diff('const total = 1;\nzzz\n', 'const sum = 1;\nqqq\n');
  const words = highlightWords(lines);
  const first = lines[0];
  assert.ok(first);
  assert.deepEqual(words.get(first), [
    { text: 'const ', changed: false },
    { text: 'total', changed: true },
    { text: ' = 1;', changed: false },
  ]);
  assert.equal(words.size, 2, 'unrelated lines are not highlighted');
});

test('highlights never alter the text', () => {
  const next = random(5);
  const pieces = ['foo', 'bar', ' ', '\t', '.', '👩‍💻', 'é', '\ud800', '_', '9'];
  const make = () => Array.from({ length: next(20) }, () => pieces[next(pieces.length)]).join('');
  for (let round = 0; round < 500; round++) {
    const { lines } = diff(make(), make());
    for (const [line, segments] of highlightWords(lines, { ignoreWhitespace: 'change' })) {
      assert.equal(segments.map((segment) => segment.text).join(''), line.text);
    }
  }
});

test('hunks merge when their context touches', () => {
  const text = (/** @type {number[]} */ changed) =>
    Array.from({ length: 20 }, (_, i) => (changed.includes(i) ? 'x' : i)).join('\n');
  const { lines } = diff(text([]), text([5, 12]));
  assert.equal(toHunks(lines, 3).length, 1);
  assert.equal(toHunks(lines, 2).length, 2);
  assert.throws(() => toHunks(lines, -1), RangeError);
  assert.throws(() => toHunks(lines, 1.5), RangeError);
});

test('terminal output neutralises escape sequences', () => {
  const result = diff('ctx\x1b]0;t\x07\na\x1b[2J b c\n', 'ctx\x1b]0;t\x07\na\u202e b d\r\n');
  const plain = formatTerminal(result, { oldName: '\x1b[31m', newName: 'n\x9b' });
  assert.doesNotMatch(plain, /(?!\n)\p{Cc}|\u202e/u);
  assert.match(plain, /a\\x1b\[2J b c/);
  // The only sequences are our own colours.
  let colored = formatTerminal(result, { color: true });
  for (const code of [0, 1, 7, 27, 31, 32, 36]) colored = colored.replaceAll(`\x1b[${code}m`, '');
  assert.doesNotMatch(colored, /(?!\n)\p{Cc}/u);
  assert.equal(safeText('tab\tkept 日本'), 'tab\tkept 日本');
});

test('characters that cannot be seen are shown as escapes', () => {
  for (const [hidden, shown] of [
    ['\ufeff', '\\ufeff'],
    ['\u200b', '\\u200b'],
    ['\u00ad', '\\xad'],
    ['\u2060', '\\u2060'],
    ['\u{e0041}', '\\u{e0041}'],
    ['\u200d', '\\u200d'],
  ]) {
    const result = diff(`pass${hidden}word\n`, 'password\n');
    assert.ok(formatTerminal(result).includes(`-pass${shown}word\n+password\n`), shown);
    assert.ok(formatHtml(result).includes(`pass${shown}word`), shown);
    assert.ok(formatUnified(result).includes(`-pass${hidden}word\n`), 'a patch stays exact');
  }
  // Joiners are part of the spelling here.
  for (const text of ['👩‍💻', '❤️‍🔥', 'می‌خواهم', 'क्‍ष']) assert.equal(safeText(text), text);
});

test('HTML is escaped, inert and self-contained', () => {
  const evil = `</td><script>alert(1)</script><img src=x onerror="a('b')">&amp;`;
  const page = formatHtml(diff(`${evil} one\n`, `${evil} two\x1b\n`), {
    oldName: '</title><script>',
    newName: '"\'&',
  });
  assert.doesNotMatch(page, /<script|<img|https?:|url\(/);
  assert.ok(!page.includes('\x1b'));
  assert.match(page, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(page, /<del>one<\/del>/);
  assert.match(page, /<ins>two\\x1b<\/ins>/);
  assert.match(page, /<title>&lt;\/title&gt;&lt;script&gt; → &quot;&#39;&amp;<\/title>/);
  // Browsers hash the exact text between the tags.
  const style = /<style>([\s\S]*?)<\/style>/.exec(page)?.[1] ?? '';
  const hash = createHash('sha256').update(style).digest('base64');
  assert.ok(page.includes(`content="default-src 'none'; style-src 'sha256-${hash}'; base-uri`));
  assert.doesNotMatch(page, / style="|unsafe-inline/);
  assert.match(formatHtml(diff('a', 'a')), /No differences/);
});

test('the HTML table names its columns for assistive technology', () => {
  const page = formatHtml(diff('a\nb\n', 'a\nc\n'));
  const head = /<thead>([\s\S]*?)<\/thead>/.exec(page)?.[1] ?? '';
  const names = [...head.matchAll(/<th scope="col"[^>]*>([^<]+)<\/th>/g)].map(([, name]) => name);
  assert.deepEqual(names, ['Old line', 'New line', 'Change', 'Text']);
  // Every line has one cell for each heading.
  const rows = [...page.matchAll(/<tr class="(?:equal|delete|insert)">(.*)<\/tr>/g)];
  assert.equal(rows.length, 3);
  for (const [, cells = ''] of rows) assert.equal(cells.match(/<td/g)?.length, names.length);
  assert.doesNotMatch(formatHtml(diff('a', 'a')), /<thead>/);
});

test('JSON lists the hunks, the counts and the changed words', () => {
  const result = diff('a\nport: 8080\nz', 'a\nport: 9090\nz\n');
  const report = JSON.parse(formatJson(result, { oldName: 'x', newName: 'y', context: 0 }));
  assert.deepEqual(report, {
    oldName: 'x',
    newName: 'y',
    changed: true,
    added: 2,
    removed: 2,
    hunks: [
      {
        oldStart: 2,
        oldCount: 2,
        newStart: 2,
        newCount: 2,
        lines: [
          { type: 'delete', text: 'port: 8080', newline: true, oldLine: 2, words: [[6, 10]] },
          { type: 'delete', text: 'z', newline: false, oldLine: 3 },
          { type: 'insert', text: 'port: 9090', newline: true, newLine: 2, words: [[6, 10]] },
          { type: 'insert', text: 'z', newline: true, newLine: 3 },
        ],
      },
    ],
  });
  const same = JSON.parse(formatJson(diff('a\n', 'a\n')));
  assert.deepEqual(same, {
    oldName: 'old',
    newName: 'new',
    changed: false,
    added: 0,
    removed: 0,
    hunks: [],
  });
});

test('JSON keeps every character exact yet safe to print', () => {
  const text = 'é 日本 👩‍💻 "\\ \x1b[2J\x7f\x9b\u202e\ufeff\u2028\u{e0041}\t\r';
  const output = formatJson(diff('', text), { newName: text });
  assert.doesNotMatch(output, /(?!\n)\p{Cc}|[\u202e\ufeff\u2028\u{e0041}]/u);
  assert.ok(output.includes('é 日本 👩‍💻'));
  const report = JSON.parse(output);
  assert.equal(report.hunks[0].lines[0].text, text);
  assert.equal(report.newName, text);
});

/**
 * Reads the two halves of a side-by-side page.
 * @param {string} page
 */
function halves(page) {
  const rows = [...page.matchAll(/<tr>(<td.*)<\/tr>/g)];
  return rows.map(([, row = '']) => {
    const cells = [...row.matchAll(/<td class="([^"]*)">(.*?)<\/td>/g)];
    assert.equal(cells.length, 4);
    return cells.map(([, kind, text]) => `${kind}|${text}`);
  });
}

test('side-by-side HTML puts each changed line next to its replacement', () => {
  const result = diff('a\nport: 8080\ngone\nz\n', 'a\nport: 9090\nz\nnew');
  const page = formatHtml(result, { sideBySide: true });
  assert.deepEqual(halves(page), [
    ['n|1', 't|a', 'n|1', 't|a'],
    [
      'n delete|2 -',
      't delete|port: <del>8080</del>',
      'n insert|2 +',
      't insert|port: <ins>9090</ins>',
    ],
    ['n delete|3 -', 't delete|gone', 'n none|', 't none|'],
    ['n|4', 't|z', 'n|3', 't|z'],
    [
      'n none|',
      't none|',
      'n insert|4 +',
      't insert|new <span class="e">(no newline at end of file)</span>',
    ],
  ]);
  const head = /<thead>([\s\S]*?)<\/thead>/.exec(page)?.[1] ?? '';
  const names = [...head.matchAll(/<th scope="col"[^>]*>([^<]+)<\/th>/g)].map(([, name]) => name);
  assert.deepEqual(names, ['Old line', 'Old text', 'New line', 'New text']);
  assert.match(formatHtml(diff('a', 'a'), { sideBySide: true }), /No differences/);
});

test('side-by-side HTML shows both texts in full', () => {
  const next = random(9);
  for (let i = 0; i < 200; i++) {
    const before = randomText(next, 15, 12);
    const after = mutate(next, before);
    const result = diff(before, after);
    if (!result.changed) continue;
    const rows = halves(formatHtml(result, { sideBySide: true, context: 1000 }));
    for (const [side, skip] of /** @type {const} */ ([
      [0, 'insert'],
      [2, 'delete'],
    ])) {
      const numbers = rows.flatMap((row) => /\d+/.exec(row[side] ?? '')?.[0] ?? []).map(Number);
      const lines = result.lines.filter((line) => line.type !== skip);
      assert.deepEqual(
        numbers,
        lines.map((_, index) => index + 1),
      );
    }
  }
});

test('side-by-side HTML is escaped', () => {
  const page = formatHtml(diff('<b>\x1b one\n', '<b>\x1b two\n'), { sideBySide: true });
  assert.match(page, /&lt;b&gt;\\x1b <del>one<\/del>/);
  assert.doesNotMatch(page, /<b>|<script| style="/);
  assert.ok(!page.includes('\x1b'));
});

test('boundary input', () => {
  assert.equal(diff('', '').changed, false);
  assert.equal(diff('\n', '').lines.length, 1);
  assert.throws(() => diff('abc', '', { maxLength: 2 }), RangeError);
  // @ts-expect-error wrong type on purpose
  assert.throws(() => diff(null, ''), TypeError);
  // @ts-expect-error wrong value on purpose
  assert.throws(() => diff('', '', { ignoreWhitespace: 'some' }), RangeError);
  for (const key of ['__proto__', 'constructor']) {
    assert.equal(diff(`${key}\n`, 'x\n').lines.length, 2);
  }
  const long = 'word '.repeat(400_000);
  const result = diff(`${long}a`, `${long}b`, { ignoreWhitespace: 'all' });
  assert.equal(result.lines.length, 2);
  assert.equal(highlightWords(result.lines).size, 0);
  // Runs of spaces that never reach the end of the line must not take quadratic time.
  assert.ok(diff(`${' '.repeat(500_000)}x`, 'x', { ignoreWhitespace: 'change' }).changed);
});
