# Changelog

## v2.8.0

### Changed
- **The cipher set, names and categories are cyphers.news' (NetVoid, 2026-11-29).** All 183 of her ciphers plus our Novena
  and Angelic Gematria (185). Renamed: Alphanumeric Case
  Sensitive → Alphanumeric Satanic, Latin (Jewish) → Jewish, Latin Ordinal/Reduction (Jewish …) → Latin Ordinal/Reduction,
  the Bacon family → Archaic Ordinal/Reverse/Reduction/R Reverse/Standard/R Standard, Elizabethan Alphanumeric → Archaic
  Alphanumeric, Reverse Satanic → Satanic Reverse, Enneagonal → Nonagonal, Chaldean (Cheiro) and its duplicate Cheiro
  Numerology → Chaldean; our 34-character Arabic trio gives way to her 35-character Arabic / Arabic Ordinal / Arabic Reduction
  (+ Arabic Full / Arabic Reduced). Categories: Base-4, CCRU, CCRU Extra, Gematria, Reverse, Alphanumeric, Archaic, Extra,
  Illuminati, Latin, Maths, Thelemic, Alchemology, Experimental, Polygonal, Languages, Hebrew, Greek.
- **The Cyphers menu is ordered in code** (her ordering block): category rank, alphabetical inside the grab-bag categories,
  pins (AQ, Synx, Standard, Based Atlanteanism, BA Denovated lead CCRU; Single Reduction, KV/SKV Exception, Capitals Added
  lead Gematria), re-applied after every settings restore; dividers between the groups. `config.js` may override the
  three lists (`cipherCategoryOrder`, `alphabeticalCategories`, `pinnedCiphers` — see `config.default.js`).
- **Saved settings keep up with new builds** (her built-in snapshot + `mergeBuiltinCiphers`): a visitor's saved cipher
  list is topped up with ciphers shipped since it was saved, renamed copies are settled by their letter values (a leftover
  duplicate is dropped), untouched built-ins adopt the shipped category. Before this, a visitor who had pressed Save never
  saw a new cipher until Reset.
- **Wheel ciphers** (her Cryptography set: Alfabeto Carbonaro, AQ Astrology, Cryptographic AQ, English Trigon, Franz Bardon,
  Heximal AQ, Illuminati Novice Wheel, Rydumy): a cipher whose values are strings substitutes symbols instead of adding —
  "hello world" in Alfabeto Carbonaro is `EVNNB XBZNI`. Multi-letter units ("ch", "qu") are matched longest-first. The
  strip shows the symbols in a wrapping cell, the breakdown shows the substituted phrase instead of a letter grid, the
  cipher chart draws one column per unit, a number query gives a wheel cipher nothing, and an imported wheel value is
  sanitised at the import door. Wheel ciphers have no database column.
- **Derived ciphers show their working.** Based Atlanteanism (Standard minus Alphanumeric Qabbala) and its Denovated
  form (the same, over 9) carry a `derivation`; their breakdown box shows the arithmetic — (133 - 97) = 36, or
  ((133 - 97) = 36) / 9 = 4 — in place of
  the letter grid, verified against the real total (it falls back to the grid if the identity does not hold), and
  ((0 - 0) = 0) / 9 = 0 with an empty box.
- The cipher constructor gains `derivation` and `ignoreDigits`; exports write the 12-argument form
  (`null` for the derivation), imports accept 7–12 arguments, so settings files travel between this calculator and
  cyphers.news. A `db.json` built before a rename still serves the renamed cipher (the column is found under its former name).
- `tools/generate_db_json.py` / `all_ciphers.py`: a text-only parser for the 12-argument definitions (wheel ciphers skipped);
  the lite set follows the renames (Jewish, Archaic Ordinal, Chaldean, Alphanumeric Satanic).

### Database
- **234,768 entries** (was 229,943): the v2.5.1 trim (Phase A — consensus junk dropped, legacy acronym casing restored, NetVoid's
  v2 review folded in; live on cypher.hyperdope.com since 2026-09) now ships here too, plus 17 of NetVoid's August 2026 additions
  (A Simulated World, Beast Gematria Decoder, Beast Pulse Idioms, COVID Vaccine Kill Switch, Follow Your Path, Grand Theft Auto 6,
  GTA VI Leaked Gameplay, Imaginary Numbers, Leaked On Purpose, Lemurian Atlantis, Masonic Jesuits, MK Ultra Slave, One Eye Symbol,
  Secret Gematria Code Breaker, The Esoteric Books, Thelema Babalon, Xeno-Lutheranism). `db.txt` stays sorted case-insensitively.
