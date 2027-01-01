export declare const HIDDEN: RegExp;
/**
 * Makes text safe to print on a terminal by showing control characters other than tab, and
 * characters that reorder text or cannot be seen, as visible escapes.
 * @param {string} text
 */
export declare function safeText(text: string): string;
/**
 * Formats a diff for reading on a terminal. It looks like a unified diff, but control characters
 * are replaced, so do not use it as a patch.
 * @param {import('./diff.js').Diff | import('./folders.js').FolderDiff} diff
 * @param {{ oldName?: string, newName?: string, context?: number, color?: boolean }} [options]
 * @returns {string}
 */
export declare function formatTerminal(diff: import('./diff.js').Diff | import('./folders.js').FolderDiff, options?: {
    oldName?: string;
    newName?: string;
    context?: number;
    color?: boolean;
}): string;
