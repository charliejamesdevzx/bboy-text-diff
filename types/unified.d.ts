export type Diff = import('./diff.js').Diff;
/** @typedef {import('./diff.js').Diff} Diff */
export declare const NO_NEWLINE = "\\ No newline at end of file";
/** @param {import('./diff.js').Hunk} hunk */
export declare const hunkHeader: (hunk: import('./diff.js').Hunk) => string;
/**
 * Formats a file name for a patch header. Names that could be misread, or that could start a new
 * header line, are quoted with octal escapes as Git does.
 * @param {string} name
 */
export declare function headerName(name: string): string;
/**
 * Formats a diff as a patch for `patch` or `git apply`. Returns '' when nothing changed.
 * @param {Diff} diff
 * @param {{ oldName?: string, newName?: string, context?: number }} [options]
 */
export declare function formatUnified(diff: Diff, options?: {
    oldName?: string;
    newName?: string;
    context?: number;
}): string;
