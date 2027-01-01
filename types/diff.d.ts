/** Largest text accepted on either side, in characters. */
export declare const MAX_INPUT_LENGTH = 50000000;
/** Longer lines are compared as a whole, without word highlights. */
export declare const MAX_WORD_LINE_LENGTH = 10000;
export type DiffOptions = {
    /**
     * 'change' treats every run of
     * whitespace as one space and ignores it at line ends. 'all' ignores all whitespace.
     */
    ignoreWhitespace?: 'none' | 'change' | 'all';
    ignoreCase?: boolean;
    /**
     * treat CRLF and LF as equal
     */
    ignoreLineEndings?: boolean;
    maxLength?: number;
    /**
     * cap on comparison steps, after which the diff may be longer
     * than necessary but is still correct
     */
    maxWork?: number;
};
export type DiffLine = {
    type: 'equal' | 'delete' | 'insert';
    /**
     * without the final newline. Equal lines carry the old text.
     */
    text: string;
    /**
     * false only for a last line that lacks a newline
     */
    newline: boolean;
    /**
     * 1-based
     */
    oldLine?: number;
    /**
     * 1-based
     */
    newLine?: number;
};
export type Diff = {
    changed: boolean;
    lines: DiffLine[];
    options: DiffOptions;
};
export type Segment = {
    text: string;
    changed: boolean;
};
export type Hunk = {
    oldStart: number;
    oldCount: number;
    newStart: number;
    newCount: number;
    lines: DiffLine[];
};
/**
 * Compares two texts line by line.
 * @param {string} oldText
 * @param {string} newText
 * @param {DiffOptions} [options]
 * @returns {Diff}
 */
export declare function diff(oldText: string, newText: string, options?: DiffOptions): Diff;
/**
 * Groups changes with their surrounding lines.
 * @param {DiffLine[]} lines
 * @param {number} [context] unchanged lines to keep around each change
 * @returns {Hunk[]}
 */
export declare function toHunks(lines: DiffLine[], context?: number): Hunk[];
/**
 * Finds the changed words inside replaced lines. The first removed line of a block is paired
 * with the first added one, and so on. Pairs with little in common get no highlights, because
 * marking nearly everything helps nobody.
 * @param {DiffLine[]} lines
 * @param {DiffOptions} [options]
 * @returns {Map<DiffLine, Segment[]>} only lines that have highlights
 */
export declare function highlightWords(lines: DiffLine[], options?: DiffOptions): Map<DiffLine, Segment[]>;
