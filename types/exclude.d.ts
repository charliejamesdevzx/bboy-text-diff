/**
 * Prepares exclusion patterns. `*` and `?` stay within one name and `**` crosses folders. A
 * pattern with a slash before its end starts at the top folder, and any other pattern matches a
 * name at every level. A slash at the end limits it to folders.
 * @param {string[]} patterns
 * @returns {(path: string[], isFolder: boolean) => boolean}
 */
export declare function excluder(patterns: string[]): (path: string[], isFolder: boolean) => boolean;
