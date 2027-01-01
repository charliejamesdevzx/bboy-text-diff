/**
 * @typedef {import('./diff.js').Diff} Diff
 * @typedef {import('./diff.js').DiffLine} DiffLine
 * @typedef {import('./diff.js').DiffOptions} DiffOptions
 * @typedef {import('./diff.js').Hunk} Hunk
 * @typedef {import('./diff.js').Segment} Segment
 */
export type Diff = import('./diff.js').Diff;
export type DiffLine = import('./diff.js').DiffLine;
export type DiffOptions = import('./diff.js').DiffOptions;
export type Hunk = import('./diff.js').Hunk;
export type Segment = import('./diff.js').Segment;
export { diff, highlightWords, MAX_INPUT_LENGTH, MAX_WORD_LINE_LENGTH, toHunks, } from './diff.js';
export { formatHtml } from './html.js';
export { formatJson } from './json.js';
export { MAX_WORK } from './myers.js';
export { formatTerminal, safeText } from './terminal.js';
export { formatUnified } from './unified.js';
