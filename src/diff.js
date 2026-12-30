import { compareSequences, MAX_WORK } from './myers.js';

/** Largest text accepted on either side, in characters. */
export const MAX_INPUT_LENGTH = 50_000_000;
/** Longer lines are compared as a whole, without word highlights. */
export const MAX_WORD_LINE_LENGTH = 10_000;

/**
 * @typedef {object} DiffOptions
 * @property {'none' | 'change' | 'all'} [ignoreWhitespace] 'change' treats every run of
 *   whitespace as one space and ignores it at line ends. 'all' ignores all whitespace.
 * @property {boolean} [ignoreCase]
 * @property {boolean} [ignoreLineEndings] treat CRLF and LF as equal
 * @property {number} [maxLength]
 * @property {number} [maxWork] cap on comparison steps, after which the diff may be longer
 *   than necessary but is still correct
 *
 * @typedef {object} DiffLine
 * @property {'equal' | 'delete' | 'insert'} type
 * @property {string} text without the final newline. Equal lines carry the old text.
 * @property {boolean} newline false only for a last line that lacks a newline
 * @property {number} [oldLine] 1-based
 * @property {number} [newLine] 1-based
 *
 * @typedef {{ changed: boolean, lines: DiffLine[], options: DiffOptions }} Diff
 * @typedef {{ text: string, changed: boolean }} Segment
 *
 * @typedef {object} Hunk
 * @property {number} oldStart
 * @property {number} oldCount
 * @property {number} newStart
 * @property {number} newCount
 * @property {DiffLine[]} lines
 */

/** Splits at line feeds only, so every other character stays in the text. @param {string} text */
function splitLines(text) {
  const lines = text.split('\n');
  const last = lines.pop() ?? '';
  const result = lines.map((line) => ({ text: line, newline: true }));
  if (last !== '') result.push({ text: last, newline: false });
  return result;
}

/** @param {string} text @param {DiffOptions} options */
function comparisonKey(text, options) {
  let key = text;
  if (options.ignoreLineEndings && key.endsWith('\r')) key = key.slice(0, -1);
  if (options.ignoreWhitespace === 'all') key = key.replace(/\s+/g, '');
  if (options.ignoreWhitespace === 'change') key = key.trimEnd().replace(/\s+/g, ' ');
  if (options.ignoreCase) key = key.toLowerCase();
  return key;
}

/**
 * Replaces each distinct key with a small integer, so comparing two items is cheap.
 * @param {string[]} oldKeys
 * @param {string[]} newKeys
 */
function toIntegers(oldKeys, newKeys) {
  /** @type {Map<string, number>} */
  const ids = new Map();
  /** @param {string} key */
  const id = (key) => {
    let value = ids.get(key);
    if (value === undefined) {
      value = ids.size;
      ids.set(key, value);
    }
    return value;
  };
  return { a: Int32Array.from(oldKeys, id), b: Int32Array.from(newKeys, id) };
}

/**
 * Compares two texts line by line.
 * @param {string} oldText
 * @param {string} newText
 * @param {DiffOptions} [options]
 * @returns {Diff}
 */
export function diff(oldText, newText, options = {}) {
  const { maxLength = MAX_INPUT_LENGTH, maxWork = MAX_WORK, ignoreWhitespace = 'none' } = options;
  if (typeof oldText !== 'string' || typeof newText !== 'string') {
    throw new TypeError('Both inputs must be strings');
  }
  if (oldText.length > maxLength || newText.length > maxLength) {
    throw new RangeError(`Input exceeds ${maxLength} characters`);
  }
  if (!['none', 'change', 'all'].includes(ignoreWhitespace)) {
    throw new RangeError('ignoreWhitespace must be "none", "change" or "all"');
  }
  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);
  // A missing final newline always counts as a difference.
  /** @param {{ text: string, newline: boolean }} line */
  const key = (line) => comparisonKey(line.text, options) + (line.newline ? '\n' : '');
  const { a, b } = toIntegers(oldLines.map(key), newLines.map(key));
  const { removed, added } = compareSequences(a, b, { left: maxWork });

  /** @type {DiffLine[]} */
  const lines = [];
  let changed = false;
  let i = 0;
  let j = 0;
  while (i < oldLines.length || j < newLines.length) {
    const oldLine = oldLines[i];
    const newLine = newLines[j];
    if (oldLine && removed[i]) {
      lines.push({ type: 'delete', ...oldLine, oldLine: ++i });
      changed = true;
    } else if (newLine && added[j]) {
      lines.push({ type: 'insert', ...newLine, newLine: ++j });
      changed = true;
    } else if (oldLine && newLine) {
      lines.push({ type: 'equal', ...oldLine, oldLine: ++i, newLine: ++j });
    } else {
      throw new Error('Internal error: the two sides are out of step');
    }
  }
  return { changed, lines, options };
}