- **`db.json` has 135 columns** (was 82): every cipher whose table maps a–z, under the new names. ~129 MB raw / ~52 MB gzipped at
  this entry count; `db_lite.json` keeps 17 columns (the Curated set, renamed). Both are attached to the release.

### Upgrading
Replace `calc/`, `index.html`, `tools/`, `config.default.js` and `db.txt`; take the new `db.json` + `db_lite.json` from the
release (or rebuild them: `python3 tools/generate_db_json.py db.txt db.json`) and bump `databaseVersion` in your `config.js`. In
your `config.js`, rename any of the ciphers above in
`defaultEnabledCiphers` / `recommendedCiphers` / `customCategories`, and list `defaultEnabledCiphers` in the computed menu
order (Base-4 first, then CCRU, then Alphanumeric …). An older `db.json` keeps working meanwhile (renamed columns are found
under their former names), but only the new one has the 53 added columns.

## v2.7.0

### Changed
- **One codebase with the production site: the page runs under a strict Content-Security-Policy.** `index.html`
  carries `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'">`.
  There is no inline script and no `on*=` handler left on the page or in the injected menus: the new `calc/boot.js`
  (loaded last) does the page bootstrap (loader fade, logo, progressive database loading) and wires every control —
  the input row by `addEventListener`, the menus through one delegated dispatcher that runs only whitelisted action
  names carried in `data-click` / `data-input` / `data-change` (+ `data-args`, a JSON array). A new control = the
  `data-*` attribute AND its name in `ALLOWED` in `boot.js`. A server may send the same policy as a header
  (`docs/hosting.md`).
- **`?q=<phrase>` deep links.** A link with `?q=` loads the phrase into the box with its live values and PAUSES before
  Enter (nothing is saved or matched until you press it); a compute mirrors the phrase into `?q=` (`replaceState`, no
  history entry); emptying the box clears it. The phrase box caps at 500 characters.
- **Masthead and parent brand from config.** `logoWordmark` / `logoDescriptor` (display-only masthead text) and
  `parentBrand` (`{ url, imgUrl, alt, width, height }`: a small mark top-left linking a parent site, built with DOM
  calls, never markup) — see `config.default.js`. Empty = the logo shows `siteName` alone and no mark.
- `tools/handlers.py` converts handler syntax both ways (`check` / `to-data` / `to-inline` / `whitelist`) for
  exchanging code with trees that still use inline handlers; `tools/ci/e2e.cjs`, the browser regression suite,
  now ships in this tree; `docs/hosting.md` covers servers, gzip, the CSP as a header and the caveats.
- README counts refreshed (97 ciphers, 82 English-applicable columns, 229,943 entries).

### Upgrading
Replace `index.html`, `calc/`, `tools/` and `config.default.js`; keep your `config.js` (nothing to add unless you
want the masthead or parent-brand options). If you added your own inline handlers or a `<script>` snippet, convert
them (`python3 tools/handlers.py to-data <file>`) or extend the policy — see `docs/hosting.md`.

## v2.6.3

### Security
- **Config strings are escaped at render (`escHtml`).** The About menu wrote the `aboutLinks` text and URLs and
  the `credits` names, URLs and roles into the page as HTML, the logo wrote `siteName` letter by letter as HTML,
  and the notification box wrote `welcomeMessage` / `loadedMessage` as HTML. All of them now render as literal
  text, and an About button opens its URL through `openAboutLink()` instead of an inline `window.open` string.
  `config.js` is the site operator's own file, so this closes a hardening gap rather than an exposure to
  visitors. No database or settings changes.

## v2.6.2

### Added
- **A selected cipher drives the number query.** The enabled-ciphers table now has one selected cipher,
  shown pressed in its own colour. It is the word-breakdown cipher (a click on a cipher name selects it, as
  before) and it is where a number query matches: type `74` to find database phrases with that value in the
  selected cipher; `74 47` matches the selected cipher and the next enabled one (numbers past the last
  cipher wrap to the top of the table). Before, numbers always went to the first enabled cipher. An open
  number query follows a new selection in place.
- **The enabled-ciphers table previews a number query.** While the phrase box holds a number, each
  cipher shows the number the query will match in it (the selected cipher first) or a dash, instead of
  the cipher value of the digits, which is not what Enter matches.
- **Click a value to query it.** A click on a value in the enabled-ciphers table puts that number in the
  phrase box as a number query, matched in the selected cipher (the clicked cipher is not selected); with
  auto-match on, the matches open at once. Number properties moved to a right-click on the number
  (Shift held: the additional set) and a long press on touch devices.
