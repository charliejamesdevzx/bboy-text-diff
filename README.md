# bboy-text-diff

Compare two text files, or two folders of them, by line, from the command line or JavaScript. It writes patches for `patch` and `git apply`, coloured terminal output with the changed words marked, standalone HTML pages and JSON. Everything runs locally and there are no runtime dependencies.

## Install

Requires Node.js 22 or later.

```bash
npm install --global github:charliejamesdevzx/bboy-text-diff#v1.3.0
```

## Command line

```bash
bboy-text-diff old.yml new.yml
bboy-text-diff old.yml new.yml --html > diff.html
bboy-text-diff old.yml new.yml --html --side-by-side > sides.html
bboy-text-diff old.yml new.yml --label old.yml > change.patch
git apply change.patch
bboy-text-diff old-folder new-folder --exclude node_modules
```

The first command prints:

```text
--- old.yml
+++ new.yml
@@ -1,3 +1,4 @@
 server:
-  port: 8080
+  port: 9090
   host: localhost
+  tls: true
```

| Option                      | Meaning                                                              |
| --------------------------- | -------------------------------------------------------------------- |
| `-U, --context <n>`         | Unchanged lines around each change. The default is 3.                |
| `-b, --ignore-space-change` | Treat runs of whitespace as one space, and ignore them at line ends. |
| `-w, --ignore-all-space`    | Ignore all whitespace within lines.                                  |
| `-i, --ignore-case`         | Ignore upper and lower case.                                         |
| `--ignore-line-endings`     | Treat CRLF and LF as equal.                                          |
| `--exclude <pattern>`       | Skip matching files and folders. Can be repeated.                    |
| `--html`                    | Write a standalone HTML page.                                        |
| `--side-by-side`            | With `--html`, show old and new text next to each other.             |
| `--json`                    | Write JSON for other programs.                                       |
| `--color <when>`            | `auto` (default), `always` or `never`.                               |
| `--label <path>`            | Name the sides `a/<path>` and `b/<path>`, which `git apply` expects. |

Use `-` for one of the files to read standard input.

Exit codes are `0` for no differences, `1` for differences, and `2` for a usage or file error.

### Folders

Give two folders to compare everything below them. The output is one patch, which `git apply` can use to change, create and delete files:

```bash
bboy-text-diff old-folder new-folder --exclude .git --exclude '*.log' > change.patch
cd old-folder && git apply ../change.patch
```

Nothing is excluded unless you ask. Patterns are case-sensitive, and quotes keep your shell from expanding them:

| Pattern     | Skips                                               |
| ----------- | --------------------------------------------------- |
| `*.log`     | Files and folders with such a name, at every level. |
| `dist/`     | Folders called `dist`, at every level.              |
| `/dist`     | `dist` in the top folder only.                      |
| `docs/*.md` | Markdown files directly in the top `docs` folder.   |
| `docs/**`   | Everything inside the top `docs` folder.            |

`*` and `?` stay within one name. Other characters, such as `[`, stand for themselves.

- Binary files, text that is not UTF-8 and files over the size limit are compared byte by byte and only reported as different. `git apply` refuses a patch that reports one, rather than apply part of it.
- Links below the two folders are never followed. They are reported when they point to different places.
- Empty folders and changes of permissions are not reported.

### JSON output

`--json` writes one object, also when nothing changed. This prints the number of added and removed lines:

```bash
bboy-text-diff old.yml new.yml --json | jq '{added, removed}'
```

- `oldName`, `newName`, `changed`, `added` and `removed` describe the whole comparison.
- `hunks` lists each group of changes with `oldStart`, `oldCount`, `newStart`, `newCount` and `lines`.
- Each line has `type` (`equal`, `delete` or `insert`), `text`, `newline`, and `oldLine` or `newLine` or both.
- For folders, `files` takes the place of `hunks`. Each file has `path`, `status` (`added`, `deleted` or `modified`), `binary`, `added`, `removed` and `hunks`. `binary` is true for a file that was not compared as text.
- `words`, on a changed line, holds the `[start, end]` offsets in `text` of the changed words, counted in UTF-16 units as JavaScript does.

### Terminal and patch output

- When standard output is a pipe or file, the output is an exact patch.
- On a terminal, control characters from the files are shown as escapes such as `\x1b`, so a file cannot send commands to your terminal. The carriage returns of CRLF files appear as `\x0d`. Characters that cannot be seen, such as a byte order mark (`\ufeff`) or a zero-width space (`\u200b`), are shown too, so a change to one of them is visible. The HTML page does the same.
- With `auto`, colour is used only on a terminal and only when `NO_COLOR` is unset or empty. `--color always` overrides both, and its output is for reading, not for patching.

## Library

```js
import {
  compareFolders,
  diff,
  formatHtml,
  formatJson,
  formatTerminal,
  formatUnified,
} from 'bboy-text-diff';

const result = diff('a\nb\n', 'a\nc\n', { ignoreCase: true });
result.changed; // true
result.lines; // [{ type: 'equal', text: 'a', newline: true, oldLine: 1, newLine: 1 }, …]
formatUnified(result, { oldName: 'a/file', newName: 'b/file', context: 3 });
formatTerminal(result, { color: true });
formatHtml(result, { oldName: 'old', newName: 'new', sideBySide: true });
formatJson(result, { oldName: 'old', newName: 'new' });

const folders = compareFolders('old-folder', 'new-folder', { exclude: ['.git'] });
folders.files; // [{ path: 'src/app.js', status: 'modified', executable: false, diff: { … } }, …]
formatUnified(folders);
```

TypeScript declarations are included, with the types `Diff`, `DiffLine`, `DiffOptions`, `FileChange`, `FolderDiff`, `FolderOptions`, `Hunk` and `Segment`.

`highlightWords`, `toHunks` and `safeText` are exported too. `ignoreWhitespace` takes `'none'`, `'change'` or `'all'`.

## How it compares

Lines are compared with the linear-space algorithm from Eugene W. Myers, "An O(ND) Difference Algorithm and Its Variations" (1986), which finds a shortest edit.

Its cost grows with the number of differences, so work is capped. When very large and very different files reach the cap, the undecided parts are split at lines that occur exactly once on each side, and the gaps between those lines are shown as replaced. The diff may then be longer than necessary, and a part with no such lines is replaced as a whole, but applying it still gives the new text. The library accepts `maxWork` to change the cap.

## Limits and security

- Input is limited to 50 million characters per file. The library accepts `maxLength` to change this.
- When two files are compared they must be valid UTF-8 without NUL characters. Anything else is an error, because a patch made from it could be wrong.
- Only a line feed ends a line.
- With an ignore option, unchanged lines come from the old file. Applying the patch then gives the new text except for the differences you ignored.
- A missing final newline always counts as a difference.
- `git apply` needs `--unidiff-zero` for patches made with `--context 0`.
- Word highlights pair removed and added lines in order. They are left out for lines over 10,000 characters and for lines with little in common.
- HTML pages contain no scripts, load nothing, and carry a Content Security Policy that allows only their own style sheet. They do contain the text of your files, so take care when sharing them.

See [SECURITY.md](SECURITY.md) to report a vulnerability and [CONTRIBUTING.md](CONTRIBUTING.md) to contribute.

## License

[MIT](LICENSE)
