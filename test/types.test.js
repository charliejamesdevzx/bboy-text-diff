import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TSC = join(ROOT, 'node_modules/typescript/bin/tsc');

/** @param {import('node:test').TestContext} t */
function temporary(t) {
  const path = mkdtempSync(join(tmpdir(), 'bboy-diff-types-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

/** @param {string} cwd @param {string[]} args */
const tsc = (cwd, args) =>
  spawnSync(process.execPath, [TSC, ...args], { cwd, encoding: 'utf8', timeout: 60_000 });

test('the declarations match the source', (t) => {
  const out = temporary(t);
  const built = tsc(ROOT, ['-p', 'tsconfig.types.json', '--outDir', out]);
  assert.equal(built.status, 0, built.stdout);
  const names = readdirSync(out).sort();
  assert.deepEqual(readdirSync(join(ROOT, 'types')).sort(), names);
  for (const name of names) {
    const committed = readFileSync(join(ROOT, 'types', name), 'utf8');
    assert.equal(committed, readFileSync(join(out, name), 'utf8'), `${name}: run npm run types`);
  }
});

test('a strict TypeScript project can use the published files', (t) => {
  const cwd = temporary(t);
  const installed = join(cwd, 'node_modules/bboy-text-diff');
  mkdirSync(installed, { recursive: true });
  const { files } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  for (const name of ['package.json', ...files]) {
    cpSync(join(ROOT, name), join(installed, name), { recursive: true });
  }
  writeFileSync(
    join(cwd, 'use.mts'),
    `import { diff, formatHtml, type Diff, type DiffLine, type DiffOptions } from 'bboy-text-diff';
const options: DiffOptions = { ignoreWhitespace: 'change', ignoreCase: true };
const result: Diff = diff('a', 'b', options);
const first: DiffLine | undefined = result.lines[0];
export const page: string = formatHtml(result, { context: first?.oldLine ?? 3 });
// @ts-expect-error not one of the choices
diff('a', 'b', { ignoreWhitespace: 'some' });
// @ts-expect-error both texts are needed
diff('a');
`,
  );
  // No Node.js types here, so the declarations must not need them.
  const args = ['--noEmit', '--strict', '--module', 'nodenext', '--target', 'es2023', 'use.mts'];
  const result = tsc(cwd, args);
  assert.equal(result.status, 0, result.stdout);
});
