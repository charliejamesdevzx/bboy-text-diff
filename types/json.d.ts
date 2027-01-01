/**
 * Formats a diff as JSON for other programs. Parsing it gives every character exactly, and
 * characters that could upset a terminal or cannot be seen are written as escapes.
 *
 * Changed lines may have `words`: the start and end offsets in `text` of each changed part.
 * @param {import('./diff.js').Diff | import('./folders.js').FolderDiff} diff
 * @param {{ oldName?: string, newName?: string, context?: number }} [options]
 */
export declare function formatJson(diff: import('./diff.js').Diff | import('./folders.js').FolderDiff, options?: {
    oldName?: string;
    newName?: string;
    context?: number;
}): string;
