#!/usr/bin/env node
// tools/ci/e2e.cjs — the calculator's browser regression suite (Playwright/chromium).
//
// The net for the CSP-delegation refactor and every future change: it exercises the menus and
// handlers, tracks how many inline on*= handlers remain (goal 0), asserts the XSS sinks stay inert,
// and checks the served CSP. Run it before every deploy.
//
//   # serve a build first:
//   tools/build-site.sh . /tmp/site && CYPHER_ROOT=/tmp/site go run ./cmd/cypher-serve &
//   node tools/ci/e2e.cjs                       # against http://127.0.0.1:3009
//   E2E_URL=https://cypher.hyperdope.com node tools/ci/e2e.cjs
//   # the opensource tree: serve a copy with the release db files + a config.js that sets defaultEnabledCiphers /
//   # recommendedCiphers (python3 -m http.server), then E2E_URL=http://127.0.0.1:8000 EXPECT_NO_INLINE=1 node tools/ci/e2e.cjs
//
// Env:
//   E2E_URL             target (default http://127.0.0.1:3009)
//   PLAYWRIGHT_DIR      where the `playwright` package lives (default: the shared estate install)
//   EXPECT_NO_INLINE=1  make "0 inline on*= handlers remain" a HARD failure (set once the refactor
//                       is complete). Also enables the csp-block test (an injected inline handler
//                       must be refused by the CSP).
//
// Exit 0 = all hard checks passed; non-zero = a failure (details printed).
'use strict';
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');

const URL = process.env.E2E_URL || 'http://127.0.0.1:3009';
const STRICT = process.env.EXPECT_NO_INLINE === '1';
const PW_DIR = process.env.PLAYWRIGHT_DIR ||
  path.join(process.env.HOME, 'hyperdope/hyperdope-video/e2e/node_modules/playwright');

let chromium;
try { ({ chromium } = require(PW_DIR)); }
catch (e) { console.error('playwright not found at', PW_DIR, '(set PLAYWRIGHT_DIR)'); process.exit(2); }

const results = [];
const rec = (name, ok, detail) => { results.push({ name, ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const PAYLOAD = '<img src=x onerror="window.__xss=1">';

// A GET of the page body (for the <meta http-equiv> CSP form) without a browser.
function body(url) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, (res) => { let d = ''; res.setEncoding('utf8'); res.on('data', (c) => { d += c; }); res.on('end', () => resolve(d)); });
    req.on('error', reject); req.setTimeout(10000, () => req.destroy(new Error('timeout')));
  });
}
// A GET of the page headers (for the CSP header form) without a browser.
function head(url) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, (res) => { res.resume(); resolve(res.headers); });
    req.on('error', reject); req.setTimeout(10000, () => req.destroy(new Error('timeout')));
  });
}

