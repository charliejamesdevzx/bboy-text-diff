/**
 * Compares two sequences of integers with the linear-space algorithm from Eugene W. Myers,
 * "An O(ND) Difference Algorithm and Its Variations" (1986).
 *
 * Running time grows with length times number of differences, so work is capped. When the cap
 * is reached, whatever is still undecided is split at values that occur exactly once on each
 * side, and the gaps between them are reported as replaced. The result is then possibly longer
 * than necessary, but still correct: a value is only ever kept when both sides hold it.
 */

/** Default cap on elementary steps. Reaching it takes a few seconds at most. */
export const MAX_WORK = 100_000_000;

/**
 * @typedef {{ removed: Uint8Array, added: Uint8Array }} Marks one flag per item. Unflagged items
 *   on the two sides are equal, in order.
 * @typedef {{ left: number }} Budget
 */

/**
 * @param {Int32Array} a
 * @param {Int32Array} b
 * @param {Budget} [budget] reduced by the work done, so several calls can share one
 * @returns {Marks}
 */
export function compareSequences(a, b, budget = { left: MAX_WORK }) {
  const removed = new Uint8Array(a.length);
  const added = new Uint8Array(b.length);
  const offset = a.length + b.length + 1;
  // Allocated on first use: most inputs are settled by their common start and end.
  /** @type {{ forward: Int32Array, backward: Int32Array } | undefined} */
  let reach;

  // An explicit stack of boxes, so depth never depends on the input.
  const boxes = [[0, a.length, 0, b.length]];
  for (let box = boxes.pop(); box; box = boxes.pop()) {
    let [aStart = 0, aEnd = 0, bStart = 0, bEnd = 0] = box;
    while (aStart < aEnd && bStart < bEnd && a[aStart] === b[bStart]) {
      aStart++;
      bStart++;
    }
    while (aStart < aEnd && bStart < bEnd && a[aEnd - 1] === b[bEnd - 1]) {
      aEnd--;
      bEnd--;
    }
    if (aStart === aEnd || bStart === bEnd) {
      removed.fill(1, aStart, aEnd);
      added.fill(1, bStart, bEnd);
      continue;
    }
    reach ??= { forward: new Int32Array(2 * offset + 1), backward: new Int32Array(2 * offset + 1) };
    const split = findMiddle(a, b, aStart, aEnd, bStart, bEnd, reach, offset, budget);
    if (split) {
      boxes.push([aStart, split.x, bStart, split.y], [split.x, aEnd, split.y, bEnd]);
      continue;
    }
    // Out of budget. Values that match uniquely become fixed points between the gaps.
    let x = aStart;
    let y = bStart;
    const fixed = uniqueMatches(a, b, aStart, aEnd, bStart, bEnd);
    fixed.push([aEnd, bEnd]);
    for (const [nextX, nextY] of fixed) {
      while (x < nextX && y < nextY && a[x] === b[y]) {
        x++;
        y++;
      }
      let endX = nextX;
      let endY = nextY;
      while (x < endX && y < endY && a[endX - 1] === b[endY - 1]) {
        endX--;
        endY--;
      }
      removed.fill(1, x, endX);
      added.fill(1, y, endY);
      // Starting the next gap on the match itself keeps it, as the two sides are equal there.
      x = nextX;
      y = nextY;
    }
  }
  return { removed, added };
}

/**
 * Finds a point on an optimal path through a box by searching from both corners at once.
 * The box must have no common first or last item, which guarantees a point strictly inside.
 * @param {Int32Array} a
 * @param {Int32Array} b
 * @param {number} aStart
 * @param {number} aEnd
 * @param {number} bStart
 * @param {number} bEnd
 * @param {{ forward: Int32Array, backward: Int32Array }} reach furthest x on each diagonal
 * @param {number} offset index of diagonal 0
 * @param {Budget} budget
 * @returns {{ x: number, y: number } | undefined} undefined when the budget runs out
 */
