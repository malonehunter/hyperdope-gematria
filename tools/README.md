# Tools

## Rebuilding the precomputed database (`db.json`)

The calculator works out of the box in **live mode** — it loads `db.txt` (one phrase per
line) and computes cipher values on the fly. For **instant matching** (~100ms vs 2–5s per
query), it can instead load a precomputed `db.json` containing all 135 Latin-alphabet cipher values per entry (wheel ciphers and other scripts have no column).

`db.json` is a build artifact derived from `db.txt` + `calc/ciphers.js`. It is not committed
to the repo (it's large). Two ways to get it:

1. **Download** the prebuilt `db.json` from the latest
   [GitHub Release](https://github.com/malonehunter/hyperdope-gematria/releases/latest).
   Place it next to `index.html`.
2. **Regenerate** it yourself:

   ```sh
   python3 tools/generate_db_json.py db.txt db.json
   ```

   Requires Python 3. Reads cipher definitions from `calc/ciphers.js`, scores every entry in
   `db.txt` against all 135 Latin-alphabet ciphers, and writes `db.json` and `db_lite.json`.

The calculator auto-detects `db.json` (see `databaseMode` in `config.js`, default `"auto"`):
it tries `db.json` first and falls back to `db.txt` if absent.

## Handler syntax converter (`handlers.py`)

The page runs under a strict Content-Security-Policy, so the menus carry `data-click` / `data-input` /
`data-change` action names (dispatched by `calc/boot.js`) instead of inline `onclick=` handlers. To exchange
code with a tree that still uses inline handlers (the 2023 engine):

```sh
python3 tools/handlers.py check index.html calc/*.js        # any inline on*= left? (exit 1 if so)
python3 tools/handlers.py to-data   calc/*.js -o /tmp/out   # inline  → data-*  (one-call handlers; the rest reported)
python3 tools/handlers.py to-inline calc/*.js -o /tmp/out   # data-*  → inline  (for a patch to such a tree)
python3 tools/handlers.py whitelist calc/*.js               # the action names in use (for ALLOWED in boot.js)
```

## Browser regression suite (`ci/e2e.cjs`)

Playwright + Chromium against any URL. Serve a copy of the tree with the release `db.json` + `db_lite.json`
and a `config.js` that sets `defaultEnabledCiphers` and `recommendedCiphers` (the suite checks the configured
loadout), then:

```sh
PLAYWRIGHT_DIR=/path/to/node_modules/playwright E2E_URL=http://127.0.0.1:8000 EXPECT_NO_INLINE=1 node tools/ci/e2e.cjs
```

`EXPECT_NO_INLINE=1` is the strict mode (0 inline handlers, the CSP refuses an injected inline script).

## Files
- `generate_db_json.py` — builds `db.json` + `db_lite.json` from a flat `db.txt`.
- `handlers.py` — inline `on*=` ↔ `data-*` handler syntax, both ways; `check` lists leftovers.
- `ci/e2e.cjs` — the browser regression suite (Playwright).
- `all_ciphers.py` — parses `calc/ciphers.js` and scores text against all English ciphers
  (used by the generator). Handles case-sensitive ciphers and strips `[...]` display
  annotations before scoring, matching the live engine.
