/**
 * @typedef {import('./diff.js').Diff} Diff
 * @typedef {import('./diff.js').DiffLine} DiffLine
 * @typedef {import('./diff.js').DiffOptions} DiffOptions
 * @typedef {import('./diff.js').Hunk} Hunk
 * @typedef {import('./diff.js').Segment} Segment
 * @typedef {import('./folders.js').FileChange} FileChange
 * @typedef {import('./folders.js').FolderDiff} FolderDiff
 * @typedef {import('./folders.js').FolderOptions} FolderOptions
 */

export {
  diff,
  highlightWords,
  MAX_INPUT_LENGTH,
  MAX_WORD_LINE_LENGTH,
  toHunks,
} from './diff.js';
export { compareFolders } from './folders.js';
export { formatHtml } from './html.js';
export { formatJson } from './json.js';
export { MAX_WORK } from './myers.js';
export { formatTerminal, safeText } from './terminal.js';
export { formatUnified } from './unified.js';
