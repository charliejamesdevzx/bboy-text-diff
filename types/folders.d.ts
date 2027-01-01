export type FileChange = {
    /**
     * below the compared folders, always with forward slashes
     */
    path: string;
    status: 'added' | 'deleted' | 'modified';
    executable: boolean;
    /**
     * absent when the contents cannot be compared as
     * text: binary files, text that is not UTF-8 or is over the limit, links and devices
     */
    diff?: import('./diff.js').Diff;
};
export type FolderDiff = {
    changed: boolean;
    files: FileChange[];
};
export type FolderOptions = import('./diff.js').DiffOptions & {
    exclude?: string[];
};
export type Entry = {
    path: string;
    type: 'file' | 'link' | 'other';
};
/**
 * @typedef {object} FileChange
 * @property {string} path below the compared folders, always with forward slashes
 * @property {'added' | 'deleted' | 'modified'} status
 * @property {boolean} executable
 * @property {import('./diff.js').Diff} [diff] absent when the contents cannot be compared as
 *   text: binary files, text that is not UTF-8 or is over the limit, links and devices
 *
 * @typedef {{ changed: boolean, files: FileChange[] }} FolderDiff only files that differ
 * @typedef {import('./diff.js').DiffOptions & { exclude?: string[] }} FolderOptions
 * @typedef {{ path: string, type: 'file' | 'link' | 'other' }} Entry
 */
/** @param {Uint8Array} bytes @returns {string | undefined} undefined for anything but UTF-8 text */
export declare function decodeText(bytes: Uint8Array): string | undefined;
/**
 * Compares two folders and everything below them. Empty folders and permissions are not compared.
 * @param {string} oldPath
 * @param {string} newPath
 * @param {FolderOptions} [options]
 * @returns {FolderDiff}
 */
export declare function compareFolders(oldPath: string, newPath: string, options?: FolderOptions): FolderDiff;
