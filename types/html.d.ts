/**
 * Formats a diff as one self-contained HTML page with no scripts and no external resources.
 * @param {import('./diff.js').Diff | import('./folders.js').FolderDiff} diff
 * @param {{ oldName?: string, newName?: string, context?: number, sideBySide?: boolean }} [options]
 */
export declare function formatHtml(diff: import('./diff.js').Diff | import('./folders.js').FolderDiff, options?: {
    oldName?: string;
    newName?: string;
    context?: number;
    sideBySide?: boolean;
}): string;
