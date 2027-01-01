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
export declare const MAX_WORK = 100000000;
export type Marks = {
    removed: Uint8Array;
    added: Uint8Array;
};
export type Budget = {
    left: number;
};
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
export declare function compareSequences(a: Int32Array, b: Int32Array, budget?: Budget): Marks;
