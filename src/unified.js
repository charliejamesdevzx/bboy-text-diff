import { toHunks } from './diff.js';

/** @typedef {import('./diff.js').Diff} Diff */

export const NO_NEWLINE = '\\ No newline at end of file';

/** @param {number} start @param {number} count */
const range = (start, count) => (count === 1 ? `${start}` : `${start},${count}`);

/** @param {import('./diff.js').Hunk} hunk */
export const hunkHeader = (hunk) =>
  `@@ -${range(hunk.oldStart, hunk.oldCount)} +${range(hunk.newStart, hunk.newCount)} @@`;

/**
 * Quotes names that could be misread, or that could start a new header line, with octal escapes
 * as Git does.
 * @param {string} name
 */
function quoteName(name) {
  if (!/[\p{Cc}"\\]/u.test(name)) return name;
  const quoted = name.replace(/[\p{Cc}"\\]/gu, (char) =>
    char === '"' || char === '\\'
      ? `\\${char}`
      : [...Buffer.from(char)].map((byte) => `\\${byte.toString(8).padStart(3, '0')}`).join(''),
  );
  return `"${quoted}"`;
}

/** Formats a file name for a patch header, where a tab ends a name with spaces. @param {string} name */
export function headerName(name) {
  const quoted = quoteName(name);
  return quoted === name && name.includes(' ') ? `${name}\t` : quoted;
}

/**
 * The names and the Git header lines of one file in a folder comparison. Git needs the header to
 * create and delete files, and it makes Git refuse files that a patch cannot describe.
 * @param {import('./folders.js').FileChange} file
 * @param {{ oldName?: string, newName?: string }} options names of the folders
 */
export function fileHeader(file, { oldName = 'a', newName = 'b' }) {
  const names = { oldName: `${oldName}/${file.path}`, newName: `${newName}/${file.path}` };
  const lines = [`diff --git ${quoteName(names.oldName)} ${quoteName(names.newName)}`];
  const mode = file.executable ? '100755' : '100644';
  if (file.status === 'added') {
    names.oldName = '/dev/null';
    lines.push(`new file mode ${mode}`);
  } else if (file.status === 'deleted') {
    names.newName = '/dev/null';
    lines.push(`deleted file mode ${mode}`);
  }
  if (!file.diff) {
    lines.push(`Binary files ${quoteName(names.oldName)} and ${quoteName(names.newName)} differ`);
  }
  return { ...names, lines };
}

/**
 * Formats a diff as a patch for `patch` or `git apply`. Returns '' when nothing changed. For
 * folders the names are those of the folders, by default a and b.
 * @param {Diff | import('./folders.js').FolderDiff} diff
 * @param {{ oldName?: string, newName?: string, context?: number }} [options]
 * @returns {string}
 */
export function formatUnified(diff, options = {}) {
  if ('files' in diff) {
    return diff.files
      .map((file) => {
        const { lines, ...names } = fileHeader(file, options);
        const body = file.diff ? formatUnified(file.diff, { ...options, ...names }) : '';
        return `${lines.join('\n')}\n${body}`;
      })
      .join('');
  }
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
