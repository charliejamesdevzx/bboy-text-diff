import { createHash } from 'node:crypto';
import { highlightWords, toHunks } from './diff.js';
import { safeText } from './terminal.js';
import { hunkHeader } from './unified.js';

const STYLE = `
:root{color-scheme:light dark;--del:#ffebe9;--del-word:#ffb3ad;--ins:#dafbe1;--ins-word:#8fe3a3;--muted:#59636e;--line:#d1d9e0;--none:#f3f5f7}
@media (prefers-color-scheme:dark){:root{--del:#3c1618;--del-word:#8e2a2d;--ins:#12301c;--ins-word:#1f6b35;--muted:#9198a1;--line:#3d444d;--none:#1c2128}}
body{margin:1.5rem;font:14px/1.5 system-ui,sans-serif}
h1,h2{font-size:1.1rem;overflow-wrap:anywhere}h2{font-size:1rem;margin-top:2rem}li{overflow-wrap:anywhere}
table{border-collapse:collapse;width:100%;font:12px/1.5 ui-monospace,monospace}
td,th{padding:0 .5rem;vertical-align:top}
th{color:var(--muted);font-weight:600;text-align:left;white-space:nowrap}
.n{width:1%;text-align:right;color:var(--muted);user-select:none}
.s{width:1%;user-select:none}
.t{white-space:pre-wrap;overflow-wrap:anywhere;tab-size:4}
.h td{color:var(--muted);border-top:1px solid var(--line);padding:.4rem .5rem}
.delete{background:var(--del)}.insert{background:var(--ins)}
del,ins{text-decoration:none}del{background:var(--del-word)}ins{background:var(--ins-word)}
.e{color:var(--muted)}
.w{table-layout:fixed}.w .n{width:5.5rem}.w .n:nth-child(3){border-left:1px solid var(--line)}.none{background:var(--none)}
`;

