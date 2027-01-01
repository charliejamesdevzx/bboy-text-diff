import { highlightWords, toHunks } from './diff.js';
import { HIDDEN } from './terminal.js';

/** @param {string} char each UTF-16 unit as a JSON escape */
const escapeUnits = (char) =>
  char
    .split('')
    .map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`)
    .join('');

/** @param {import('./diff.js').Diff | undefined} diff @param {number} [context] */
function describe(diff, context) {
  const lines = diff?.lines ?? [];
  const hunks = toHunks(lines, context).map((hunk) => {
    const highlights = highlightWords(hunk.lines, diff?.options);
    return { ...hunk, lines: hunk.lines.map((line) => withWords(line, highlights.get(line))) };
  });
  /** @param {string} type */
  const count = (type) => lines.reduce((sum, line) => sum + (line.type === type ? 1 : 0), 0);
  return { added: count('insert'), removed: count('delete'), hunks };
}

/** @param {import('./diff.js').DiffLine} line @param {import('./diff.js').Segment[]} [segments] */
function withWords(line, segments = []) {
  let end = 0;
  const words = segments.flatMap(({ text, changed }) => {
    const start = end;
    end += text.length;
    return changed ? [[start, end]] : [];
  });
  return words.length > 0 ? { ...line, words } : line;
}

/**
 * Formats a diff as JSON for other programs. Parsing it gives every character exactly, and
 * characters that could upset a terminal or cannot be seen are written as escapes.
 *
 * Changed lines may have `words`: the start and end offsets in `text` of each changed part.
 * @param {import('./diff.js').Diff | import('./folders.js').FolderDiff} diff
 * @param {{ oldName?: string, newName?: string, context?: number }} [options]
 */
export function formatJson(diff, options = {}) {
  const { oldName = 'old', newName = 'new', context } = options;
  const report = { oldName, newName, changed: diff.changed };
  if ('files' in diff) {
    const files = diff.files.map((file) => ({
      path: file.path,
      status: file.status,
      binary: !file.diff,
      ...describe(file.diff, context),
    }));
    const added = files.reduce((sum, file) => sum + file.added, 0);
    const removed = files.reduce((sum, file) => sum + file.removed, 0);
    return stringify({ ...report, added, removed, files });
  }
  return stringify({ ...report, ...describe(diff, context) });
}

/** @param {object} report */
function stringify(report) {
  // The only raw control characters in JSON are the line feeds between its own parts.
  const json = JSON.stringify(report, null, 2);
  return `${json.replace(HIDDEN, (char) => (char === '\n' ? char : escapeUnits(char)))}\n`;
}
