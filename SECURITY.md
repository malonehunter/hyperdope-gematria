# Security Policy

## Reporting a vulnerability

Please report security issues **privately**, not as a public issue or pull request.

- Preferred: open a private [GitHub Security Advisory](../../security/advisories/new) on this repo.
- Or email **hyperdopeofficial@protonmail.com** with the details and, if possible, a minimal
  reproduction.

We aim to acknowledge reports within a few days. This is a small, volunteer-maintained project, so
please allow reasonable time for a fix before any public disclosure. Fixes ship in the next release;
we'll credit reporters who want it.

## Scope

This is a **client-side** calculator: static HTML, CSS, and JavaScript with no backend and no
accounts. It runs entirely in the visitor's browser. The most relevant issue class is therefore
**cross-site scripting (XSS)** — untrusted text (a typed phrase, an imported cipher/settings/history
file, or a custom cipher name) reaching the DOM as markup. All user-supplied text is escaped at
render (`escHtml`), so are the operator's own `config.js` strings (v2.6.3), and cipher/settings imports are
parsed as data, never `eval`'d. Since v2.7.0 the page also runs under a strict Content-Security-Policy
(no inline script), which turns a missed sink into a console violation instead of code running.

In scope: XSS and injection in the calculator code; unsafe handling of imported files; anything that
lets one file or link run code in a user's browser at this origin.

Out of scope: how a given operator deploys or hosts a copy (serve only the built page, not the repo
`.git`/tooling); third-party CDNs; issues requiring a already-compromised browser or machine.

## Deploying safely

The page ships with a strict Content-Security-Policy as a `<meta http-equiv>` tag in `index.html`
(`script-src 'self'`, no `'unsafe-inline'`). It holds because the page carries no inline script and no
`on*=` handlers: `calc/boot.js` wires every control, and the injected menus use `data-click` /
`data-input` / `data-change` action names that must be on the whitelist (`ALLOWED`) in `boot.js`. Keep it
that way — a pasted-in `<script>` (analytics, a widget) is refused until its host is added to `script-src`,
and bookmarklets do not run on the page. A server can send the same policy as a response header, which also
allows `frame-ancestors`; `docs/hosting.md` has the nginx / Apache / Caddy lines. Serve the **page files
only**: never expose the repository's `.git` directory or `tools/` from your web root.

## Supported versions

Security fixes are made against the latest release on `master`.
