import assert from 'node:assert/strict';

/**
 * Seeded generator (mulberry32), so failures can be repeated.
 * @param {number} seed
 * @returns {(limit: number) => number} whole numbers from 0 up to but not including limit
 */
export function random(seed) {
  let state = seed;
  return (limit) => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * limit);
  };
}

/**
 * A strict patch applier that shares no code with the library. It reads only the patch text and
 * checks every header count and every context and removed line.
 * @param {string} oldText
 * @param {string} patch
 */
export function applyPatch(oldText, patch) {
  if (patch === '') return oldText;
  const source = oldText.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const lines = patch.split('\n');
  assert.equal(lines.pop(), '', 'patch ends with a newline');
  assert.match(lines[0] ?? '', /^--- /);
  assert.match(lines[1] ?? '', /^\+\+\+ /);
  let at = 2;
  let position = 0;
  let output = '';
  let produced = 0;
  while (at < lines.length) {
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@$/.exec(lines[at++] ?? '');
    assert.ok(header, 'hunk header');
    let oldLeft = Number(header[2] ?? 1);
    let newLeft = Number(header[4] ?? 1);
    const oldStart = Number(header[1]) - (oldLeft === 0 ? 0 : 1);
    assert.ok(oldStart >= position, 'hunks are in order');
    while (position < oldStart) {
      output += source[position++];
      produced++;
    }
    assert.equal(produced, Number(header[3]) - (newLeft === 0 ? 0 : 1), 'new start');
    while (oldLeft > 0 || newLeft > 0) {
      const line = lines[at++] ?? '';
      const bare = lines[at]?.startsWith('\\') ?? false;
      if (bare) at++;
      const text = line.slice(1) + (bare ? '' : '\n');
      assert.match(line, /^[ +-]/);
      if (line[0] !== '+') {
        assert.equal(source[position++], text, 'old line matches');
        oldLeft--;
      }
      if (line[0] !== '-') {
        output += text;
        produced++;
        newLeft--;
      }
    }
    assert.equal(oldLeft + newLeft, 0, 'hunk counts');
  }
  return output + source.slice(position).join('');
}
