/**
 * Matches a pattern in which some items stand for any number of items. It only ever returns to
 * the latest of those, so the time is at most the product of the two lengths.
 * @template P, T
 * @param {P[]} pattern
 * @param {T[]} items
 * @param {P} star
 * @param {(part: P, item: T) => boolean} same
 */
function matches(pattern, items, star, same) {
  let [p, i, lastStar, resume] = [0, 0, -1, 0];
  while (i < items.length) {
    const part = pattern[p];
    if (p < pattern.length && part === star) {
      lastStar = p++;
      resume = i;
    } else if (p < pattern.length && same(/** @type {P} */ (part), /** @type {T} */ (items[i]))) {
      p++;
      i++;
    } else if (lastStar >= 0) {
      p = lastStar + 1;
      i = ++resume;
    } else return false;
  }
  while (pattern[p] === star) p++;
  return p === pattern.length;
}

/** @param {string} pattern @param {string} name */
const matchesName = (pattern, name) =>
  matches([...pattern], [...name], '*', (part, char) => part === '?' || part === char);

/**
 * Prepares exclusion patterns. `*` and `?` stay within one name and `**` crosses folders. A
 * pattern with a slash before its end starts at the top folder, and any other pattern matches a
 * name at every level. A slash at the end limits it to folders.
 * @param {string[]} patterns
 * @returns {(path: string[], isFolder: boolean) => boolean}
 */
export function excluder(patterns) {
  const rules = patterns.map((pattern) => {
    const foldersOnly = pattern.endsWith('/');
    const body = foldersOnly ? pattern.slice(0, -1) : pattern;
    const parts = body.replace(/^\//, '').split('/');
    if (parts.includes('')) throw new RangeError(`Invalid exclusion pattern: "${pattern}"`);
    // `folder/**` is what the folder holds, not the folder.
    if (parts.length > 1 && parts.at(-1) === '**') parts.push('*');
    return { foldersOnly, parts, anchored: body.includes('/') };
  });
  return (path, isFolder) =>
    rules.some(
      ({ foldersOnly, parts, anchored }) =>
        (isFolder || !foldersOnly) &&
        matches(parts, anchored ? path : path.slice(-1), '**', matchesName),
    );
}