- **Click a match to list it.** A plain click on a phrase in the query table adds it to the history table,
  as Enter would, while the matches stay open and the phrase box keeps what it holds: find matches and add the
  ones you like to the list while scrolling. Listed matches are ticked. Ctrl + click still loads the phrase
  into the phrase box as well.
- **The selected cipher is part of the settings.** *Save*/*Load* and *Export Settings (JS)*/*Import File*
  carry the selected cipher (`breakCipher` in `calcOptions`), so a returning visitor finds their cipher pressed.
  A saved name that is not an enabled cipher falls back to the first enabled one. `config.js` gains
  `defaultSelectedCipher` (empty = the first enabled cipher): the cipher pressed on first load and after
  *Reset* then *Load*; a saved selection wins over it.
- The phrase box carries a placeholder ("a word or phrase, or a number to find matches"); the quick guide
  describes the number query, the preview and the clicks.

### Fixed
- **The stored defaults follow the configured default loadout.** The calculator keeps a snapshot of
  its default settings in localStorage (what *Load* restores when nothing was saved). It was written
  once and never refreshed, so a site that changed `defaultEnabledCiphers` in `config.js` kept
  restoring the old loadout for a returning visitor who pressed *Reset* then *Load*. The snapshot is
  now rewritten on every fresh-start load, restoring the defaults re-applies the configured loadout,
  and *Load* with nothing stored (right after a *Reset* that cleared localStorage) is a no-op instead
  of a console error. Saved selections are untouched.

### Changed
- **Lite db gains Based Atlanteanism** (`LITE_CIPHERS` in `tools/generate_db_json.py`): the
  first-paint set is the 16 Curated ciphers plus Based Atlanteanism, so a site that lists it in
  `defaultEnabledCiphers` matches instantly. `db_lite.json` is regenerated (Release assets rebuilt);
  bump `databaseVersion` in your `config.js` when you rebuild the db.
- **Alphanumeric Case Sensitive now comes before Synx** in `ciphers.js` (the Alphanumeric family reads
  Alphanumeric Qabbala, Alphanumeric Case Sensitive, Synx). The enabled-ciphers table and the number
  query follow `ciphers.js` order, so a loadout that lists both shows them in that order. Ciphers are
  matched to db.json columns by name, so an existing db.json keeps working; saved settings keep their
  own cipher order until *Reset*.

## v2.6.1

### Security
- **Date Calculator labels are escaped (`escHtml`).** The From/to description fields were written
  into the page as HTML when the date menu redrew and around *Print Date Durations*; they now render
  as literal text, completing the v2.6.0 escaping pass. No database or settings changes.

## v2.6.0

### Security
- **Import no longer uses `eval()`.** Imported cipher files and the localStorage settings copy are
  parsed and shape-checked (`parseCipherArgs` / `cipherFromExport`); option names are whitelisted and
  values must be JSON scalars. Previously a crafted cipher/settings file could execute arbitrary code
  on import. Export format is unchanged for booleans/numbers.
- **All user-supplied text is escaped at render (`escHtml`).** Typed phrases, `[...]` comments,
  imported history/matches/date file content, and cipher names now render as literal text instead of
  HTML, across the history and matches tables, the character breakdown and chart, the cipher menu and
  value tables, and the encoding menu. Prevents cross-site scripting from a crafted phrase, a shared
  import file, or a cipher named with markup. (The cipher-*file* export keeps the raw name so the
  export/import round-trip is unaffected.)
- Added `SECURITY.md` (how to report issues privately).

### Added
- **Based Atlanteanism** and **Based Atlanteanism Denovated** (Alphanumeric category), from NetVoid's
  cyphers.news: Standard − Alphanumeric Qabbala with digits counting 0, and the same divided by 9.
  Values verified against the derivation. Disabled by default; db.json gains two columns.
- **Refresh matches on cipher toggle** — enabling/disabling a cipher while the matches box is open
  updates it in place, no re-submit.

### Fixed
- `manifest.json` icons pointed at a non-existent `calc-logo-36.png`; now 32/48.
- Query button centering.

> Upgrading: `databaseVersion` is bumped so browsers refetch the wider `db.json`. The trim-Phase-A
> database (234,751 entries) is a separate future release; this one keeps the v2.5 database content.

## v2.5 — NetVoid 2026 Manual Review Merge & Calibrated Junk Filter