// Only this exact style sheet may apply. Nothing may load, run or be submitted.
const POLICY = [
  "default-src 'none'",
  `style-src 'sha256-${createHash('sha256').update(STYLE).digest('base64')}'`,
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

// Screen readers announce these with each cell, which tells the two line numbers apart.
const HEAD = `<thead>
<tr><th scope="col">Old line</th><th scope="col">New line</th><th scope="col">Change</th><th scope="col">Text</th></tr>
</thead>`;

const WIDE_HEAD = `<thead>
<tr><th scope="col" class="n">Old line</th><th scope="col">Old text</th><th scope="col" class="n">New line</th><th scope="col">New text</th></tr>
</thead>`;

const SIGNS = { equal: ' ', delete: '-', insert: '+' };

/** @type {Record<string, string>} */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** @param {string} text */
const escapeHtml = (text) => safeText(text).replace(/[&<>"']/g, (char) => ENTITIES[char] ?? '');

/** @typedef {import('./diff.js').DiffLine} DiffLine */
/** @typedef {Map<DiffLine, import('./diff.js').Segment[]>} Highlights */

/** @param {DiffLine} line @param {Highlights} words */
function lineText(line, words) {
  const tag = line.type === 'delete' ? 'del' : 'ins';
  const body = (words.get(line) ?? [{ text: line.text, changed: false }])
    .map(({ text, changed }) =>
      changed ? `<${tag}>${escapeHtml(text)}</${tag}>` : escapeHtml(text),
    )
    .join('');
  return body + (line.newline ? '' : ' <span class="e">(no newline at end of file)</span>');
}

/** One row for each line. @param {DiffLine[]} lines @param {Highlights} words */
const narrowRows = (lines, words) =>
  lines.map(
    (line) =>
      `<tr class="${line.type}"><td class="n">${line.oldLine ?? ''}</td><td class="n">${line.newLine ?? ''}</td>` +
      `<td class="s">${SIGNS[line.type]}</td><td class="t">${lineText(line, words)}</td></tr>`,
  );

/**
 * One row for each pair of lines, with the old text on the left. Removed and added lines are
 * paired in order, as the word highlights are.
 * @param {DiffLine[]} lines
 * @param {Highlights} words
 */
function wideRows(lines, words) {
  /** @param {DiffLine | undefined} line @param {number | undefined} number */
  const half = (line, number) => {
    if (!line) return '<td class="n none"></td><td class="t none"></td>';
    const changed = line.type !== 'equal';
    const kind = changed ? ` ${line.type}` : '';
    const sign = changed ? ` ${SIGNS[line.type]}` : '';
    return `<td class="n${kind}">${number}${sign}</td><td class="t${kind}">${lineText(line, words)}</td>`;
  };
  /** @type {string[]} */
  const rows = [];
  for (let index = 0; index < lines.length; ) {
    const start = index;
    while (lines[index]?.type === 'delete') index++;
    const middle = index;
    while (lines[index]?.type === 'insert') index++;
    const [removed, added] = [lines.slice(start, middle), lines.slice(middle, index)];
    for (let i = 0; i < Math.max(removed.length, added.length); i++) {
      const [before, after] = [removed[i], added[i]];
      rows.push(`<tr>${half(before, before?.oldLine)}${half(after, after?.newLine)}</tr>`);
    }
    const same = lines[index];
    if (same?.type === 'equal') {
      rows.push(`<tr>${half(same, same.oldLine)}${half(same, same.newLine)}</tr>`);
      index++;
    }
  }
  return rows;
}

/**
 * @param {import('./diff.js').Diff} diff
 * @param {{ context?: number, sideBySide?: boolean }} options
 * @returns {string} '' when nothing changed
 */
function table(diff, { context, sideBySide = false }) {
  const rows = toHunks(diff.lines, context).flatMap((hunk) => [
    `<tr class="h"><td colspan="4">${hunkHeader(hunk)}</td></tr>`,
    ...(sideBySide ? wideRows : narrowRows)(hunk.lines, highlightWords(hunk.lines, diff.options)),
  ]);
  if (rows.length === 0) return '';
  const start = sideBySide ? `<table class="w">\n${WIDE_HEAD}` : `<table>\n${HEAD}`;
  return `${start}\n<tbody>\n${rows.join('\n')}\n</tbody>\n</table>`;
}

/**
 * @param {import('./folders.js').FolderDiff} result
 * @param {{ context?: number, sideBySide?: boolean }} options
 */
function fileSections({ files }, options) {
  const links = files.map(
    ({ path, status }, i) =>
      `<li><a href="#file-${i + 1}">${escapeHtml(path)}</a> <span class="e">(${status})</span></li>`,
  );
  const sections = files.map(({ path, status, diff }, i) => {
    const heading = `<h2 id="file-${i + 1}">${escapeHtml(path)} <span class="e">(${status})</span></h2>`;
    const body = diff
      ? table(diff, options) || '<p>The file is empty.</p>'
      : '<p>Not compared as text.</p>';
    return `${heading}\n${body}`;
  });
  return files.length > 0 ? `<ul>\n${links.join('\n')}\n</ul>\n${sections.join('\n')}` : '';
}

/**
 * Formats a diff as one self-contained HTML page with no scripts and no external resources.
 * @param {import('./diff.js').Diff | import('./folders.js').FolderDiff} diff
 * @param {object} [options]
 * @param {string} [options.oldName]
 * @param {string} [options.newName]
 * @param {number} [options.context]
 * @param {boolean} [options.sideBySide] old text on the left and new text on the right
 */
export function formatHtml(diff, options = {}) {
  const { oldName = 'old', newName = 'new' } = options;
  const title = `${escapeHtml(oldName)} → ${escapeHtml(newName)}`;
  const body = 'files' in diff ? fileSections(diff, options) : table(diff, options);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${POLICY}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>${STYLE}</style>
</head>
<body>
<h1>${title}</h1>
${body || '<p>No differences.</p>'}
</body>
</html>
`;
}
