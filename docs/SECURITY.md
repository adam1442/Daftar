# Security notes

- **No backend**: everything is local and there is no telemetry. The only network destination besides the app itself is
  `https://api.github.com`, used when the user connects GitHub sync (docs/SYNC.md). Diagnostics export is a local file.
- **CSP** (meta tag in `index.html`): `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self' https://api.github.com; object-src 'none'; base-uri 'none'; form-action 'none'`.
  `'unsafe-inline'` is needed because the default build is a single inlined file (ADR-0002) and the pre-paint bootstrap is inline. No `eval`/`new Function` anywhere. `worker-src blob:` serves the inlined search worker.
  For a host that serves the multi-file build (`DAFTAR_MULTI_FILE=1`): send the same policy as an HTTP header, hash the bootstrap script (`script-src 'self' 'sha256-<hash of the inline script>'`), keep `style-src 'unsafe-inline'` (Radix/floating-ui set inline positioning styles), and add `frame-ancestors 'none'` (cannot be set from a meta tag).
- **Pasted HTML** goes through DOMPurify (`transformPastedHTML`, `features/io/sanitizeHtml.ts`) before ProseMirror parses it.
- **Imported content** (`core/io/sanitize.ts`): link targets only http/https/mailto/tel; image `src` only http/https or an imported asset; bookmark URLs http/https; nesting depth capped at 64; raw HTML in Markdown is reduced to text (DOMPurify in the UI, regex fallback in core). SVG images are rejected (can carry script); only png/jpeg/gif/webp/avif assets are accepted.
- **Archives**: zip imports are limited to 512 MB expanded / 128 MB per file (zip-bomb guard).
- **Dependencies**: `npm audit --omit=dev` reports 0 vulnerabilities at the end of phase 5 (CI runs it at `--audit-level=high`).

## Attachments

- Any file type can be attached (25 MB per file). Only PNG, JPEG, GIF, WebP and AVIF become image blocks.
- HTML, SVG, XML and unknown types are never rendered, previewed or opened. Saving always uses
  `application/octet-stream`. Preview is an allow-list (audio, video; PDF opens in the browser viewer, web only),
  decided by the stored blob's type, not by document attributes.
- Legacy SVG *image blocks* are shown through a `data:` URL so they cannot be opened with the app's origin.
- Imported names are stripped of paths, control and bidi-override characters; MIME types are validated.
- A file dropped outside the editor is ignored, so the window never navigates to it.

## GitHub sync

- The token is kept unencrypted in a separate IndexedDB database (`daftar-sync-local`) on the device. It is not part
  of exports, backups, raw dumps or the notes repository, is never logged, and is sent only to `api.github.com`.
  Anyone with access to the device profile can read it: use a fine-grained token limited to one repository.
- Only private repositories are accepted; privacy is re-checked on every sync.
- Notes are stored **unencrypted** in the repository: whoever can read the repository can read them.
- Incoming pages are validated and their URLs sanitised like an import.

## Self-update (Windows portable, Android)
- The release check is anonymous (`api.github.com`); no token is sent.
- Release notes are reduced to plain text before rendering.
- Native code builds the download URL from a version number only, accepts HTTPS on GitHub hosts only, refuses
  downgrades, verifies SHA-256 and, on Windows, writes only a fixed list of application files (zip-slip rejected).
- Trust root is the GitHub release itself: whoever can publish a release can ship code. See docs/UPDATES.md.