### Added
- **+13,855 entries from NetVoid's 2026 manual curation pass** — modern political/conspiracy
  phrases, historical event references, pop culture, esoteric concepts, tech/AI. Sourced from
  `CYPHERS_CLEANED_DDB_2026.txt` which she's manually reviewing (A–R complete, S–Z in
  progress). These are her truly-new additions since her 2023 starting db (14,520 total),
  filtered through our calibrated junk rubric.
- **`tools/classify_candidates.py`** — new calibrated junk-rubric tool. Permissive on modern
  proper nouns, brand names, acronyms (NASA/MAGA/COVID/AI/...), historical-event references,
  and event-phrases with digits (`BLM 2020`, `COVID-19 Policy`, `Election Trump 2024`). Drops
  only shared-consensus junk: pure foreign-script, single-letter pairs, keyboard-mash
  patterns, bare spelled-numbers (no `[N]` annotation), repeated-word patterns, pure-date
  constructions with year, long sentences with very low dictionary density. Drop rate on
  NetVoid's 13,861 truly-new additions: 0.04% (6 entries). Reusable — takes any wordlist,
  emits keep/drop decisions to JSONL or a plain keep-list. Designed for ecosystem reciprocity
  so any merge in either direction stays clean.

### Fixed
- **`tools/normalize_caps.py` no longer mangles modern acronyms via dict-fallthrough.** The
  old all-caps-multi-letter rule fell through to Title Case when the lowercase form was in
  `/usr/share/dict/words` (web2 / Webster's 2nd, 1934), but web2 includes obscure
  historical/Latin/scientific terms that overlap with modern acronyms: `maga`, `covid`, `la`,
  `ai`, `id`, `us`, `it`, `ice` were all silently in the dict and being treated as "shouted
  dict words" to title-case. Rule simplified to: all-caps multi-letter token → **always
  preserve**. Trust the input. 462 acronyms preserved correctly in the NetVoid merge. The
  trade-off — genuinely shouted normal words like `A BIG WIN FOR US` stay all-caps instead of
  becoming Title Case — is rare in curated db entries and clearly the lesser evil.

### Changed
- Database: **216,088 → 229,943 entries** (+6.4%). `db.json` ~74.8 MB raw / ~32.0 MB gz.
  `db_lite.json` ~18.4 MB raw / ~7.4 MB gz. Lite paint still ~2s. `databaseVersion` 3 → 4.

## v2.4 — Highlight-Mode Decouple Toggle & Settings Persistence

### Added
- **Highlight-mode toggle (▼)** next to the highlight box, styled like the ⚡ auto-match
  button (dim/lit on/off). Decouples the history-table highlight semantics from the
  Cross/Same query match mode:
  - Dim (default) = "any matches" — light every cell whose value you typed (cross-style)
  - Lit (toggled) = "same column matches only" — light only values that repeat within a
    cipher column (same-cipher-pairing)
  - The Cross/Same checkboxes in the options panel now affect only the query/modal +
    export (as the names suggest); the history-table highlight has its own switch.
- **Settings persistence** for two opt flags that weren't round-tripping through
  `localStorage`:
  - `optHltSameCipher` (the new toggle) — added to `calcOptionsArr`
  - `autoMatchEnabled` (the ⚡ button state) — was the lone outlier among the opt flags;
    every other one persisted but this one re-read the device-aware default each page
    load. Now persists; the device-aware default still applies for *first* visit per
    device, then the user's choice sticks.
- **Cmd+click on macOS** for the "add value to highlight box" power-user gesture. macOS
  hard-routes Ctrl+click to a `contextmenu` event (firing the right-click hideValue
  toggle instead of the Ctrl+click branch), so the existing gesture was unreachable for
  Mac users. The click handler now accepts `e.metaKey` alongside `ctrlIsPressed`.

### Notes
- Plain left-click on a history value still triggers the cross-table blink sweep
  regardless of the new toggle — that's the quick "where else does this number appear?"
  gesture and predates the match-mode flags. The new toggle governs persistent highlight
  semantics (typing into the box, Cmd/Ctrl+click); the ephemeral blink stays mode-free.
- No database changes — the `db.json` / `db_lite.json` Release assets from v2.3 are still
  valid; v2.4 ships no new assets.

## v2.3 — Proper-Case Normalization & +6,421 Common Words

### Changed
- **Database normalized to Proper Case** — every word's first letter capitalized, while
  preserving acronyms (NASA), Roman numerals (XXXIII), and mixed-case brands (iPhone).
  ~60% of entries re-cased for consistent skimming. Only the 5 **case-sensitive** ciphers
  (Alphanumeric Case Sensitive, Capitals Added/Mixed, Reverse Caps Added/Mixed) change value;
  every other cipher lowercases input first, so their values are unaffected.

### Added
- **+6,421 common English words** filled in from the original Gematro 20K wordlist (short /
  no-vowel fragments dropped). **209,667 → 216,088 entries.**

### Tools
- `tools/normalize_caps.py` — the smart Proper-Case pass: dictionary-aware acronym detection,
  strict Roman-numeral + mixed-case preservation, digit/`[bracket]` passthrough. Reusable on
  any Gematro `db.txt`.

## v2.2 — Progressive Loading, Curated Default Loadout & 11 New Ciphers

### Added
- **Progressive database loading**: a small `db_lite.json` (the default cipher set) loads
  first for a ~2s first paint with immediate matching, then the full `db.json` streams in and
  swaps in the background — the full cipher set no longer gates first-paint time.
- **11 new ciphers** ported from Alektryon's fork (AGPLv3, attributed): the polygonal family
  (Pentagonal, Hexagonal, Heptagonal, Octagonal, Enneagonal, Decagonal), English Qabalah 31,
  Mars Kamea Gematria, Angelic Gematria, and Bacon Standard / Bacon R Standard — **now 95
  ciphers (80 English-applicable)**.
- **Configurable default loadout** — `config.js` `defaultEnabledCiphers` sets which ciphers
  are on at first load (and on "reset to defaults"); empty/omitted = the classic 4.
- **Built-in "Alphanumeric" category** grouping the alphanumeric family (Alphanumeric Qabbala,
  Synx, Alphanumeric Case Sensitive, Alphanumeric Primes/Trigonal/Squares/Halves).
- **"Base" preset** button (the classic 4) in the Cyphers menu.
- **Keyboard navigation** for the results modal (desktop): ↑/↓ page, ←/→ minimize/restore;
  typing snaps focus back to the phrase box.
- **db cache-busting** — `config.js` `databaseVersion` appends `?v=N` to the db fetch so an
  updated database isn't served stale from browser cache.

### Changed
- **Default match mode is now "Same Cipher Match"** (was "Cross Cipher Match") — tighter, more
  relevant results, especially with a larger default loadout.
- Cipher menu/grid order: the base four lead.

### Fixed
- Breakdown viewer defaulted to the stale name "English Ordinal" (renamed in v2.1) and opened
  on the wrong cipher — now defaults to "Ordinal".

### Tools
- `tools/generate_db_json.py` emits `db_lite.json` (the lite subset) alongside `db.json`.

## v2.1 — Database Restoration & Bug Fixes

### Added
- Database grown from ~145,800 to **209,667 curated entries**:
  - Specialty databases: Liber AL verses, Latin words, Roman numerals, spelled-out
    numbers/digits, and Illuminati/esoteric terms (~34k).
  - Restoration of ~20k entries that an earlier over-aggressive cleanup had removed,
    concentrated in the alphabet "ends" (A, B, C, X, Y, Z) plus O/U/T/I.
  - Recovery of ~7.7k Thelemic/Hermetic terms (Liber AL, CCRU/Numogram, Rosicrucian,
    Crowley mottos).

### Fixed
- **Case-sensitivity bug** (precomputed `db.json`): Capitals Added, Capitals Mixed,
  Reverse Caps Added/Mixed, and Alphanumeric Case Sensitive returned incorrect values
  for capitalized input. The cipher engine now respects the per-cipher case-sensitive flag.
- **Bracket-annotation bug**: entries with `[N]` display annotations (Roman numerals,
  number words) over-counted the bracketed digits in digit-aware ciphers (Alphanumeric
  Qabbala, Synx, Alphanumeric Primes, etc.). Annotations are now stripped before scoring,
  matching the live engine.
- **Match ordering**: the database is now alphabetically sorted, so newly added entries
  surface correctly in same-value match lists (previously appended entries were buried).

### Changed
- **Cipher names** (display only — values unchanged):
  - `Latin` → `Latin (Jewish)`, `Latin Ordinal` → `Latin Ordinal (Jewish Ord.)`,
    `Latin Reduction` → `Latin Reduction (Jewish Red.)`
  - `Alphanumeric Satanic` → `Alphanumeric Case Sensitive`
- **UI**: selecting/copying text from a result cell no longer minimizes the modal.

### Tools
- Added `tools/generate_db_json.py` (+ `tools/all_ciphers.py`) to rebuild the precomputed
  `db.json` from `db.txt`. See README.
