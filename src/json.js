import { highlightWords, toHunks } from './diff.js';
import { HIDDEN } from './terminal.js';

/** @param {string} char each UTF-16 unit as a JSON escape */
const escapeUnits = (char) =>
  char
    .split('')
    .map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`)
    .join('');

/**
 * Formats a diff as JSON for other programs. Parsing it gives every character exactly, and
 * characters that could upset a terminal or cannot be seen are written as escapes.
 *
 * Changed lines may have `words`: the start and end offsets in `text` of each changed part.
 * @param {import('./diff.js').Diff} diff
 * @param {{ oldName?: string, newName?: string, context?: number }} [options]
 */
export function formatJson(diff, options = {}) {
  const { oldName = 'old', newName = 'new', context } = options;
  const hunks = toHunks(diff.lines, context).map((hunk) => {
    const highlights = highlightWords(hunk.lines, diff.options);
    const lines = hunk.lines.map((line) => {
      const segments = highlights.get(line);
      if (!segments) return line;
      let end = 0;
      const words = segments.flatMap(({ text, changed }) => {
        const start = end;
        end += text.length;
        return changed ? [[start, end]] : [];
      });
      return words.length > 0 ? { ...line, words } : line;
    });
    return { ...hunk, lines };
  });
  /** @param {string} type */
  const count = (type) => diff.lines.reduce((sum, line) => sum + (line.type === type ? 1 : 0), 0);
  const report = {
    oldName,
    newName,
    changed: diff.changed,
    added: count('insert'),
    removed: count('delete'),
    hunks,
  };
  // The only raw control characters in JSON are the line feeds between its own parts.
  const json = JSON.stringify(report, null, 2);
  return `${json.replace(HIDDEN, (char) => (char === '\n' ? char : escapeUnits(char)))}\n`;
}
