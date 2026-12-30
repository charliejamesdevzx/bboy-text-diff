import { highlightWords, toHunks } from './diff.js';
import { headerName, hunkHeader, NO_NEWLINE } from './unified.js';

/**
 * Makes text safe to print on a terminal by showing control characters other than tab, and
 * characters that reorder text, as visible escapes.
 * @param {string} text
 */
export function safeText(text) {
  return text.replace(
    /(?!\t)[\p{Cc}\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu,
    (char) => {
      const code = char.charCodeAt(0);
      return code < 0x100
        ? `\\x${code.toString(16).padStart(2, '0')}`
        : `\\u${code.toString(16).padStart(4, '0')}`;
    },
  );
}

const [BOLD, RED, GREEN, CYAN] = [1, 31, 32, 36];

/**
 * Formats a diff for reading on a terminal. It looks like a unified diff, but control characters
 * are replaced, so do not use it as a patch.
 * @param {import('./diff.js').Diff} diff
 * @param {{ oldName?: string, newName?: string, context?: number, color?: boolean }} [options]
 */
export function formatTerminal(diff, options = {}) {
  const { oldName = 'a/file', newName = 'b/file', context, color = false } = options;
  const hunks = toHunks(diff.lines, context);
  if (hunks.length === 0) return '';
  /** @param {number} code @param {string} text */
  const paint = (code, text) => (color ? `\x1b[${code}m${text}\x1b[0m` : text);
  const out = [
    paint(BOLD, `--- ${safeText(headerName(oldName))}`),
    paint(BOLD, `+++ ${safeText(headerName(newName))}`),
  ];
  for (const hunk of hunks) {
    out.push(paint(CYAN, hunkHeader(hunk)));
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
          paint(line.type === 'delete' ? RED : GREEN, (line.type === 'delete' ? '-' : '+') + body),
        );
      }
      if (!line.newline) out.push(NO_NEWLINE);
    }
  }
  return `${out.join('\n')}\n`;
}
