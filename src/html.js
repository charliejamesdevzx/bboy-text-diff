import { createHash } from 'node:crypto';
import { highlightWords, toHunks } from './diff.js';
import { safeText } from './terminal.js';
import { hunkHeader } from './unified.js';

const STYLE = `
:root{color-scheme:light dark;--del:#ffebe9;--del-word:#ffb3ad;--ins:#dafbe1;--ins-word:#8fe3a3;--muted:#59636e;--line:#d1d9e0}
@media (prefers-color-scheme:dark){:root{--del:#3c1618;--del-word:#8e2a2d;--ins:#12301c;--ins-word:#1f6b35;--muted:#9198a1;--line:#3d444d}}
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

/** @type {Record<string, string>} */
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** @param {string} text */
const escapeHtml = (text) => safeText(text).replace(/[&<>"']/g, (char) => ENTITIES[char] ?? '');

/**
 * @param {import('./diff.js').Diff} diff
 * @param {number} [context]
 * @returns {string} '' when nothing changed
 */
function table(diff, context) {
  const signs = { equal: ' ', delete: '-', insert: '+' };
  const rows = [];
  for (const hunk of toHunks(diff.lines, context)) {
    rows.push(`<tr class="h"><td colspan="4">${hunkHeader(hunk)}</td></tr>`);
    const words = highlightWords(hunk.lines, diff.options);
    for (const line of hunk.lines) {
      const tag = line.type === 'delete' ? 'del' : 'ins';
      const body = (words.get(line) ?? [{ text: line.text, changed: false }])
        .map(({ text, changed }) =>
          changed ? `<${tag}>${escapeHtml(text)}</${tag}>` : escapeHtml(text),
        )
        .join('');
      const note = line.newline ? '' : ' <span class="e">(no newline at end of file)</span>';
      rows.push(
        `<tr class="${line.type}"><td class="n">${line.oldLine ?? ''}</td><td class="n">${line.newLine ?? ''}</td>` +
          `<td class="s">${signs[line.type]}</td><td class="t">${body}${note}</td></tr>`,
      );
    }
  }
  return rows.length > 0 ? `<table>\n${HEAD}\n<tbody>\n${rows.join('\n')}\n</tbody>\n</table>` : '';
}

/** @param {import('./folders.js').FolderDiff} result @param {number} [context] */
function fileSections({ files }, context) {
  const links = files.map(
    ({ path, status }, i) =>
      `<li><a href="#file-${i + 1}">${escapeHtml(path)}</a> <span class="e">(${status})</span></li>`,
  );
  const sections = files.map(({ path, status, diff }, i) => {
    const heading = `<h2 id="file-${i + 1}">${escapeHtml(path)} <span class="e">(${status})</span></h2>`;
    const body = diff
      ? table(diff, context) || '<p>The file is empty.</p>'
      : '<p>Not compared as text.</p>';
    return `${heading}\n${body}`;
  });
  return files.length > 0 ? `<ul>\n${links.join('\n')}\n</ul>\n${sections.join('\n')}` : '';
}

/**
 * Formats a diff as one self-contained HTML page with no scripts and no external resources.
 * @param {import('./diff.js').Diff | import('./folders.js').FolderDiff} diff
 * @param {{ oldName?: string, newName?: string, context?: number, sideBySide?: boolean }} [options]
 */
export function formatHtml(diff, options = {}) {
  const { oldName = 'old', newName = 'new', context } = options;
  const title = `${escapeHtml(oldName)} → ${escapeHtml(newName)}`;
  const body = 'files' in diff ? fileSections(diff, context) : table(diff, context);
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
