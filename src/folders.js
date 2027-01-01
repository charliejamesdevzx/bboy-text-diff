import {
  closeSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  readSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';
import { diff, MAX_INPUT_LENGTH } from './diff.js';
import { excluder } from './exclude.js';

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
export function decodeText(bytes) {
  if (bytes.includes(0)) return undefined;
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

/**
 * Lists everything below a folder except folders. Links are listed, not followed, so the walk
 * cannot leave the folder or go round in circles.
 * @param {string} root
 * @param {(path: string[], isFolder: boolean) => boolean} isExcluded
 */
function list(root, isExcluded) {
  /** @type {Map<string, Entry>} */
  const found = new Map();
  /** @type {string[][]} */
  const folders = [[]];
  for (let folder = folders.pop(); folder; folder = folders.pop()) {
    for (const entry of readdirSync(join(root, ...folder), { withFileTypes: true })) {
      const parts = [...folder, entry.name];
      if (isExcluded(parts, entry.isDirectory())) continue;
      if (entry.isDirectory()) folders.push(parts);
      else {
        const type = entry.isFile() ? 'file' : entry.isSymbolicLink() ? 'link' : 'other';
        found.set(parts.join('/'), { path: join(root, ...parts), type });
      }
    }
  }
  return found;
}

/** Compares piece by piece, so size does not matter. @param {string} a @param {string} b */
function sameBytes(a, b) {
  if (statSync(a).size !== statSync(b).size) return false;
  const [left, right] = [Buffer.alloc(65_536), Buffer.alloc(65_536)];
  const files = [openSync(a, 'r')];
  try {
    files.push(openSync(b, 'r'));
    const [one = 0, two = 0] = files;
    for (;;) {
      const count = readSync(one, left);
      // A read may stop short, so the other side is filled to the same length.
      let other = 0;
      while (other < count) {
        const more = readSync(two, right, other, count - other, null);
        if (more === 0) return false;
        other += more;
      }
      if (count === 0) return readSync(two, right) === 0;
      if (left.compare(right, 0, count, 0, count) !== 0) return false;
    }
  } finally {
    files.forEach(closeSync);
  }
}

/** @param {Entry} a @param {Entry} b */
function sameContent(a, b) {
  if (a.type !== b.type || a.type === 'other') return false;
  return a.type === 'link'
    ? readlinkSync(a.path) === readlinkSync(b.path)
    : sameBytes(a.path, b.path);
}

/**
 * Reads a file for comparison as text. A missing file counts as empty.
 * @param {Entry | undefined} entry
 * @param {number} maxLength
 */
function readEntry(entry, maxLength) {
  if (!entry) return '';
  // A character takes at least one byte, so a larger file can still be short enough.
  if (entry.type !== 'file' || statSync(entry.path).size > maxLength * 4) return undefined;
  const text = decodeText(readFileSync(entry.path));
  return text !== undefined && text.length <= maxLength ? text : undefined;
}

/**
 * Compares two folders and everything below them. Empty folders and permissions are not compared.
 * @param {string} oldPath
 * @param {string} newPath
 * @param {FolderOptions} [options]
 * @returns {FolderDiff}
 */
export function compareFolders(oldPath, newPath, options = {}) {
  const { exclude = [], ...diffOptions } = options;
  const maxLength = options.maxLength ?? MAX_INPUT_LENGTH;
  const isExcluded = excluder(exclude);
  const before = list(oldPath, isExcluded);
  const after = list(newPath, isExcluded);
  /** @type {FileChange[]} */
  const files = [];
  for (const path of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    const [a, b] = [before.get(path), after.get(path)];
    if (a && b && sameContent(a, b)) continue;
    const oldText = readEntry(a, maxLength);
    const newText = oldText === undefined ? undefined : readEntry(b, maxLength);
    /** @type {FileChange} */
    const change = { path, status: !a ? 'added' : !b ? 'deleted' : 'modified', executable: false };
    const entry = b ?? a;
    if (entry?.type === 'file') change.executable = (statSync(entry.path).mode & 0o100) !== 0;
    if (oldText !== undefined && newText !== undefined) {
      change.diff = diff(oldText, newText, diffOptions);
      // The bytes differ, but only in ways the caller ignores.
      if (change.status === 'modified' && !change.diff.changed) continue;
    }
    files.push(change);
  }
  return { changed: files.length > 0, files };
}
