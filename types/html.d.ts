export type DiffLine = import('./diff.js').DiffLine;
export type Highlights = Map<DiffLine, import('./diff.js').Segment[]>;
/**
 * Formats a diff as one self-contained HTML page with no scripts and no external resources.
 * @param {import('./diff.js').Diff | import('./folders.js').FolderDiff} diff
 * @param {object} [options]
 * @param {string} [options.oldName]
 * @param {string} [options.newName]
 * @param {number} [options.context]
 * @param {boolean} [options.sideBySide] old text on the left and new text on the right
 */
export declare function formatHtml(diff: import('./diff.js').Diff | import('./folders.js').FolderDiff, options?: {
    oldName?: string;
    newName?: string;
    context?: number;
    sideBySide?: boolean;
}): string;
