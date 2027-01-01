export type Diff = import('./diff.js').Diff;
/** @typedef {import('./diff.js').Diff} Diff */
export declare const NO_NEWLINE = "\\ No newline at end of file";
/** @param {import('./diff.js').Hunk} hunk */
export declare const hunkHeader: (hunk: import('./diff.js').Hunk) => string;
/** Formats a file name for a patch header, where a tab ends a name with spaces. @param {string} name */
export declare function headerName(name: string): string;
/**
 * The names and the Git header lines of one file in a folder comparison. Git needs the header to
 * create and delete files, and it makes Git refuse files that a patch cannot describe.
 * @param {import('./folders.js').FileChange} file
 * @param {{ oldName?: string, newName?: string }} options names of the folders
 */
export declare function fileHeader(file: import('./folders.js').FileChange, { oldName, newName }: {
    oldName?: string;
    newName?: string;
}): {
    oldName: string;
    newName: string;
    lines: string[];
};
/**
 * Formats a diff as a patch for `patch` or `git apply`. Returns '' when nothing changed. For
 * folders the names are those of the folders, by default a and b.
 * @param {Diff | import('./folders.js').FolderDiff} diff
 * @param {{ oldName?: string, newName?: string, context?: number }} [options]
 * @returns {string}
 */
export declare function formatUnified(diff: Diff | import('./folders.js').FolderDiff, options?: {
    oldName?: string;
    newName?: string;
    context?: number;
}): string;
