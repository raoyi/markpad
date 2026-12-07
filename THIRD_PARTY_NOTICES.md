# Third-party notices

All runtime dependencies are vendored; the application makes no CDN requests.

| Library | Version | Purpose | License |
| --- | --- | --- | --- |
| [Marked](https://github.com/markedjs/marked) | 15.0.12 | GitHub-flavored Markdown parsing | MIT |
| [DOMPurify](https://github.com/cure53/DOMPurify) | 3.3.1 | HTML sanitization | Apache-2.0 OR MPL-2.0 |

Original license texts are included in `vendor/marked.LICENSE.md` and `vendor/dompurify.LICENSE.txt`.
Versioned distribution files are obtained from npm's jsDelivr mirror. See `vendor/checksums.json` for SHA-256 hashes of the included files.

Playwright is an optional development-only dependency (Apache-2.0), and is not loaded by the editor.