function findMiddle(a, b, aStart, aEnd, bStart, bEnd, reach, offset, budget) {
  const { forward, backward } = reach;
  const n = aEnd - aStart;
  const m = bEnd - bStart;
  const delta = n - m;
  const odd = delta % 2 !== 0;
  const limit = Math.ceil((n + m) / 2);
  forward[offset + 1] = 0;
  backward[offset + 1] = 0;
  // Diagonals that have run off the box need no more visits.
  let [fLow, fHigh, bLow, bHigh] = [0, 0, 0, 0];

  for (let d = 0; d <= limit; d++) {
    if (budget.left <= 0) return undefined;
    let work = 2 * d + 2;

    for (let k = -d + fLow; k <= d - fHigh; k += 2) {
      const below = /** @type {number} */ (forward[offset + k + 1]);
      const beside = /** @type {number} */ (forward[offset + k - 1]);
      let x = k === -d || (k !== d && beside < below) ? below : beside + 1;
      let y = x - k;
      const from = x;
      while (x < n && y < m && a[aStart + x] === b[bStart + y]) {
        x++;
        y++;
      }
      work += x - from;
      forward[offset + k] = x;
      if (x > n) fHigh += 2;
      else if (y > m) fLow += 2;
      else if (odd && Math.abs(delta - k) < d) {
        if (x + /** @type {number} */ (backward[offset + delta - k]) >= n) {
          budget.left -= work;
          return { x: aStart + x, y: bStart + y };
        }
      }
    }

    for (let k = -d + bLow; k <= d - bHigh; k += 2) {
      const below = /** @type {number} */ (backward[offset + k + 1]);
      const beside = /** @type {number} */ (backward[offset + k - 1]);
      let x = k === -d || (k !== d && beside < below) ? below : beside + 1;
      let y = x - k;
      const from = x;
      while (x < n && y < m && a[aEnd - x - 1] === b[bEnd - y - 1]) {
        x++;
        y++;
      }
      work += x - from;
      backward[offset + k] = x;
      if (x > n) bHigh += 2;
      else if (y > m) bLow += 2;
      else if (!odd && Math.abs(delta - k) <= d) {
        if (x + /** @type {number} */ (forward[offset + delta - k]) >= n) {
          budget.left -= work;
          return { x: aEnd - x, y: bEnd - y };
        }
      }
    }
    budget.left -= work;
  }
  throw new Error('Internal error: the searches did not meet');
}

/**
 * Pairs values that occur exactly once on each side, keeping the longest set that is in the
 * same order on both. Takes O(n log n) time.
 * @param {Int32Array} a
 * @param {Int32Array} b
 * @param {number} aStart
 * @param {number} aEnd
 * @param {number} bStart
 * @param {number} bEnd
 * @returns {[number, number][]}
 */
function uniqueMatches(a, b, aStart, aEnd, bStart, bEnd) {
  /** @param {Int32Array} items @param {number} start @param {number} end */
  const positions = (items, start, end) => {
    /** @type {Map<number, number>} -1 marks a repeated value */
    const found = new Map();
    for (let i = start; i < end; i++) {
      const value = /** @type {number} */ (items[i]);
      found.set(value, found.has(value) ? -1 : i);
    }
    return found;
  };
  const inB = positions(b, bStart, bEnd);
  /** @type {{ x: number, y: number, previous: number }[]} */
  const pairs = [];
  /** @type {number[]} index of the pair ending the best run of each length */
  const ends = [];
  for (const [value, x] of positions(a, aStart, aEnd)) {
    const y = inB.get(value) ?? -1;
    if (x < 0 || y < 0) continue;
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((pairs[ends[middle] ?? 0]?.y ?? 0) < y) low = middle + 1;
      else high = middle;
    }
    ends[low] = pairs.push({ x, y, previous: ends[low - 1] ?? -1 }) - 1;
  }
  /** @type {[number, number][]} */
  const run = [];
  for (let pair = pairs[ends.at(-1) ?? -1]; pair; pair = pairs[pair.previous]) {
    run.push([pair.x, pair.y]);
  }
  return run.reverse();
}
