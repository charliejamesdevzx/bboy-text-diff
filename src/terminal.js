import { highlightWords, toHunks } from './diff.js';
import { fileHeader, headerName, hunkHeader, NO_NEWLINE } from './unified.js';

// Control characters other than tab, line separators, and format characters, which reorder text or
// cannot be seen. A joiner stays after a non-ASCII character, where emoji and some scripts need it.
export const HIDDEN =
  /(?![\t\u200c\u200d])[\p{Cc}\p{Cf}\u2028\u2029]|(?<![^\0-\x7f])[\u200c\u200d]/gu;

/**
 * Makes text safe to print on a terminal by showing control characters other than tab, and
 * characters that reorder text or cannot be seen, as visible escapes.
 * @param {string} text
 */
export function safeText(text) {
  return text.replace(HIDDEN, (char) => {
    const code = (char.codePointAt(0) ?? 0).toString(16);
    if (code.length > 4) return `\\u{${code}}`;
    return code.length > 2 ? `\\u${code.padStart(4, '0')}` : `\\x${code.padStart(2, '0')}`;
  });
}

const [BOLD, RED, GREEN, CYAN] = [1, 31, 32, 36];

/** @param {number} code @param {string} text @param {boolean} color */
const paint = (code, text, color) => (color ? `\x1b[${code}m${text}\x1b[0m` : text);

/**
 * Formats a diff for reading on a terminal. It looks like a unified diff, but control characters
 * are replaced, so do not use it as a patch.
 * @param {import('./diff.js').Diff | import('./folders.js').FolderDiff} diff
 * @param {{ oldName?: string, newName?: string, context?: number, color?: boolean }} [options]
 * @returns {string}
 */
export function formatTerminal(diff, options = {}) {
  if ('files' in diff) {
    return diff.files
      .map((file) => {
        const { lines, ...names } = fileHeader(file, options);
        const head = lines.map(
          (line) => `${paint(BOLD, safeText(line), options.color === true)}\n`,
        );
        return (
          head.join('') + (file.diff ? formatTerminal(file.diff, { ...options, ...names }) : '')
        );
      })
      .join('');
  }
  const { oldName = 'a/file', newName = 'b/file', context, color = false } = options;
  const hunks = toHunks(diff.lines, context);
  if (hunks.length === 0) return '';
  const out = [
    paint(BOLD, `--- ${safeText(headerName(oldName))}`, color),
    paint(BOLD, `+++ ${safeText(headerName(newName))}`, color),
  ];
  for (const hunk of hunks) {
    out.push(paint(CYAN, hunkHeader(hunk), color));
    const words = color ? highlightWords(hunk.lines, diff.options) : undefined;
    for (const line of hunk.lines) {
      if (line.type === 'equal') {
        out.push(` ${safeText(line.text)}`);
      } else {
        const body = (words?.get(line) ?? [{ text: line.text, changed: false }])
          .map(({ text, changed }) =>
            changed ? `\x1b[7m${safeText(text)}\x1b[27m` : safeText(text),
          )
          .join('');
        out.push(
          paint(
            line.type === 'delete' ? RED : GREEN,
            (line.type === 'delete' ? '-' : '+') + body,
            color,
          ),
        );
      }
      if (!line.newline) out.push(NO_NEWLINE);
    }
  }
  return `${out.join('\n')}\n`;
}
