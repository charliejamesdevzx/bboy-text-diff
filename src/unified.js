import { toHunks } from './diff.js';

/** @typedef {import('./diff.js').Diff} Diff */

export const NO_NEWLINE = '\\ No newline at end of file';

/** @param {number} start @param {number} count */
const range = (start, count) => (count === 1 ? `${start}` : `${start},${count}`);

/** @param {import('./diff.js').Hunk} hunk */
export const hunkHeader = (hunk) =>
  `@@ -${range(hunk.oldStart, hunk.oldCount)} +${range(hunk.newStart, hunk.newCount)} @@`;

/**
 * Formats a file name for a patch header. Names that could be misread, or that could start a new
 * header line, are quoted with octal escapes as Git does.
 * @param {string} name
 */
export function headerName(name) {
  if (!/[\p{Cc}"\\]/u.test(name)) return name.includes(' ') ? `${name}\t` : name;
  const quoted = name.replace(/[\p{Cc}"\\]/gu, (char) =>
    char === '"' || char === '\\'
      ? `\\${char}`
      : [...Buffer.from(char)].map((byte) => `\\${byte.toString(8).padStart(3, '0')}`).join(''),
  );
  return `"${quoted}"`;
}

/**
 * Formats a diff as a patch for `patch` or `git apply`. Returns '' when nothing changed.
 * @param {Diff} diff
 * @param {{ oldName?: string, newName?: string, context?: number }} [options]
 */
export function formatUnified(diff, options = {}) {
  const { oldName = 'a/file', newName = 'b/file', context } = options;
  const hunks = toHunks(diff.lines, context);
  if (hunks.length === 0) return '';
  const out = [`--- ${headerName(oldName)}`, `+++ ${headerName(newName)}`];
  const signs = { equal: ' ', delete: '-', insert: '+' };
  for (const hunk of hunks) {
    out.push(hunkHeader(hunk));
    for (const line of hunk.lines) {
      out.push(signs[line.type] + line.text);
      if (!line.newline) out.push(NO_NEWLINE);
    }
  }
  return `${out.join('\n')}\n`;
}
