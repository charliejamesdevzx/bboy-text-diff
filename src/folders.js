import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readdirSync,
  readlinkSync,
  readSync,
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

/**
 * Opens files once, so that every check is about the contents that are then read. A file that was
 * replaced by a link since it was listed is an error. Windows has no such flag.
 * @template T
 * @param {string[]} paths
 * @param {(...files: number[]) => T} use
 * @returns {T}
 */
function withFiles(paths, use) {
  /** @type {number[]} */
  const files = [];
  try {
    for (const path of paths) {
      files.push(openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0)));
    }
    return use(...files);
  } finally {
    files.forEach((file) => {
      closeSync(file);
    });
  }
}

/** Compares piece by piece, so size does not matter. @param {number} a @param {number} b */
function sameBytes(a, b) {
  if (fstatSync(a).size !== fstatSync(b).size) return false;
  const [left, right] = [Buffer.alloc(65_536), Buffer.alloc(65_536)];
  for (;;) {
    const count = readSync(a, left);
    // A read may stop short, so the other side is filled to the same length.
    let other = 0;
    while (other < count) {
      const more = readSync(b, right, other, count - other, null);
      if (more === 0) return false;
      other += more;
    }
    if (count === 0) return readSync(b, right) === 0;
    if (left.compare(right, 0, count, 0, count) !== 0) return false;
  }
}

/** @param {Entry} a @param {Entry} b */
function sameContent(a, b) {
  if (a.type !== b.type || a.type === 'other') return false;
  return a.type === 'link'
    ? readlinkSync(a.path) === readlinkSync(b.path)
    : withFiles([a.path, b.path], sameBytes);
}

/**
 * Stops at the limit whatever size the file claims to have, as it may still be growing.
 * @param {number} file
 * @param {number} limit
 * @returns {Uint8Array | undefined} undefined for a longer file
 */
function readUpTo(file, limit) {
  const chunks = [];
  for (let total = 0; total <= limit; ) {
    const chunk = Buffer.allocUnsafe(65_536);
    const count = readSync(file, chunk);
    if (count === 0) return Buffer.concat(chunks, total);
    chunks.push(chunk.subarray(0, count));
    total += count;
  }
  return undefined;
}

/**
 * Reads a file for comparison as text. A missing file counts as empty.
 * @param {Entry | undefined} entry
 * @param {number} maxLength
 * @returns {{ text?: string, executable: boolean }} no text when it cannot be compared as such
 */
function readEntry(entry, maxLength) {
  if (!entry) return { text: '', executable: false };
  if (entry.type !== 'file') return { executable: false };
  return withFiles([entry.path], (file = 0) => {
    const executable = (fstatSync(file).mode & 0o100) !== 0;
    // A character takes at least one byte, so a longer file can still be short enough.
    const bytes = readUpTo(file, maxLength * 4);
    const text = bytes && decodeText(bytes);
    return text === undefined || text.length > maxLength ? { executable } : { text, executable };
  });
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
  const oldFiles = list(oldPath, isExcluded);
  const newFiles = list(newPath, isExcluded);
  /** @type {FileChange[]} */
  const files = [];
  for (const path of [...new Set([...oldFiles.keys(), ...newFiles.keys()])].sort()) {
    const [a, b] = [oldFiles.get(path), newFiles.get(path)];
    if (a && b && sameContent(a, b)) continue;
    const before = readEntry(a, maxLength);
    const after = readEntry(b, maxLength);
    /** @type {FileChange} */
    const change = {
      path,
      status: !a ? 'added' : !b ? 'deleted' : 'modified',
      executable: (b ? after : before).executable,
    };
    if (before.text !== undefined && after.text !== undefined) {
      change.diff = diff(before.text, after.text, diffOptions);
      // The bytes differ, but only in ways the caller ignores.
      if (change.status === 'modified' && !change.diff.changed) continue;
    }
    files.push(change);
  }
  return { changed: files.length > 0, files };
}
