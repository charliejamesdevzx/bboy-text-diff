#!/usr/bin/env node
import { readFileSync, statSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { decodeText } from '../src/folders.js';
import {
  compareFolders,
  diff,
  formatHtml,
  formatJson,
  formatTerminal,
  formatUnified,
  MAX_INPUT_LENGTH,
  safeText,
} from '../src/index.js';

const HELP = `Usage: bboy-text-diff <old> <new> [options]

Compares two files, or two folders and everything below them.
Use - for one of the files to read standard input.

  -U, --context <n>          Unchanged lines around each change (default 3)
  -b, --ignore-space-change  Ignore changes in the amount of whitespace
  -w, --ignore-all-space     Ignore all whitespace
  -i, --ignore-case          Ignore upper and lower case
      --ignore-line-endings  Treat CRLF and LF as equal
      --exclude <pattern>    Skip matching files and folders (repeatable)
      --html                 Write a standalone HTML page
      --side-by-side         With --html, show old and new text next to each other
      --json                 Write JSON for other programs
      --color <when>         auto (default), always or never
      --label <path>         Name both sides a/<path> and b/<path>, for git apply
  -h, --help                 Show this help

Exit codes: 0 no differences, 1 differences found, 2 usage or file error`;

/** @param {string} message @param {number} code */
function stop(message, code) {
  console.error(message);
  process.exitCode = code;
}

/** @param {string} path */
function readText(path) {
  // A character takes at least one byte, so a larger file can still be short enough.
  if (path !== '-' && statSync(path).size > MAX_INPUT_LENGTH * 4) {
    throw new Error(`File is too large: ${path}`);
  }
  const bytes = readFileSync(path === '-' ? 0 : path);
  const text = decodeText(bytes);
  if (text === undefined) throw new Error(`Not UTF-8 text: ${path}`);
  return text;
}

/** @param {string} path */
const isFolder = (path) => path !== '-' && statSync(path).isDirectory();

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      context: { type: 'string', short: 'U', default: '3' },
      'ignore-space-change': { type: 'boolean', short: 'b', default: false },
      'ignore-all-space': { type: 'boolean', short: 'w', default: false },
      'ignore-case': { type: 'boolean', short: 'i', default: false },
      'ignore-line-endings': { type: 'boolean', default: false },
      exclude: { type: 'string', multiple: true },
      html: { type: 'boolean', default: false },
      'side-by-side': { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      color: { type: 'string', default: 'auto' },
      label: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) return console.log(HELP);
  const [oldPath, newPath, ...extra] = positionals;
  if (oldPath === undefined || newPath === undefined || extra.length > 0) return stop(HELP, 2);
  if (oldPath === '-' && newPath === '-') return stop('Error: Only one file can be -', 2);
  if (!/^\d{1,9}$/.test(values.context)) {
    return stop('Error: --context must be a whole number, 0 or more', 2);
  }
  if (!['auto', 'always', 'never'].includes(values.color)) {
    return stop('Error: --color must be auto, always or never', 2);
  }

  if (values['side-by-side'] && !values.html) {
    return stop('Error: --side-by-side needs --html', 2);
  }
  if (values.html && values.json) return stop('Error: Choose --html or --json, not both', 2);

  const folders = isFolder(oldPath);
  if (folders !== isFolder(newPath)) return stop('Error: Compare two files or two folders', 2);
  if (values.exclude && !folders) return stop('Error: --exclude is only for folders', 2);

  /** @type {import('../src/index.js').DiffOptions} */
  const comparison = {
    ignoreWhitespace: values['ignore-all-space']
      ? 'all'
      : values['ignore-space-change']
        ? 'change'
        : 'none',
    ignoreCase: values['ignore-case'],
    ignoreLineEndings: values['ignore-line-endings'],
  };
  const result = folders
    ? compareFolders(oldPath, newPath, { ...comparison, exclude: values.exclude })
    : diff(readText(oldPath), readText(newPath), comparison);
  // A patch for folders needs names that `git apply` can shorten, whatever the folders are called.
  const plain = folders && !values.html && !values.json;
  const label = values.label === undefined ? '' : `/${values.label}`;
  const options = {
    oldName: label || plain ? `a${label}` : oldPath,
    newName: label || plain ? `b${label}` : newPath,
    context: Number(values.context),
  };
  const terminal = process.stdout.isTTY === true;
  const color =
    values.color === 'always' || (values.color === 'auto' && terminal && !process.env.NO_COLOR);
  let output;
  if (values.html) output = formatHtml(result, { ...options, sideBySide: values['side-by-side'] });
  else if (values.json) output = formatJson(result, options);
  // Plain output for a pipe or file stays exact, so that it works as a patch.
  else if (color || terminal) output = formatTerminal(result, { ...options, color });
  else output = formatUnified(result, options);
  process.exitCode = result.changed ? 1 : 0;
  process.stdout.write(output);
}

// A reader such as `head` may close the pipe early. That is not a failure.
process.stdout.on('error', (error) => {
  if (!('code' in error) || error.code !== 'EPIPE') {
    stop(`Error: ${safeText(error.message)}`, 2);
  }
});

try {
  main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  // What Node.js reports when a text passes its limit of about 500 million characters.
  const tooLong = message === 'Invalid string length';
  const hint = 'The output is too large. Compare less, for example with --exclude';
  stop(`Error: ${tooLong ? hint : safeText(message)}`, 2);
}
