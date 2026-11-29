# Hosting the calculator yourself

The calculator is static files: HTML, CSS, JavaScript, fonts, and the database files. No server code, no
accounts, no build step for the page itself. Anything that serves a directory over `http(s)` works.

## 1. Get the files

```bash
git clone https://github.com/malonehunter/hyperdope-gematria.git
cd hyperdope-gematria
cp config.default.js config.js        # your branding, defaults, links — gitignored
```

Then either download `db.json` and `db_lite.json` from the
[latest release](https://github.com/malonehunter/hyperdope-gematria/releases/latest) and put them next to
`index.html`, or rebuild them: `python3 tools/generate_db_json.py db.txt db.json`. Without them the calculator
still runs, in live mode on `db.txt` (slower matching).

## 2. Pick a server

Any of these serves the directory as is. The one thing worth configuring is **compression**: `db.json` is
about 80 MB raw and 33 MB gzipped, `db_lite.json` 20 MB raw and under 8 MB gzipped.

| Server | Compression | CSP as a header (optional, see §4) |
|---|---|---|
| **GitHub Pages** | automatic | not possible (the `<meta>` in `index.html` applies) |
| **nginx** | `gzip on; gzip_types application/json application/javascript text/css text/plain;` | `add_header Content-Security-Policy "…" always;` |
| **Apache** | the shipped `.htaccess` (`mod_deflate`) | `Header always set Content-Security-Policy "…"` (`mod_headers`; a commented block is in `.htaccess`) |
| **Caddy** | `encode gzip` | `header Content-Security-Policy "…"` |
| **Python dev server** | none | not possible (fine for local testing) |

Do not open `index.html` from `file://`: the database is fetched over HTTP.

**Image or directory?** Serve the directory. A container image is an operations choice, not a requirement, and it
does not change anything about the page or its security policy. If you build one, copy only the files the browser
fetches (`index.html`, `manifest.json`, `config.js`, `db*.json`, `db.txt`, `calc/`, `lib/`, `font/`, `res/`) — never
the repository's `.git`, `tools/` or docs.

## 3. Content-Security-Policy

`index.html` ships this policy as a `<meta http-equiv="Content-Security-Policy">` tag, so it is enforced on every
host, including ones that cannot set headers:

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:;
font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'
```

It holds because the page has **no inline script and no `on*=` handler attributes**: `calc/boot.js` (loaded last)
wires every control, and the menus the calculator injects carry `data-click` / `data-input` / `data-change` action
names that `boot.js` dispatches only when they are on its whitelist (`ALLOWED`). `img-src` allows `data:`/`blob:`
for the screenshot feature. Fonts and libraries are local files.

What this means for you:

- **Paste-in snippets break.** An analytics or widget `<script>` added to `index.html` is refused until you add its
  host to `script-src` (and `connect-src` if it talks home). Edit the `content` of the meta tag; keep the header form,
  if you use one, identical.
- **Bookmarklets do not run on the page.** Userscript extensions are unaffected.
- **A parent-brand image must be same-origin** (`config.js` → `parentBrand.imgUrl` is a path on your site), because
  `img-src` is `'self'`.
- **Adding your own control** = give it a `data-click="yourFunction"` (plus `data-args="[…]"`, a JSON array) and add
  `yourFunction` to `ALLOWED` in `calc/boot.js`. A name missing from the whitelist does nothing and logs a console
  warning. `python3 tools/handlers.py check index.html calc/*.js` lists any inline handler you left behind;
  `to-data` converts the simple ones.

## 4. The policy as a response header (optional)

A header form of the same policy adds `frame-ancestors 'none'`, which a `<meta>` cannot carry (it stops the page being
framed by other sites). Use exactly the policy above plus `; frame-ancestors 'none'`. Both forms may be present at
once: the browser enforces both. The production site (`cypher.hyperdope.com`) sends the header from its own static
server and ships the same `index.html` as this repository.

## 5. Check it

Open the page, open the browser console: no CSP violation messages, the menus open, a word returns values, a
number returns matches once the loading indicator stops. With Playwright available, `tools/ci/e2e.cjs` runs the
full regression suite against any URL: `E2E_URL=http://127.0.0.1:8000 EXPECT_NO_INLINE=1 node tools/ci/e2e.cjs`
(see `tools/README.md`).