/**
 * Groups changes with their surrounding lines.
 * @param {DiffLine[]} lines
 * @param {number} [context] unchanged lines to keep around each change
 * @returns {Hunk[]}
 */
export function toHunks(lines, context = 3) {
  if (!Number.isSafeInteger(context) || context < 0) {
    throw new RangeError('Context must be a whole number, 0 or more');
  }
  /** @type {{ from: number, to: number }[]} */
  const ranges = [];
  lines.forEach((line, index) => {
    if (line.type === 'equal') return;
    const from = Math.max(0, index - context);
    const to = Math.min(lines.length, index + context + 1);
    const last = ranges.at(-1);
    if (last && from <= last.to) last.to = to;
    else ranges.push({ from, to });
  });

  /** @type {Hunk[]} */
  const hunks = [];
  let index = 0;
  let oldSeen = 0;
  let newSeen = 0;
  for (const { from, to } of ranges) {
    // Everything between two ranges is unchanged, so both sides advance together.
    oldSeen += from - index;
    newSeen += from - index;
    const part = lines.slice(from, to);
    const oldCount = part.filter((line) => line.type !== 'insert').length;
    const newCount = part.filter((line) => line.type !== 'delete').length;
    hunks.push({
      // By convention an empty side names the line before it.
      oldStart: oldCount === 0 ? oldSeen : oldSeen + 1,
      oldCount,
      newStart: newCount === 0 ? newSeen : newSeen + 1,
      newCount,
      lines: part,
    });
    oldSeen += oldCount;
    newSeen += newCount;
    index = to;
  }
  return hunks;
}

/** Words, runs of whitespace, and single other characters. @param {string} text */
const splitWords = (text) => text.match(/[\p{L}\p{M}\p{N}_]+|\s+|[^\p{L}\p{M}\p{N}_\s]/gu) ?? [];

/** @param {string[]} words @param {Uint8Array} flags @returns {Segment[]} */
function toSegments(words, flags) {
  /** @type {Segment[]} */
  const segments = [];
  words.forEach((text, index) => {
    const changed = flags[index] === 1;
    const last = segments.at(-1);
    if (last?.changed === changed) last.text += text;
    else segments.push({ text, changed });
  });
  return segments;
}

/**
 * Finds the changed words inside replaced lines. The first removed line of a block is paired
 * with the first added one, and so on. Pairs with little in common get no highlights, because
 * marking nearly everything helps nobody.
 * @param {DiffLine[]} lines
 * @param {DiffOptions} [options]
 * @returns {Map<DiffLine, Segment[]>} only lines that have highlights
 */
export function highlightWords(lines, options = {}) {
  /** @type {Map<DiffLine, Segment[]>} */
  const result = new Map();
  const budget = { left: options.maxWork ?? MAX_WORK };

  /** @param {DiffLine} before @param {DiffLine} after */
  const pair = (before, after) => {
    if (Math.max(before.text.length, after.text.length) > MAX_WORD_LINE_LENGTH) return;
    const oldWords = splitWords(before.text);
    const newWords = splitWords(after.text);
    /** @param {string} word */
    const key = (word) => {
      const blank = word.trim() === '' && (options.ignoreWhitespace ?? 'none') !== 'none';
      return blank ? ' ' : comparisonKey(word, { ignoreCase: options.ignoreCase });
    };
    const { a, b } = toIntegers(oldWords.map(key), newWords.map(key));
    const { removed, added } = compareSequences(a, b, budget);
    /** @param {string[]} words @param {Uint8Array} [flags] */
    const size = (words, flags) =>
      words.reduce((sum, word, i) => sum + (flags?.[i] ? 0 : word.trim().length), 0);
    const shared = size(oldWords, removed);
    if (shared * 3 < Math.max(size(oldWords), size(newWords)) || shared === 0) return;
    result.set(before, toSegments(oldWords, removed));
    result.set(after, toSegments(newWords, added));
  };

  for (let index = 0; index < lines.length; ) {
    const start = index;
    while (lines[index]?.type === 'delete') index++;
    const middle = index;
    while (lines[index]?.type === 'insert') index++;
    const pairs = Math.min(middle - start, index - middle);
    for (let i = 0; i < pairs; i++) {
      const [before, after] = [lines[start + i], lines[middle + i]];
      if (before && after) pair(before, after);
    }
    if (index === start) index++;
  }
  return result;
}