(async () => {
  // --- CSP (no browser): a response header (cypher-serve, nginx/Apache/Caddy) or the <meta http-equiv> in index.html
  //     (any static host) — either is the policy the browser enforces; the meta cannot carry frame-ancestors ---
  try {
    const h = await head(URL + '/');
    const html = await body(URL + '/');
    const metaM = html.match(/<meta\s+http-equiv=["']Content-Security-Policy["']\s+content="([^"]*)"/i);
    const headerCsp = h['content-security-policy'] || '';
    const csp = headerCsp || (metaM ? metaM[1] : '');
    rec('csp: present (a response header or the <meta http-equiv> in index.html)', !!csp, csp ? ((headerCsp ? 'header' : 'meta') + (headerCsp && metaM ? ' + meta' : '')) : 'neither a CSP header nor a <meta http-equiv>');
    rec('csp: no unsafe-eval', !/unsafe-eval/.test(csp), csp);
    if (STRICT) rec('csp: script-src has no unsafe-inline', !/script-src[^;]*unsafe-inline/.test(csp), csp);
    else rec('csp: (info) script-src unsafe-inline present until refactor done', true, /unsafe-inline/.test(csp) ? 'present (expected pre-flip)' : 'ALREADY strict');
  } catch (e) { rec('csp: header fetch', false, String(e.message)); }

  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
  await pg.addInitScript(() => { window.__xss = 0; });
  const consoleErrs = [];
  pg.on('console', (m) => { if (m.type() === 'error') consoleErrs.push(m.text()); });
  pg.on('pageerror', (e) => consoleErrs.push('PAGEERROR ' + e.message));

  await pg.goto(URL + '/', { waitUntil: 'networkidle', timeout: 30000 });
  await pg.waitForFunction(() => typeof enabledCiphCount !== 'undefined', { timeout: 20000 }).catch(() => {});
  await pg.waitForTimeout(1200);

  // --- open every top menu so the injected markup exists in the DOM ---
  const menus = await pg.$$eval('.dropbtn', (b) => b.map((x) => x.textContent.trim()));
  for (let i = 0; i < menus.length; i++) {
    await pg.$$eval('.dropbtn', (btns, idx) => btns[idx] && btns[idx].click(), i).catch(() => {});
    await pg.waitForTimeout(120);
  }
  // also open the sub-menus that build their own controls
  for (const act of ['toggleColorControlsMenu', 'toggleEditCiphersMenu', 'toggleEncodingMenu', 'toggleDateCalcMenu']) {
    await pg.evaluate((a) => { try { window[a] && window[a](); } catch (e) {} }, act);
    await pg.waitForTimeout(120);
  }
  rec('load: no console errors after opening every menu', consoleErrs.length === 0, consoleErrs.slice(0, 3).join(' | '));

  // --- brand: the parent mark follows config.parentBrand (boot.js builds it): when configured it sits top-left,
  //     clear of the wordmark, links the configured url, and its asset is actually served (naturalWidth 0 = a 404 =
  //     the file fell out of build-site.sh's INCLUDE); when not configured there must be no #parentBrand at all ---
  const brand = await pg.evaluate(() => {
    const pb = (typeof CALC_CONFIG !== 'undefined' && CALC_CONFIG.parentBrand) || null;
    const a = document.querySelector('a#parentBrand'); // top-left of the page since 2026-09-28 (was inside #calcLogo)
    if (!pb || !pb.url || !pb.imgUrl) return { ok: !a, configured: false, why: a ? 'parentBrand is not configured but #parentBrand is in the DOM' : '' };
    const img = a && a.querySelector('img');
    const t = document.getElementById('logoText');
    if (!a || !img || !t) return { ok: false, configured: true, why: 'missing #parentBrand / img / #logoText' };
    const ab = a.getBoundingClientRect(), tb = t.getBoundingClientRect();
    const served = img.complete && img.naturalWidth > 0;
    // clear of the wordmark's TEXT (the #logoText block spans the full width; its letters are centred spans):
    // to the LEFT of the first letter (the header-row placement) or above the block
    const firstLetter = t.querySelector('.logoLetter');
    const lb = firstLetter ? firstLetter.getBoundingClientRect() : tb;
    const above = ab.right <= lb.left || ab.bottom <= tb.top;
    const small = ab.width > 0 && ab.width <= 160 && ab.height <= 40;
    let want = pb.url; try { want = new URL(pb.url, location.href).href; } catch (e) {}
    return { ok: a.href === want && served && above && small,
      href: a.href, want, natural: img.naturalWidth + 'x' + img.naturalHeight, box: Math.round(ab.width) + 'x' + Math.round(ab.height), above, mark: [Math.round(ab.left), Math.round(ab.top), Math.round(ab.right), Math.round(ab.bottom)], wordmark: [Math.round(tb.left), Math.round(tb.top), Math.round(tb.right), Math.round(tb.bottom)] };
  });
  rec('brand: the parent mark follows config.parentBrand — top-left of the wordmark, linking its url, asset served when configured; absent otherwise', brand.ok, JSON.stringify(brand));

  // --- structural: inline on*= handlers remaining (goal 0) ---
  const inline = await pg.evaluate(() => {
    const out = [];
    document.querySelectorAll('*').forEach((el) => {
      for (const at of el.attributes) if (/^on[a-z]+$/.test(at.name)) out.push(el.tagName.toLowerCase() + '[' + at.name + ']');
    });
    return out;
  });
  const inlineCount = inline.length;
  if (STRICT) rec('structural: 0 inline on*= handlers in the DOM', inlineCount === 0, inlineCount + ' remain: ' + [...new Set(inline)].slice(0, 6).join(', '));
  else rec(`structural: (progress) inline on*= handlers remaining = ${inlineCount}`, true, [...new Set(inline)].slice(0, 8).join(', '));

  // --- structural: every data-{click,input,change} action is in the ACTIONS whitelist ---
  const badActions = await pg.evaluate(() => {
    const A = window.__ACTIONS; // a Set of allowed names
    const bad = [];
    ['click', 'input', 'change'].forEach((ev) => {
      document.querySelectorAll('[data-' + ev + ']').forEach((el) => {
        const name = el.getAttribute('data-' + ev);
        const okName = A && (A.has ? A.has(name) : typeof A[name] === 'function');
        if (!okName || typeof window[name] !== 'function') bad.push(ev + ':' + name);
      });
    });
    return bad;
  });
  rec('structural: every data-action is whitelisted in ACTIONS', badActions.length === 0, badActions.join(', '));

  // --- functional: the converted preset buttons ---
  await pg.$$eval('.dropbtn', (b) => b[0] && b[0].click()); // Cyphers menu
  await pg.waitForTimeout(200);
  const preset = async (v) => { await pg.evaluate((val) => { const el = [...document.querySelectorAll('.ciphPresetBtn')].find((x) => x.value === val); el && el.click(); }, v); await pg.waitForTimeout(250); return pg.evaluate(() => enabledCiphCount); };
  const empty = await preset('Empty'), curated = await preset('Curated'), all = await preset('All'), base = await preset('Base');
  const curatedWant = await pg.evaluate(() => (typeof CALC_CONFIG !== 'undefined' && Array.isArray(CALC_CONFIG.recommendedCiphers)) ? CALC_CONFIG.recommendedCiphers.length : 0); // the Curated button = config.recommendedCiphers (17 on prod since 2026-11-07); no button when empty
  rec('functional: presets change the cipher set (Curated = config.recommendedCiphers)', empty === 0 && curated === curatedWant && base === 4 && all > 50, `Empty=${empty} Curated=${curated}/${curatedWant} All=${all} Base=${base}`);

  // --- defaults (owner 2026-11-07): the first-load cipher set is CALC_CONFIG.defaultEnabledCiphers and every
  //     name is in the lite db (so it matches at first paint); the localStorage defaults snapshot follows a
  //     config change: a saved selection still wins on load, Reset then Load restores the CURRENT defaults even
  //     when the stored snapshot predates them, and Load with nothing stored is a no-op, not a crash ---
  const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  const dErrs = [];
  const pD = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
  pD.on('pageerror', (e) => dErrs.push('PAGEERROR ' + e.message));
  const dbReady = (p) => p.waitForFunction(() => { const a = document.getElementById('autoMatchBtn'); return a && !a.classList.contains('hideValue'); }, { timeout: 30000 });
  await pD.goto(URL + '/', { waitUntil: 'networkidle', timeout: 30000 }); await dbReady(pD); await pD.waitForTimeout(500);
  const d0 = await pD.evaluate(async () => {
    const want = (typeof CALC_CONFIG !== 'undefined' && Array.isArray(CALC_CONFIG.defaultEnabledCiphers)) ? CALC_CONFIG.defaultEnabledCiphers : [];
    const lite = (await (await fetch(CALC_CONFIG.databaseLiteJsonUrl + '?v=' + CALC_CONFIG.databaseVersion)).json()).cipher_order;
    const curated = Array.isArray(CALC_CONFIG.recommendedCiphers) ? CALC_CONFIG.recommendedCiphers : [];
    return { want, on: cipherList.filter((c) => c.enabled).map((c) => c.cipherName), missingFromLite: want.concat(curated).filter((n) => lite.indexOf(n) === -1 && !(typeof formerCipherNames === 'function' && formerCipherNames(n).some((f) => lite.indexOf(f) > -1))), curatedHoldsEveryDefault: want.every((n) => curated.indexOf(n) > -1), snapshot: !!localStorage.getItem('defCalcSettings'), count: enabledCiphCount };
  });
  rec('defaults: first load enables exactly CALC_CONFIG.defaultEnabledCiphers; defaults + Curated all in the lite db; Curated holds every default; snapshot stored', d0.want.length > 0 && sameSet(d0.on, d0.want) && d0.count === d0.want.length && d0.missingFromLite.length === 0 && d0.curatedHoldsEveryDefault && d0.snapshot, JSON.stringify(d0));
  // the strip lists the loadout in the order config gives it: the strip renders in ciphers.js order, so config must
  // list the defaults in that order (the house row AQ, ACS, Synx, BA is the owner's order, 2026-11-08)
  const dOrder = await pD.evaluate(() => ({ want: CALC_CONFIG.defaultEnabledCiphers, strip: [...document.querySelectorAll('#enabledCiphTable .phraseGemCiphName')].map((c) => c.textContent) }));
  rec('defaults: the enabled-ciphers strip lists the default loadout in config order', dOrder.want.length > 0 && JSON.stringify(dOrder.strip) === JSON.stringify(dOrder.want), JSON.stringify(dOrder));
  // a stale snapshot (an older build's 4-cipher defaults, written straight into localStorage so the seeding does
  // not depend on how the build under test writes it) beside a saved selection: the saved selection wins on load;
  // Reset then Load restores the current defaults, not the stale snapshot
  await pD.evaluate(() => { enableBaseCiphers(); localStorage.setItem('defCalcSettings', exportCiphersDB(true)); enableAllEnglishCiphers(); saveCalcSettingsLocalStorage(); });
  await pD.reload({ waitUntil: 'networkidle', timeout: 30000 }); await dbReady(pD); await pD.waitForTimeout(500);
  const d1 = await pD.evaluate(() => {
    const saved = cipherList.filter((c) => c.enabled).map((c) => c.cipherName);
    clearCalcSettingsLocalStorage(); restoreCalcSettingsLocalStorage();
    return { savedCount: saved.length, afterReload: saved, afterResetLoad: cipherList.filter((c) => c.enabled).map((c) => c.cipherName), want: CALC_CONFIG.defaultEnabledCiphers };
  });
  rec('defaults: a saved selection wins on load; Reset then Load restores the current defaults over a stale snapshot', d1.savedCount > d1.want.length && !sameSet(d1.afterReload, d1.want) && sameSet(d1.afterResetLoad, d1.want), JSON.stringify({ savedCount: d1.savedCount, afterResetLoad: d1.afterResetLoad }));
  const d2 = await pD.evaluate(() => {
    const before = enabledCiphCount; let threw = null;
    clearCalcSettingsLocalStorage(); // nothing saved any more → this clears all of localStorage
    try { restoreCalcSettingsLocalStorage(); } catch (e) { threw = String(e.message); }
    return { before, after: enabledCiphCount, threw, stored: localStorage.getItem('defCalcSettings') };
  });
  rec('defaults: Load with nothing stored is a no-op, not a crash', d2.threw === null && d2.after === d2.before && d2.stored === null, JSON.stringify(d2));
  rec('defaults: no page errors', dErrs.length === 0, dErrs.slice(0, 3).join(' | '));

  // --- select (owner 2026-11-07): the enabled-ciphers table has ONE selected cipher (pressed) = the breakdown cipher =
  //     where a number query starts; the first enabled by default; a click on a name moves it; a number query goes to it
  //     (several numbers: one per cipher from it on, wrapping to the top) and the strip PREVIEWS that plan while the box
  //     holds a number (a dash where no number goes); a click on a value puts the number in the box and, with auto-match
  //     on, opens its matches in the selected cipher (the clicked cipher is NOT selected); number properties = right-click;
  //     disabling the selected cipher falls back to the first enabled one ---
  const sErrs = [];
  const pS = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
  pS.on('pageerror', (e) => sErrs.push('PAGEERROR ' + e.message));
  await pS.goto(URL + '/', { waitUntil: 'networkidle', timeout: 30000 }); await dbReady(pS); await pS.waitForTimeout(500);
  const selState = (p) => p.evaluate(() => {
    const cells = [...document.querySelectorAll('#enabledCiphTable .phraseGemCiphName')];
    const trs = [...document.querySelectorAll('#QueryTable tr')].filter((tr) => !tr.classList.contains('cH'));
    const en = cipherList.filter((c) => c.enabled).map((c) => c.cipherName);
    return {
      pressed: cells.filter((c) => c.classList.contains('selectedCipher')).map((c) => c.textContent),
      breakCipher, firstEnabled: en[0], enabled: en,
      // the selection expected on a fresh load: CALC_CONFIG.defaultSelectedCipher when it names an enabled cipher, else the first enabled
      cfgSel: (typeof CALC_CONFIG !== 'undefined' && typeof CALC_CONFIG.defaultSelectedCipher === 'string' && en.includes(CALC_CONFIG.defaultSelectedCipher)) ? CALC_CONFIG.defaultSelectedCipher : en[0],
      hdr: [...document.querySelectorAll('#QueryTable tr.cH td.hCVQ')].map((c) => c.textContent.trim()),
      rows: trs.map((tr) => [...tr.querySelectorAll('td.tCQ')].map((c) => c.textContent.trim())),
      phrases: trs.map((tr) => ((tr.querySelector('td.hPQ') || {}).textContent || '').trim()),
      box: document.getElementById('phraseBox').value, last: lastQueryPhrase,
      matches: ((document.querySelector('#queryArea .mPQ') || {}).textContent || '').trim().split('\n')[0],
      // the strip: cipher -> the number it shows (null = a dash, no number)
      strip: Object.fromEntries([...document.querySelectorAll('#enabledCiphTable td[data-cipher]')].map((td) => [td.dataset.cipher, td.querySelector('.numProp') ? td.querySelector('.numProp').textContent.trim() : null])),
      // the last query's own assignment: cipher -> number (or '-')
      plan: Object.fromEntries((typeof gemArrCiph === 'undefined' ? [] : gemArrCiph).map((ci, n) => [cipherList[ci].cipherName, String(gemArr[n])])),
      tooltip: !!document.querySelector('div.numPropTooltip'),
    };
  });
  const pressName = (p, name) => p.$$eval('#enabledCiphTable .phraseGemCiphName', (cells, n) => { const c = cells.find((x) => x.textContent === n); c && c.click(); }, name);
  const onlyThese = (m, names, blank) => Object.entries(m).filter(([c]) => !names.includes(c)).every(([, v]) => blank.includes(v)); // every other cipher shows no number
  const s0 = await selState(pS);
  rec('select: exactly one pressed cipher on load = the configured first-load selection (else the first enabled) = the breakdown cipher', s0.pressed.length === 1 && s0.pressed[0] === s0.cfgSel && s0.breakCipher === s0.cfgSel, JSON.stringify({ pressed: s0.pressed, cfgSel: s0.cfgSel, firstEnabled: s0.firstEnabled, breakCipher: s0.breakCipher }));
  const placeholder = await pS.evaluate(() => document.getElementById('phraseBox').getAttribute('placeholder') || '');
  rec('select: the phrase box placeholder names the number query', /number/i.test(placeholder) && /match/i.test(placeholder), placeholder);
  // the values of a phrase the db holds ("Hello" — the ?q= tests rely on it too) make the number queries deterministic;
  // only the two-number query asserts the phrase is on page one (its double hit ranks first; single-number hits tie by the hundreds).
  // Computed from the db's own Proper-Case spelling: a case-sensitive cipher in the loadout (Alphanumeric Case Sensitive
  // since 2026-11-08) values "hello" and "Hello" differently, and the db holds "Hello"
  const vals = await pS.evaluate(() => { const v = {}; cipherList.forEach((c) => { v[c.cipherName] = String(c.calcGematria('Hello')); }); return v; });
  // press Synx by clicking its name; a number in the box previews beside it (a dash beside every other cipher); the query matches in Synx
  await pS.fill('#phraseBox', 'hello'); await pS.waitForTimeout(300);
  await pressName(pS, 'Synx'); await pS.waitForTimeout(300);
  const s1 = await selState(pS);
  await pS.fill('#phraseBox', vals.Synx); await pS.waitForTimeout(300);
  const s1b = await selState(pS);
  rec('select: a number in the box previews beside the pressed cipher, a dash beside every other cipher', s1b.strip.Synx === vals.Synx && Object.keys(s1b.strip).length === s1b.enabled.length && onlyThese(s1b.strip, ['Synx'], [null]), JSON.stringify(s1b.strip));
  await pS.evaluate(() => queryDatabase()); await pS.waitForTimeout(800);
  const s2 = await selState(pS);
  const synxCol = s2.hdr.indexOf('Synx');
  rec('select: clicking a name presses it (breakdown follows, box untouched); a number query then matches in the pressed cipher', s1.pressed.length === 1 && s1.pressed[0] === 'Synx' && s1.breakCipher === 'Synx' && s1.box === 'hello' && synxCol > -1 && s2.rows.length > 0 && s2.rows[0][synxCol] === vals.Synx && /^\d/.test(s2.matches), JSON.stringify({ pressed: s1.pressed, box: s1.box, synxVal: vals.Synx, row0: s2.rows[0], hdr: s2.hdr, matches: s2.matches }));
  // two numbers: one per cipher from the pressed one on (Synx, then the next enabled cipher) — previewed the same way; hello's own pair finds hello
  const nextAfterSynx = await pS.evaluate(() => { const en = cipherList.filter((c) => c.enabled).map((c) => c.cipherName); return en[en.indexOf('Synx') + 1] || null; });
  await pS.fill('#phraseBox', vals.Synx + ' ' + vals[nextAfterSynx]); await pS.waitForTimeout(300);
  await pS.evaluate(() => queryDatabase()); await pS.waitForTimeout(800);
  const s3 = await selState(pS);
  const nextCol = s3.hdr.indexOf(nextAfterSynx);
  rec('select: several numbers take one cipher each from the pressed one on', nextAfterSynx !== null && nextCol > -1 && s3.rows.length > 0 && s3.rows[0][synxCol] === vals.Synx && s3.rows[0][nextCol] === vals[nextAfterSynx] && s3.phrases.map((x) => x.toLowerCase()).includes('hello'), JSON.stringify({ nextAfterSynx, pair: [vals.Synx, vals[nextAfterSynx]], row0: s3.rows[0] }));
  rec('select: two numbers preview one per cipher from the pressed one on', s3.strip.Synx === vals.Synx && s3.strip[nextAfterSynx] === vals[nextAfterSynx] && onlyThese(s3.strip, ['Synx', nextAfterSynx], [null]), JSON.stringify(s3.strip));
  // the plan wraps: press the LAST enabled cipher, two numbers -> the last cipher 999 and the FIRST enabled 52, in the strip and in the query alike
  const lastEnabled = s3.enabled[s3.enabled.length - 1];
  await pressName(pS, lastEnabled); await pS.waitForTimeout(300);
  await pS.fill('#phraseBox', '999 52'); await pS.waitForTimeout(300);
  await pS.evaluate(() => queryDatabase()); await pS.waitForTimeout(800);
  const s3w = await selState(pS);
  const wrapOk = (m, blank) => m[lastEnabled] === '999' && m[s3w.firstEnabled] === '52' && onlyThese(m, [lastEnabled, s3w.firstEnabled], blank);
  rec('select: numbers past the last cipher wrap to the top of the table, in the strip and in the query alike', s3w.pressed[0] === lastEnabled && wrapOk(s3w.strip, [null]) && wrapOk(s3w.plan, ['-']) && Object.keys(s3w.plan).length === s3w.enabled.length, JSON.stringify({ lastEnabled, strip: s3w.strip, plan: s3w.plan }));
  // a click on a NUMBER: it goes into the box (previewed beside the pressed cipher), the pressed cipher stays (the clicked one is
  // not selected) and auto-match (on by default on desktop) opens the matches for it in the pressed cipher; ?q= follows, as the Query button does
  await pressName(pS, 'Synx'); await pS.waitForTimeout(300);
  await pS.fill('#phraseBox', 'hello'); await pS.waitForTimeout(300);
  const ordNum = await pS.$('#enabledCiphTable td[data-cipher="Ordinal"] .numProp'); // absent on a build without the feature -> the check fails, the suite goes on
  if (ordNum) { await ordNum.click(); await pS.waitForTimeout(800); }
  const s4 = await selState(pS);
  const q4 = await pS.evaluate(() => new URLSearchParams(location.search).get('q'));
  rec('select: a click on a number puts it in the box and finds it in the PRESSED cipher (auto-match on); the clicked cipher is not selected', s4.pressed.length === 1 && s4.pressed[0] === 'Synx' && s4.breakCipher === 'Synx' && s4.box === vals.Ordinal && s4.last === vals.Ordinal && s4.plan.Synx === vals.Ordinal && onlyThese(s4.plan, ['Synx'], ['-']) && s4.strip.Synx === vals.Ordinal && !s4.tooltip, JSON.stringify({ pressed: s4.pressed, box: s4.box, last: s4.last, plan: s4.plan, strip: s4.strip, tooltip: s4.tooltip }));
  rec('select: the number click syncs ?q= like the Query button', q4 === vals.Ordinal, String(q4));
  // with auto-match off the number only lands in the box (no query), waiting for Enter / Query
  await pS.evaluate(() => { $('div.numPropTooltip').remove(); if (autoMatchEnabled) toggleAutoMatch(); });
  await pS.fill('#phraseBox', 'hello'); await pS.waitForTimeout(300);
  const redNum = await pS.$('#enabledCiphTable td[data-cipher="Reduction"] .numProp');
  if (redNum) { await redNum.click(); await pS.waitForTimeout(500); }
  const s4b = await selState(pS);
  rec('select: with auto-match off the number click only fills the box (no query)', s4b.box === vals.Reduction && s4b.last === vals.Ordinal && s4b.pressed[0] === 'Synx' && s4b.strip.Synx === vals.Reduction && !s4b.tooltip, JSON.stringify({ box: s4b.box, last: s4b.last, pressed: s4b.pressed, tooltip: s4b.tooltip }));
  await pS.evaluate(() => { if (!autoMatchEnabled) toggleAutoMatch(); });
  // number properties moved to the right-click: it opens the tooltip, runs no query and leaves the box alone
  await pS.fill('#phraseBox', 'hello'); await pS.waitForTimeout(300);
  await pS.click('#enabledCiphTable td[data-cipher="Ordinal"] .numProp', { button: 'right' }); await pS.waitForTimeout(400);
  const s4c = await selState(pS);
  rec('select: a right-click on a number opens number properties, no query, box untouched', s4c.tooltip && s4c.box === 'hello' && s4c.last === vals.Ordinal, JSON.stringify({ tooltip: s4c.tooltip, box: s4c.box, last: s4c.last }));
  await pS.evaluate(() => { $('div.numPropTooltip').remove(); });
  // a dash (a cipher that takes no number of the query) carries nothing: a click on it does nothing
  await pS.fill('#phraseBox', '777'); await pS.waitForTimeout(300);
  const dashCell = await pS.$('#enabledCiphTable td[data-cipher="Ordinal"]');
  if (dashCell) { await dashCell.click(); await pS.waitForTimeout(500); }
  const s4d = await selState(pS);
  rec('select: a dash cell (no number of this query) does nothing on click', s4d.strip.Ordinal === null && s4d.box === '777' && s4d.last === vals.Ordinal && !s4d.tooltip, JSON.stringify({ strip: s4d.strip, box: s4d.box, last: s4d.last, tooltip: s4d.tooltip }));
  await pS.evaluate(() => { $('div.numPropTooltip').remove(); });
  // disabling the pressed cipher falls back to the first enabled cipher
  await pS.fill('#phraseBox', 'hello'); await pS.waitForTimeout(300);
  await pressName(pS, 'Ordinal'); await pS.waitForTimeout(300);
  await pS.evaluate(() => { const i = cipherList.findIndex((c) => c.cipherName === 'Ordinal'); cipherList[i].enabled = false; updateTables(); });
  await pS.waitForTimeout(600);
  const s5 = await selState(pS);
  rec('select: disabling the pressed cipher falls back to the first enabled cipher', s5.pressed.length === 1 && s5.pressed[0] === s5.firstEnabled && s5.firstEnabled !== 'Ordinal' && s5.breakCipher === s5.firstEnabled, JSON.stringify({ pressed: s5.pressed, firstEnabled: s5.firstEnabled }));
  rec('select: no page errors', sErrs.length === 0, sErrs.slice(0, 3).join(' | '));
  // --- list (owner 2026-11-07): a plain click on a match phrase adds it to the History Table, as Enter would, leaving the
  //     open matches, the query and the phrase box untouched; the row is ticked (.listed) and the tick survives a redraw ---
  await pS.fill('#phraseBox', 'hello'); await pS.waitForTimeout(300);
  await pS.evaluate(() => queryDatabase()); await pS.waitForTimeout(800);
  const l0 = await pS.evaluate(() => ({ hist: sHistory.slice(), last: lastQueryPhrase, box: document.getElementById('phraseBox').value, first: (document.querySelector('#QueryTable td.hPQ') || {}).title || null, rows: document.querySelectorAll('#QueryTable td.hPQ').length }));
  const clickMatch = async () => { const c = await pS.$('#QueryTable td.hPQ'); if (!c) return; try { await c.click({ timeout: 3000 }); } catch (e) { /* off-screen (a build that minimizes the box on the click): the check fails, the suite goes on */ } }; // a build that minimizes the box on the click leaves it hidden: the check fails, the suite goes on
  await clickMatch(); await pS.waitForTimeout(500);
  const l1 = await pS.evaluate(() => ({ hist: sHistory.slice(), last: lastQueryPhrase, box: document.getElementById('phraseBox').value, rows: document.querySelectorAll('#QueryTable td.hPQ').length, listed: [...document.querySelectorAll('#QueryTable td.hPQ.listed')].map((c) => c.title), histText: document.getElementById('HistoryTableArea').textContent, open: !!document.getElementById('queryArea') && !$('#queryArea').hasClass('minimizeQuery') }));
  rec('list: a click on a match phrase adds it to the history (table + sHistory); the matches stay open, the box and the query untouched', l0.first !== null && !l0.hist.includes(l0.first) && l1.hist.includes(l0.first) && l1.histText.includes(l0.first) && l1.last === l0.last && l1.box === l0.box && l1.open && l1.rows === l0.rows && l1.listed.includes(l0.first), JSON.stringify({ first: l0.first, hist: l1.hist, last: l1.last, box: l1.box, listed: l1.listed, open: l1.open, rows: [l0.rows, l1.rows] }));
  // a second click does not duplicate it; a redraw of the matches (next page, then back) derives the tick from the history again
  await clickMatch(); await pS.waitForTimeout(400);
  await pS.evaluate(() => { queryShowNextPage(); queryShowPrevPage(); }); await pS.waitForTimeout(400);
  const l2 = await pS.evaluate((ph) => ({ n: sHistory.filter((x) => x === ph).length, listed: [...document.querySelectorAll('#QueryTable td.hPQ.listed')].map((c) => c.title) }), l0.first);
  rec('list: a second click does not duplicate; the tick survives a redraw of the matches', l2.n === 1 && l2.listed.includes(l0.first), JSON.stringify(l2));
  rec('list: no page errors', sErrs.length === 0, sErrs.slice(0, 3).join(' | '));

  // --- persist (owner 2026-11-08): the selected cipher rides in the settings — Save/Load (localStorage) and Export
  //     Settings (JS)/Import File share one serializer (exportCalcOptions / importCalcOptions) — and config.js can name
  //     the first-load selection (defaultSelectedCipher; empty = the first enabled). A saved name that is not an enabled
  //     cipher, or hostile text, falls back to the first enabled cipher and renders nothing ---
  const pErrs = [];
  const newP = async (cfgSelected) => { // a fresh context (own localStorage); cfgSelected rewrites config.js on the wire
    const p = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
    p.on('pageerror', (e) => pErrs.push('PAGEERROR ' + e.message));
    if (cfgSelected !== null) await p.route('**/config.js*', async (route) => { const r = await route.fetch(); await route.fulfill({ status: 200, headers: { 'content-type': 'text/javascript' }, body: (await r.text()) + '\nCALC_CONFIG.defaultSelectedCipher = ' + JSON.stringify(cfgSelected) + ';\n' }); });
    await p.goto(URL + '/', { waitUntil: 'networkidle', timeout: 30000 }); await dbReady(p); await p.waitForTimeout(500);
    return p;
  };
  const reload = async (p) => { await p.reload({ waitUntil: 'networkidle', timeout: 30000 }); await dbReady(p); await p.waitForTimeout(500); };
  const pressedOf = (p) => p.evaluate(() => ({ pressed: [...document.querySelectorAll('#enabledCiphTable .selectedCipher')].map((c) => c.textContent), breakCipher, first: cipherList.filter((c) => c.enabled).map((c) => c.cipherName)[0], imgs: document.querySelectorAll('img[src="x"]').length, pwned: document.body.getAttribute('data-pwned') }));
  // a settings text carrying a chosen selection, built WITHOUT the serializer under test: any breakCipher line the build
  // writes is stripped, then the line is inserted by hand, so the seed is the same on every build
  const seedWith = (p, name) => p.evaluate((n) => { const t = exportCiphersDB(true).replace(/,\n\t"breakCipher = [^\n]*/, '').replace(/\t"breakCipher = [^\n]*,\n/, ''); localStorage.setItem('userCalcSettings', t.replace('calcOptions = [\n\t', 'calcOptions = [\n\t' + JSON.stringify('breakCipher = ' + JSON.stringify(n)) + ',\n\t')); const s = localStorage.getItem('userCalcSettings'); return s.includes('breakCipher') && s.split('breakCipher').length === 2; }, name);
  const pP = await newP(null);
  const v0 = await pressedOf(pP);
  await pressName(pP, 'Synx'); await pP.waitForTimeout(300);
  const saved = await pP.evaluate(() => { saveCalcSettingsLocalStorage(); return { opt: exportCalcOptions(), stored: localStorage.getItem('userCalcSettings') || '' }; });
  rec('persist: Save and Export Settings write the selected cipher into the settings text', v0.pressed[0] !== 'Synx' && saved.opt.includes('breakCipher = \\"Synx\\"') && saved.stored.includes('breakCipher = \\"Synx\\"'), JSON.stringify({ before: v0.pressed, hasLine: saved.opt.includes('breakCipher') }));
  const seeded = await seedWith(pP, 'Synx'); await reload(pP);
  const v1 = await pressedOf(pP);
  rec('persist: a saved selection is pressed again on the next load', seeded && v1.pressed.length === 1 && v1.pressed[0] === 'Synx' && v1.breakCipher === 'Synx', JSON.stringify(v1));
  const v1b = await pP.evaluate(() => { importCalcOptions(['breakCipher = "Based Atlanteanism"']); updateTables(); return [...document.querySelectorAll('#enabledCiphTable .selectedCipher')].map((c) => c.textContent); });
  rec('persist: an imported settings line selects its cipher (the Import File reader)', v1b.length === 1 && v1b[0] === 'Based Atlanteanism', JSON.stringify(v1b));
  const seededOff = await seedWith(pP, 'Primes'); await reload(pP); // Primes: a real cipher, not enabled in the seed
  const v2 = await pressedOf(pP);
  rec('persist: a saved selection that is not an enabled cipher falls back to the first enabled', seededOff && v2.pressed.length === 1 && v2.pressed[0] === v2.first && v2.breakCipher === v2.first, JSON.stringify(v2));
  const seededEvil = await seedWith(pP, '<img src=x onerror="document.body.setAttribute(\'data-pwned\',\'1\')">'); await reload(pP);
  const v3 = await pressedOf(pP);
  rec('persist: hostile saved text is normalized away: the first enabled is pressed, nothing injected', seededEvil && v3.pressed.length === 1 && v3.pressed[0] === v3.first && v3.breakCipher === v3.first && v3.imgs === 0 && v3.pwned === null, JSON.stringify(v3));
  // config.js names the first-load selection; a saved selection wins over it; Reset then Load brings it back
  const pC = await newP('Synx');
  const c0 = await pressedOf(pC);
  rec('config: defaultSelectedCipher is the cipher pressed on first load', c0.pressed.length === 1 && c0.pressed[0] === 'Synx' && c0.breakCipher === 'Synx' && c0.first !== 'Synx', JSON.stringify(c0));
  await pressName(pC, 'Ordinal'); await pC.waitForTimeout(200); await pC.evaluate(() => saveCalcSettingsLocalStorage()); await reload(pC);
  const c1 = await pressedOf(pC);
  const c2 = await pC.evaluate(() => { clearCalcSettingsLocalStorage(); restoreCalcSettingsLocalStorage(); return [...document.querySelectorAll('#enabledCiphTable .selectedCipher')].map((c) => c.textContent); });
  rec('config: a saved selection wins over the config default on load; Reset then Load restores the config default', c1.pressed.length === 1 && c1.pressed[0] === 'Ordinal' && c2.length === 1 && c2[0] === 'Synx', JSON.stringify({ c1: c1.pressed, c2 }));
  const pC2 = await newP('Primes');
  const c3 = await pressedOf(pC2);
  rec('config: a defaultSelectedCipher that is not an enabled cipher falls back to the first enabled', c3.pressed.length === 1 && c3.pressed[0] === c3.first && c3.breakCipher === c3.first, JSON.stringify(c3));
  rec('persist: no page errors', pErrs.length === 0, pErrs.slice(0, 3).join(' | '));

  // --- cfg (owner 2026-11-29): every config.js string renders as TEXT — the About links (text + URL, opened through
  //     openAboutLink), the credits, the logo's siteName/logoWordmark letters, the welcome/loaded notifications. config.js
  //     is the operator's own file; this guards the escaping pass itself: the hostile strings are appended to the real
  //     config.js on the wire, so the check runs whatever the site's config says ---
  const cErrs = [], cDialogs = [];
  const HOSTILE_CFG = {
    siteName: 'X<img src=x onerror="window.__cfg=1">Y', logoWordmark: 'X<img src=x onerror="window.__cfg=1">Y', logoDescriptor: '',
    welcomeMessage: '<img src=x onerror="window.__cfg=2">welcome',
    loadedMessage: '<img src=x onerror="window.__cfg=3">{count} x {ciphers}',
    aboutLinks: [{ text: 'Docs"><img src=x onerror="window.__cfg=4">', url: 'https://example.com/?a=1&b=\'");window.__cfg=5;//' }],
    credits: [
      { name: '<img src=x onerror="window.__cfg=6">Name', url: 'https://example.com/"><img src=x onerror="window.__cfg=7">', role: '<img src=x onerror="window.__cfg=8">Role' },
      { name: '<img src=x onerror="window.__cfg=9">Plain', role: '<img src=x onerror="window.__cfg=10">R2' },
    ],
  };
  const pH = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
  pH.on('pageerror', (e) => cErrs.push('PAGEERROR ' + e.message));
  pH.on('dialog', (d) => { cDialogs.push(d.message()); d.dismiss().catch(() => {}); });
  await pH.route('**/config.js*', async (route) => { const r = await route.fetch(); await route.fulfill({ status: 200, headers: { 'content-type': 'text/javascript' }, body: (await r.text()) + '\nObject.assign(CALC_CONFIG, ' + JSON.stringify(HOSTILE_CFG) + ');\n' }); });
  await pH.goto(URL + '/', { waitUntil: 'networkidle', timeout: 30000 }); await dbReady(pH); await pH.waitForTimeout(2000); // the welcome (1.25 s) and the loaded notifications have rendered by now
  const h0 = await pH.evaluate((H) => {
    const q = (s) => [...document.querySelectorAll(s)];
    const btn = q('.dropdown-about input.intBtn').find((x) => x.value.indexOf('Docs') === 0);
    const a = q('.dropdown-about a')[0];
    const logo = document.getElementById('logoText');
    return { imgs: q('img[src="x"]').length, cfg: window.__cfg === undefined ? null : window.__cfg, btn: !!btn, btnValue: btn ? btn.value : null,
      href: a ? a.getAttribute('href') : null, aText: a ? a.textContent : null, logo: logo ? logo.textContent : null, logoImgs: logo ? logo.querySelectorAll('img').length : -1,
      want: { btn: H.aboutLinks[0].text, href: H.credits[0].url, aText: H.credits[0].name, logo: H.siteName } };
  }, HOSTILE_CFG);
  const popupP = pH.waitForEvent('popup', { timeout: 4000 }).catch(() => null);
  await pH.evaluate(() => { const x = [...document.querySelectorAll('.dropdown-about input.intBtn')].find((y) => y.value.indexOf('Docs') === 0); if (x) x.click(); });
  const popup = await popupP; let popupUrl = null;
  if (popup) { popupUrl = popup.url(); await popup.close().catch(() => {}); }
  const cfgAfter = await pH.evaluate(() => (window.__cfg === undefined ? null : window.__cfg));
  const sameUrl = (u, v) => { const d = (x) => { try { return decodeURIComponent(x); } catch (e) { return x; } }; return u !== null && d(u) === d(v); }; // the browser percent-encodes the quotes in the query
  rec('cfg: hostile config strings render as text — no <img> injected, no payload ran (logo, About, credits, notifications)', h0.imgs === 0 && h0.cfg === null && cfgAfter === null && h0.logoImgs === 0, JSON.stringify({ imgs: h0.imgs, cfg: h0.cfg, cfgAfter, logoImgs: h0.logoImgs }));
  rec('cfg: the About button carries the literal link text; a click opens exactly the configured URL (no breakout)', h0.btn && h0.btnValue === h0.want.btn && sameUrl(popupUrl, HOSTILE_CFG.aboutLinks[0].url), JSON.stringify({ btnValue: h0.btnValue, popupUrl }));
  rec('cfg: credits render the literal name and URL; the logo shows siteName literally', h0.href === h0.want.href && h0.aText === h0.want.aText && h0.logo === h0.want.logo, JSON.stringify({ href: h0.href, aText: h0.aText, logo: h0.logo }));
  rec('cfg: no page errors, no dialogs', cErrs.length === 0 && cDialogs.length === 0, cErrs.concat(cDialogs).slice(0, 3).join(' | '));
  await pH.close();

  // --- XSS: typed phrase renders inert ---
  await pg.fill('#phraseBox', PAYLOAD);
  await pg.keyboard.press('Enter');
  await pg.waitForTimeout(500);
  // --- XSS: a malicious cipher NAME renders inert across menu/breakdown/query ---
  await pg.evaluate((P) => {
    try {
      cipherList.push(new cipher(P, 'English', 120, 57, 36, [97, 98], [1, 2], true, true, false));
      updateTables(); document.getElementById('phraseBox').value = 'ab';
      updateEnabledCipherTable(); updateWordBreakdown(P, true); queryDatabase();
    } catch (e) {}
  }, PAYLOAD);
  await pg.waitForTimeout(500);
  const xss = await pg.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('img[onerror],img[src="x"]').length }));
  rec('xss: phrase + cipher-name payloads are inert', xss.flag === 0 && xss.imgs === 0, `xssFlag=${xss.flag} injectedImgs=${xss.imgs}`);

  // --- csp-block (only meaningful once unsafe-inline is off) ---
  if (STRICT) {
    const blocked = await pg.evaluate(() => new Promise((resolve) => {
      let violated = false;
      document.addEventListener('securitypolicyviolation', () => { violated = true; }, { once: true });
      const s = document.createElement('script'); s.text = 'window.__inlineRan=1;';
      document.body.appendChild(s);
      setTimeout(() => resolve({ violated, ran: window.__inlineRan === 1 }), 200);
    }));
    rec('csp-block: an injected inline <script> is refused', blocked.violated && !blocked.ran, JSON.stringify(blocked));
  }

  // --- ?q= deep links (owner 2026-09-28): the URL is a query INPUT (applied once the db is in, via the
  //     same Enter path typing takes) and a shareable MIRROR of the last compute (replaceState, never push) ---
  const CAP = 500; // #phraseBox maxlength — the one cap; the ?q= reader truncates to it
  const dialogs = [];
  const qErrs = [];
  async function fresh(qs) {
    const p = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
    p.on('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss().catch(() => {}); });
    p.on('console', (m) => { if (m.type() === 'error') qErrs.push(qs + ': ' + m.text()); });
    p.on('pageerror', (e) => qErrs.push(qs + ': PAGEERROR ' + e.message));
    await p.goto(URL + '/' + qs, { waitUntil: 'networkidle', timeout: 30000 });
    // the ⚡ button unhides in _dbLoaded — the same moment a ?q= is applied
    await p.waitForFunction(() => { const a = document.getElementById('autoMatchBtn'); return a && !a.classList.contains('hideValue'); }, { timeout: 30000 });
    await p.waitForTimeout(900);
    return p;
  }
  // what a compute leaves on the page: the history row (phrase + every enabled cipher value), the
  // matches-box header ("N matches"), the breakdown phrase line, the box, the URL
  const snapshot = (p) => p.evaluate(() => ({
    history: (document.getElementById('HistoryTableArea') || {}).innerHTML || '',
    matches: ((document.querySelector('#queryArea .mPQ') || {}).textContent || '').trim().split('\n')[0],
    breakdown: ((document.querySelector('.breakPhraseChart, .breakPhrase') || {}).textContent || '').trim(),
    box: document.getElementById('phraseBox').value,
    search: location.search,
  }));

  // (a) ?q=hello on load == typing hello WITHOUT Enter (owner 2026-09-29: the deep link pauses before the Enter that
  //     auto-match would take — the phrase sits in the box with its live numbers; nothing is saved or matched); then
  //     pressing Enter on that page == typing hello + Enter
  const pTyped = await fresh('');
  await pTyped.fill('#phraseBox', 'hello'); await pTyped.waitForTimeout(400);
  const typedNoEnter = await snapshot(pTyped);
  await pTyped.keyboard.press('Enter'); await pTyped.waitForTimeout(800);
  const typed = await snapshot(pTyped);
  const pUrl = await fresh('?q=hello');
  const paused = await snapshot(pUrl);
  const pausedBox = await pUrl.evaluate(() => document.getElementById('phraseBox').value);
  rec('q: ?q=hello on load PAUSES — the box holds hello with the live numbers, no history, no matches', pausedBox === 'hello' && paused.history === '' && paused.breakdown === typedNoEnter.breakdown && paused.matches === typedNoEnter.matches,
    `box="${pausedBox}" historyBytes=${paused.history.length} matches="${paused.matches}" breakdown="${paused.breakdown}"`);
  await pUrl.keyboard.press('Enter'); await pUrl.waitForTimeout(800);
  const viaUrl = await snapshot(pUrl);
  rec('q: Enter on a paused deep link renders the same result as typing hello + Enter', typed.history !== '' && typed.history === viaUrl.history && typed.matches === viaUrl.matches && /^\d/.test(viaUrl.matches) && typed.breakdown === viaUrl.breakdown && viaUrl.search === '?q=hello',
    `matches="${viaUrl.matches}" breakdown="${viaUrl.breakdown}" historyBytes=${viaUrl.history.length}${typed.history === viaUrl.history ? '' : ' HISTORY DIFFERS'} search=${viaUrl.search}`);
  // (b) a hostile value renders as text: no dialog, no <img> anywhere (the parent-brand mark is the page's
  //     only legitimate one), the page's own script still runs, and the raw string is what the history holds
  const HOSTILE = '<img src=x onerror=alert(1)>';
  const pHost = await fresh('?q=' + encodeURIComponent(HOSTILE));
  const host = await pHost.evaluate((P) => {
    const imgs = [...document.images].filter((i) => !i.closest('#parentBrand'));
    const cell = document.querySelector('#HistoryTableArea td.hP');
    return { imgs: imgs.length, cellText: cell ? cell.textContent : null, inHistory: typeof sHistory !== 'undefined' && sHistory.includes(P),
      scriptAlive: typeof enabledCiphCount === 'number' && !!window.__ACTIONS && typeof queryDatabase === 'function', menus: document.querySelectorAll('.dropbtn').length };
  }, HOSTILE);
  await pHost.keyboard.press('Enter'); await pHost.waitForTimeout(600); // the visitor commits the paused phrase
  const hostAfter = await pHost.evaluate((P) => {
    const imgs = [...document.images].filter((i) => !i.closest('#parentBrand'));
    const cell = document.querySelector('#HistoryTableArea td.hP');
    return { imgs: imgs.length, cellText: cell ? cell.textContent : null, inHistory: typeof sHistory !== 'undefined' && sHistory.includes(P),
      scriptAlive: typeof enabledCiphCount === 'number' && !!window.__ACTIONS && typeof queryDatabase === 'function', menus: document.querySelectorAll('.dropbtn').length };
  }, HOSTILE);
  rec('q: a hostile ?q= renders as text — paused: the box holds it, no history; after Enter: history holds the raw string; no dialog, no <img>, script alive', dialogs.length === 0 && host.imgs === 0 && host.cellText === null && !host.inHistory && hostAfter.imgs === 0 && hostAfter.cellText === HOSTILE && hostAfter.inHistory && hostAfter.scriptAlive && hostAfter.menus > 0, JSON.stringify({ dialogs, paused: host, after: hostAfter }));

  // (c) over-long → truncated to the cap (the box's maxlength, the history entry, and the mirrored ?q=)
  const pLong = await fresh('?q=' + 'a'.repeat(CAP + 137));
  const pausedLen = await pLong.evaluate(() => document.getElementById('phraseBox').value.length);
  await pLong.keyboard.press('Enter'); await pLong.waitForTimeout(600);
  const long = await pLong.evaluate(() => ({ maxlength: document.getElementById('phraseBox').maxLength, hist: typeof sHistory !== 'undefined' ? sHistory.map((s) => s.length) : [], q: (new URLSearchParams(location.search).get('q') || '').length }));
  rec('q: an over-long ?q= is truncated to the input cap (the paused box; then the history entry and the mirrored ?q= after Enter)', pausedLen === CAP && long.maxlength === CAP && long.hist.length === 1 && long.hist[0] === CAP && long.q === CAP, JSON.stringify({ pausedLen, ...long }));

  // (d) a compute mirrors the phrase into ?q= without a history entry; emptying the box clears it
  const pSync = await fresh('');
  const hl0 = await pSync.evaluate(() => history.length);
  await pSync.fill('#phraseBox', 'hello world'); await pSync.keyboard.press('Enter'); await pSync.waitForTimeout(500);
  const afterEnter = await pSync.evaluate(() => ({ search: location.search, q: new URLSearchParams(location.search).get('q'), hl: history.length }));
  // emptied the two ways a user does it: Backspace (an input event) and the Delete key (the calc's own
  // "remove entry" command, which clears the box programmatically)
  await pSync.fill('#phraseBox', 'x'); await pSync.keyboard.press('Backspace'); await pSync.waitForTimeout(200);
  const afterBackspace = await pSync.evaluate(() => ({ search: location.search, hl: history.length }));
  await pSync.fill('#phraseBox', 'again'); await pSync.keyboard.press('Enter'); await pSync.waitForTimeout(400);
  await pSync.fill('#phraseBox', 'again'); await pSync.keyboard.press('Delete'); await pSync.waitForTimeout(200);
  const afterDelete = await pSync.evaluate(() => ({ search: location.search, box: document.getElementById('phraseBox').value, hl: history.length }));
  rec('q: a compute mirrors the phrase into ?q= (replaceState, no history entry); emptying the box clears it', afterEnter.q === 'hello world' && afterEnter.hl === hl0 && afterBackspace.search === '' && afterDelete.search === '' && afterDelete.box === '' && afterDelete.hl === hl0, JSON.stringify({ hl0, afterEnter, afterBackspace, afterDelete }));

  // (e) an empty / whitespace ?q= leaves the calculator idle
  const idleOf = (p) => p.evaluate(() => ({ box: document.getElementById('phraseBox').value, historyEmpty: !document.querySelector('#HistoryTableArea table'), noMatches: !document.getElementById('queryArea'), hist: typeof sHistory !== 'undefined' ? sHistory.length : -1 }));
  const idleEmpty = await idleOf(await fresh('?q='));
  const idleBlank = await idleOf(await fresh('?q=%20%20%20'));
  const idle = (s) => s.box === '' && s.historyEmpty && s.noMatches && s.hist === 0;
  rec('q: an empty (or whitespace) ?q= leaves the calculator idle', idle(idleEmpty) && idle(idleBlank), JSON.stringify({ idleEmpty, idleBlank }));
  rec('q: no console/page errors across the ?q= pages', qErrs.length === 0, qErrs.slice(0, 3).join(' | '));

  // --- lineup (2026-11-29, Phase 2 of the NetVoid convergence): her cipher set, names and computed menu order; a saved
  //     blob from before the line-up is renamed, deduplicated, re-filed and topped up; a db column under a former name ---
  const pL = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
  const lErrs = [];
  pL.on('pageerror', (e) => lErrs.push('PAGEERROR ' + e.message));
  await pL.goto(URL + '/', { waitUntil: 'networkidle', timeout: 30000 }); await dbReady(pL); await pL.waitForTimeout(300);
  await pL.$$eval('.dropbtn', (bt) => bt[0] && bt[0].click()); await pL.waitForTimeout(200); // the Cyphers menu, so the tabs exist
  const lineup = await pL.evaluate(() => {
    const present = (c) => cipherList.some((x) => x.cipherCategory === c);
    const wantCats = cipherCategoryOrder.filter((c) => present(c) && (c !== 'Extra' || optShowExtraCiphers));
    const tabs = [...document.querySelectorAll('.ciphCatButton')].map((bt) => bt.value);
    const dividers = document.querySelectorAll('.ciphCatDivider').length;
    const names = (cat, k) => cipherList.filter((x) => x.cipherCategory === cat).map((x) => x.cipherName).slice(0, k);
    const has = (n) => cipherList.some((x) => x.cipherName === n);
    return { n: cipherList.length, snapshot: builtinCipherArgs.length, tabs, wantCats, dividers, ccru: names('CCRU', 5), gem: names('Gematria', 4),
      hasOurs: ['Novena', 'Angelic Gematria'].every(has), hasNew: ['Vaxen', 'Futhark Old', 'Alphanumeric Satanic', 'Jewish', 'Archaic Ordinal'].every(has),
      noOld: ['Alphanumeric Case Sensitive', 'Latin (Jewish)', 'Bacon Simple', 'Cheiro Numerology', 'Chaldean (Cheiro)', 'Enneagonal', 'Elizabethan Alphanumeric'].every((n) => !has(n)), hasWheels: ['Alfabeto Carbonaro', 'AQ Astrology', 'Rydumy'].every(has) };
  });
  rec('lineup: the cipher set is cyphers.news\' (180+ ciphers = the built-in snapshot; her names; our Novena + Angelic Gematria; no former names left)', lineup.n > 180 && lineup.n === lineup.snapshot && lineup.hasOurs && lineup.hasNew && lineup.hasWheels && lineup.noOld, JSON.stringify({ n: lineup.n, snapshot: lineup.snapshot, hasOurs: lineup.hasOurs, hasNew: lineup.hasNew, hasWheels: lineup.hasWheels, noOld: lineup.noOld }));
  rec('lineup: the Cyphers menu lists the categories in the computed order with three dividers; the CCRU and Gematria pins lead their tabs', JSON.stringify(lineup.tabs) === JSON.stringify(lineup.wantCats) && lineup.dividers === 3 && JSON.stringify(lineup.ccru) === JSON.stringify(['Alphanumeric Qabbala', 'Synx', 'Standard', 'Based Atlanteanism', 'Based Atlanteanism Denovated']) && JSON.stringify(lineup.gem) === JSON.stringify(['Single Reduction', 'KV Exception', 'SKV Exception', 'Capitals Added']), JSON.stringify({ tabs: lineup.tabs, dividers: lineup.dividers, ccru: lineup.ccru, gem: lineup.gem }));
  // a settings blob from before the line-up: shipped tables under the OLD names and categories (built from the snapshot so
  // the letter values match), seeded straight into localStorage, then a reload
  await pL.evaluate(() => {
    const def = (n) => builtinCipherArgs.find((a) => a[0] === n);
    const line = (a, name, cat, enabled) => '\tnew cipher(\n\t\t' + JSON.stringify(name) + ',\n\t\t' + JSON.stringify(cat) + ',\n\t\t' + a[2] + ', ' + a[3] + ', ' + a[4] + ',\n\t\t' + JSON.stringify(a[5]) + ',\n\t\t' + JSON.stringify(a[6]) + ',\n\t\t' + a[7] + ',\n\t\t' + enabled + ',\n\t\t' + a[9] + '\n\t)';
    const blob = '// ciphers.js\ncipherList = [\n' + [line(def('Ordinal'), 'Ordinal', 'English', true), line(def('Alphanumeric Satanic'), 'Alphanumeric Case Sensitive', 'Alphanumeric', true),
      line(def('Chaldean'), 'Chaldean (Cheiro)', 'Extra', false), line(def('Chaldean'), 'Cheiro Numerology', 'Other', false)].join(',\n') + '\n]';
    localStorage.setItem('userCalcSettings', blob);
  });
  await pL.reload({ waitUntil: 'networkidle', timeout: 30000 }); await dbReady(pL); await pL.waitForTimeout(300);
  const restored = await pL.evaluate(() => {
    const names = cipherList.map((x) => x.cipherName);
    const by = (n) => cipherList.find((x) => x.cipherName === n);
    return { n: cipherList.length, snapshot: builtinCipherArgs.length, renamed: !!by('Alphanumeric Satanic') && !by('Alphanumeric Case Sensitive'), renamedEnabled: !!by('Alphanumeric Satanic') && by('Alphanumeric Satanic').enabled === true,
      chaldean: names.filter((n) => n === 'Chaldean').length, cheiroGone: !by('Cheiro Numerology') && !by('Chaldean (Cheiro)'), ordinalCat: by('Ordinal') && by('Ordinal').cipherCategory, toppedUp: !!by('Vaxen') && !!by('Nullinnix'), first: names.slice(0, 4) };
  });
  await pL.evaluate(() => localStorage.clear());
  rec('lineup: a saved blob from before the line-up restores renamed (ACS → Alphanumeric Satanic, still enabled), deduplicated (one Chaldean), re-filed (Ordinal → Base-4), topped up to the full set in the computed order', restored.renamed && restored.renamedEnabled && restored.chaldean === 1 && restored.cheiroGone && restored.ordinalCat === 'Base-4' && restored.toppedUp && restored.n === restored.snapshot && JSON.stringify(restored.first) === JSON.stringify(['Ordinal', 'Reduction', 'Reverse Ordinal', 'Reverse Reduction']), JSON.stringify(restored));
  const former = await pL.evaluate(() => {
    const saved = cipherList.map((x) => x.enabled);
    cipherList.forEach((x) => { x.enabled = x.cipherName === 'Jewish'; });
    const pos = getPrecomputedCipherPositions();
    cipherList.forEach((x, i) => { x.enabled = saved[i]; });
    return { pos, column: cipherOrder.indexOf('Jewish') > -1 ? 'Jewish' : (cipherOrder.indexOf('Latin (Jewish)') > -1 ? 'Latin (Jewish)' : 'none'), formers: formerCipherNames('Jewish') };
  });
  rec('lineup: a db.json column under a former name (Latin (Jewish)) still serves the renamed cipher (Jewish)', former.pos.length === 1 && former.pos[0] >= 0 && former.formers.includes('Latin (Jewish)'), JSON.stringify(former));
  rec('lineup: no page errors across the line-up pages', lErrs.length === 0, lErrs.slice(0, 3).join(' | '));
  await pL.close();

  // --- wheel + derivation (Phase 2b, 2026-11-29): a substitution cipher renders its symbols, takes no number from a number
  //     query, and survives import sanitised; a derived cipher's breakdown shows its working ---
  const pW = await b.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
  const wErrs = [];
  pW.on('pageerror', (e) => wErrs.push('PAGEERROR ' + e.message));
  await pW.goto(URL + '/', { waitUntil: 'networkidle', timeout: 30000 }); await dbReady(pW); await pW.waitForTimeout(300);
  const wheel = await pW.evaluate(() => {
    const c = cipherList.find((x) => x.cipherName === 'Alfabeto Carbonaro'); if (!c) return { missing: true };
    const box = document.getElementById('phraseBox');
    const fire = (v) => { box.value = v; box.dispatchEvent(new Event('input', { bubbles: true })); };
    const cellOf = (n) => [...document.querySelectorAll('#enabledCiphTable td[data-cipher]')].find((td) => td.dataset.cipher === n);
    c.enabled = true; updateTables(); fire('hello world');
    const cell = cellOf('Alfabeto Carbonaro');
    const strip = cell ? cell.textContent.trim() : null, hasSpan = !!(cell && cell.querySelector('.wheelVal'));
    updateWordBreakdown('Alfabeto Carbonaro', true);
    const bd = document.getElementById('BreakdownSpot');
    const bdText = bd.textContent.replace(/\s+/g, ' ').trim(), grid = !!bd.querySelector('.BreakTable');
    const value = c.calcGematria('hello world');
    fire('74');
    const plan = numberQueryPlan('74'), idx = cipherList.indexOf(c);
    const dashCell = cellOf('Alfabeto Carbonaro');
    const dash = dashCell ? dashCell.textContent.trim() : null;
    fire(''); c.enabled = false; updateTables(); updateWordBreakdown('Ordinal', true);
    return { wheelFlag: c.wheelCipher, value, strip, hasSpan, bdText, grid, planForWheel: plan[idx], dash };
  });
  rec('wheel: a substitution cipher renders its symbols in the strip (.wheelVal) and as the breakdown line, with no letter grid', wheel.wheelFlag === true && typeof wheel.value === 'string' && /^[A-Z]+ [A-Z]+$/.test(wheel.value) && wheel.strip === wheel.value && wheel.hasSpan && wheel.bdText.includes(wheel.value) && !wheel.grid, JSON.stringify(wheel));
  rec('wheel: a number query gives a wheel cipher nothing — a dash in the strip, no number assigned', wheel.planForWheel === null && wheel.dash === '\u2013', JSON.stringify({ plan: wheel.planForWheel, dash: wheel.dash }));
  const san = await pW.evaluate(() => {
    const c = cipherFromExport('"Wheel X","Extra",120,50,50,[97,98],["<img src=x onerror=\\"window.__xss=1\\">Q","Y"],true,false,false');
    return c ? { ok: true, wheel: c.wheelCipher, v0: c.vArr[0], out: c.calcGematria('ab') } : { ok: false };
  });
  rec('wheel: an imported wheel value is sanitised at the import door (no < > " ` survive) and the cipher still substitutes', san.ok && san.wheel && !/[<>"`]/.test(san.v0) && san.out === san.v0 + 'Y', JSON.stringify(san));
  const deriv = await pW.evaluate(() => {
    const by = (n) => cipherList.find((x) => x.cipherName === n);
    const ba = by('Based Atlanteanism'), bad = by('Based Atlanteanism Denovated'), st = by('Standard'), aq = by('Alphanumeric Qabbala');
    if (!ba || !bad || !st || !aq) return { missing: true };
    const box = document.getElementById('phraseBox');
    const fire = (v) => { box.value = v; box.dispatchEvent(new Event('input', { bubbles: true })); };
    const read = () => document.getElementById('BreakdownSpot').textContent.replace(/\s+/g, ' ').trim();
    const a = st.calcGematria('hello world'), q = aq.calcGematria('hello world');
    fire('hello world'); updateWordBreakdown('Based Atlanteanism', true); const baText = read();
    updateWordBreakdown('Based Atlanteanism Denovated', true); const badText = read();
    fire(''); updateWordBreakdown('Based Atlanteanism Denovated', true); const empty = read();
    updateWordBreakdown('Ordinal', true);
    return { a, q, ba: ba.calcGematria('hello world'), bad: bad.calcGematria('hello world'), baText, badText, empty,
      baWant: '(' + a + ' - ' + q + ') = ' + (a - q), badWant: '((' + a + ' - ' + q + ') = ' + (a - q) + ') / 9 = ' + ((a - q) / 9) };
  });
  rec('derivation: Based Atlanteanism shows its working (Standard - AQ) = value, the Denovated form ((Standard - AQ) = d) / 9 = value, and ((0 - 0) = 0) / 9 = 0 with an empty box', !deriv.missing && deriv.ba === deriv.a - deriv.q && deriv.bad === (deriv.a - deriv.q) / 9 && deriv.baText.includes(deriv.baWant) && deriv.badText.includes(deriv.badWant) && deriv.empty.includes('((0 - 0) = 0) / 9 = 0'), JSON.stringify(deriv));
  rec('wheel: no page errors across the wheel/derivation checks', wErrs.length === 0, wErrs.slice(0, 3).join(' | '));
  await pW.close();

  await b.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${failed.length ? 'FAILED' : 'PASSED'}: ${results.length - failed.length}/${results.length} checks` + (STRICT ? ' [strict]' : ' [progress mode]'));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
