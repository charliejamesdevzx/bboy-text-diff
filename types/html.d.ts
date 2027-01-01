/**
 * Formats a diff as one self-contained HTML page with no scripts and no external resources.
 * @param {import('./diff.js').Diff} diff
 * @param {{ oldName?: string, newName?: string, context?: number }} [options]
 */
export declare function formatHtml(diff: import('./diff.js').Diff, options?: {
    oldName?: string;
    newName?: string;
    context?: number;
}): string;
