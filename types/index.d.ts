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
export type Diff = import('./diff.js').Diff;
export type DiffLine = import('./diff.js').DiffLine;
export type DiffOptions = import('./diff.js').DiffOptions;
export type Hunk = import('./diff.js').Hunk;
export type Segment = import('./diff.js').Segment;
export type FileChange = import('./folders.js').FileChange;
export type FolderDiff = import('./folders.js').FolderDiff;
export type FolderOptions = import('./folders.js').FolderOptions;
export { diff, highlightWords, MAX_INPUT_LENGTH, MAX_WORD_LINE_LENGTH, toHunks, } from './diff.js';
export { compareFolders } from './folders.js';
export { formatHtml } from './html.js';
export { formatJson } from './json.js';
export { MAX_WORK } from './myers.js';
export { formatTerminal, safeText } from './terminal.js';
export { formatUnified } from './unified.js';
