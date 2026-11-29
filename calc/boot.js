// boot.js — page bootstrap + event wiring. The page carries NO inline <script> and NO on*= handler
// attributes: every control is wired here (the input row by addEventListener, the injected menus by the
// delegated data-click / data-input / data-change dispatch below), so the strict Content-Security-Policy
// (script-src 'self', no 'unsafe-inline' — the <meta> in index.html, or the same policy as a response
// header) holds. Brand-neutral: every string comes from config.js. Loaded LAST, after every calc/*
// script, so all the functions it calls are defined. tools/handlers.py converts between this data-*
// form and the inline on*= form of the 2023 engine.
(function () {
  "use strict";
  var byId = function (id) { return document.getElementById(id); };

  // (1) first-run interface color + loader fade — was the <head> inline block
  window.onpaint = function () { updateInterfaceColor(true); };
  $(window).on("load", function () { $("#loader").delay(287).fadeOut("fast"); });

  // (2) logo text/branding from config — was the inline block after #logoText
  (function () {
    var c = (typeof CALC_CONFIG !== "undefined") ? CALC_CONFIG : {};
    var name = c.siteName || "Cypher Calculator";
    // The masthead wordmark is display-only: logoWordmark (+ a small logoDescriptor beside it) when
    // set, else siteName. siteName/siteTitle keep their meaning everywhere else (owner 2026-09-28).
    var mark = c.logoWordmark || name;
    var desc = c.logoDescriptor || "";
    var color = c.logoColor || "#00ff41";
    var glow = c.logoGlow || "";
    var el = byId("logoText");
    if (el) {
      el.style.cssText = "color:" + color + ";text-shadow:" + glow + ";font-family:'Courier New',monospace;font-weight:bold;font-size:250%;letter-spacing:3px;cursor:default;";
      if (c.logoHoverMatrix !== false) {
        el.innerHTML = mark.split("").map(function (ch) { return '<span class="logoLetter">' + escHtml(ch) + "</span>"; }).join("");
      } else {
        el.textContent = mark;
      }
      if (desc) { var d = document.createElement("span"); d.id = "logoDescriptor"; d.textContent = desc; el.appendChild(d); }
    }
    document.title = c.siteTitle || name;
    // parent brand (owner 2026-09-28; config-gated 2026-11-29 so index.html is brand-neutral): when parentBrand.url
    // and .imgUrl are set, a small mark before the logo block, linking the parent site. Built with DOM calls, never
    // markup, so config strings cannot inject; imgUrl must be same-origin (the CSP's img-src is 'self').
    var pb = c.parentBrand, logo = byId("calcLogo");
    if (pb && pb.url && pb.imgUrl && logo && logo.parentNode) {
      var a = document.createElement("a"); a.id = "parentBrand"; a.href = String(pb.url); a.title = String(pb.alt || "");
      var im = document.createElement("img"); im.src = String(pb.imgUrl); im.alt = String(pb.alt || "");
      if (pb.width) im.width = pb.width;
      if (pb.height) im.height = pb.height;
      a.appendChild(im); logo.parentNode.insertBefore(a, logo);
    }
  })();

  // (3) input-row handlers — were on*= attributes in index.html
  // ?q= deep links (owner 2026-09-28): the URL mirrors the LAST computed phrase as a shareable link.
  // syncUrlQuery rewrites ?q= in place on every compute (Enter / ↵ / Query) — replaceState only, never
  // a history entry — and drops it when the box is emptied. URLSearchParams does the encoding; the
  // value is never written into markup here.
  function syncUrlQuery(phr) {
    try {
      var sp = new URLSearchParams(location.search);
      if (phr) sp.set("q", phr); else sp.delete("q");
      var qs = sp.toString();
      history.replaceState(history.state, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
    } catch (e) {}
  }
  // Enter in the phrase box — THE compute path; the ?q= loader below calls this same function.
  function enterPhrase() { syncUrlQuery(sVal()); phraseBoxKeypress(13); }
  if (byId("queryDBbtn")) byId("queryDBbtn").addEventListener("click", function () { syncUrlQuery(sVal()); queryDatabase(); });
  if (byId("enterPhraseBtn")) byId("enterPhraseBtn").addEventListener("click", function () { syncUrlQuery(sVal()); addPhraseOnly(); });
  if (byId("autoMatchBtn")) byId("autoMatchBtn").addEventListener("click", function () { toggleAutoMatch(); });
  if (byId("hltModeBtn")) byId("hltModeBtn").addEventListener("click", function () { toggleHltMode(); });
  var pb = byId("phraseBox");
  if (pb) {
    pb.addEventListener("input", function () { if (sVal() === "") syncUrlQuery(""); updateEnabledCipherTable(); updateWordBreakdown(breakCipher, false, false); });
    pb.addEventListener("keydown", function (event) {
      if (event.key === "Enter") { enterPhrase(); return; }
      phraseBoxKeypress(event.keyCode);
      if (event.keyCode === 46 && sVal() === "") syncUrlQuery(""); // Delete = the calc's "remove entry" command: it empties the box itself (no input event)
    });
    pb.addEventListener("drop", function (event) { dropHandler(event); });
    pb.addEventListener("dragover", function (event) { dragOverHandler(event); });
  }
  // ?q=<text> on load: read ONLY via URLSearchParams, trim, cap to the box's maxlength, ignore empty,
  // assign to .value (data, never markup) and fire the input event — the live numbers + breakdown, exactly as
  // typing shows them — then STOP (owner 2026-09-29): a deep link pauses before the "Enter" that auto-match
  // would take, so the phrase stays in the box and nothing is saved or matched until the visitor presses Enter
  // (or ↵/Query). Runs once the database is in (_dbLoaded) so that Enter gets the matches box.
  var urlQueryApplied = false;
  function applyUrlQuery() {
    if (urlQueryApplied || !pb) return;
    urlQueryApplied = true;
    var q;
    try { q = new URLSearchParams(location.search).get("q"); } catch (e) { return; }
    if (q === null) return;
    q = q.trim();
    var cap = pb.maxLength > 0 ? pb.maxLength : 500;
    if (q.length > cap) q = q.slice(0, cap);
    if (q === "") return;
    pb.value = q;
    pb.dispatchEvent(new Event("input", { bubbles: true })); // what typing fires (live values + breakdown)
    try { pb.focus(); pb.setSelectionRange(pb.value.length, pb.value.length); } catch (e) {} // the cursor waits at the end, ready for Enter
  }

  // --- delegated action dispatch (CSP-real refactor, step 2) ---
  // Injected menu markup carries data-click / data-input / data-change = a WHITELISTED action name
  // (+ optional data-args = a JSON array) instead of an inline on*= handler. One document-level
  // listener per event type dispatches to ACTIONS. Delegation covers dynamically-injected menus.
  // Only names in ALLOWED can ever run: a new control = its data-* attribute in the markup AND its name
  // here (the e2e 'structural' check catches a forgotten name; tools/handlers.py whitelist lists them).
  // action helpers (globals so resolveAction's window[name] finds them)
  window.openAboutLink = function (url) { try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (e) {} };

  // ALLOWED = the whitelist of action names the dispatcher may call (as window[name]). Only names
  // here can run; converting a handler = add its name here. Kept as one list, grouped by area.
  var ALLOWED = new Set([
    'addNewCipherAction','changeCipherColors','changeIndLetter','changeIndLetterValue','checkCustCipherName','clearDatabaseQueryTable',
    'clearFilterShowFirstCat','closeAllOpenedMenus','closePanel','closePrintImagePreview','conf_APC','conf_CB',
    'conf_CC','conf_CCM','conf_CS','conf_DPI','conf_DSI','conf_GC',
    'conf_GemCalc','conf_IDM','conf_LDM','conf_LWC','conf_MCR','conf_NPGF',
    'conf_NumCalc','conf_PL','conf_SCM','conf_SEC','conf_SOM','conf_SWC',
    'conf_WB','conf_iScale','createIndLetterControls','deleteCipherAction','disableAllCiphers','displayQuickstartGuide',
    'downloadPreviewImage','enableAllCiphers','enableAllEnglishCiphers','enableBaseCiphers','enableRecommendedCiphers','encodeGematria',
    'forceTwoColumnLayout','gotoGitHubRepo','openAboutLink','phraseBoxKeypress','queryShowNextPage','queryShowPrevPage',
    'readEncodingValues','refreshPreviewImage','resetColorControls','resetDateControls','resetEncodingValues','setEncodingMode',
    'subtractEncodingValues','syncEncAlphabet','syncEncExclude','syncEncMaxPhrases','syncEncVowels','toggleCipher',
    'toggleCipherCategory','toggleColorControlsMenu','toggleColoredCiphers','toggleDateCalcMenu','toggleEditCiphersMenu','toggleEncOddLength',
    'toggleEncodingMenu','toggleEndDateCalc','toggleStartDateCalc','unloadDatabase','updateCoderainHue','updateCoderainLit',
    'updateCoderainSat','updateFontHue','updateFontLit','updateFontSat','updateHistoryTableAutoHlt','updateInterfaceHue',
    'updateInterfaceLit','updateInterfaceSat'
  ]);
  function resolveAction(name) {
    if (!name || !ALLOWED.has(name)) return null;
    var fn = window[name];
    return typeof fn === 'function' ? fn : null;
  }
  function dispatch(ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var el = t.closest('[data-' + ev.type + ']');
    if (!el) return;
    var name = el.getAttribute('data-' + ev.type);
    var fn = resolveAction(name);
    if (!fn) { if (name) console.warn('cypher: action not allowed/undefined:', ev.type, name); return; }
    var args = [];
    if (el.getAttribute('data-args')) { try { args = JSON.parse(el.getAttribute('data-args')); } catch (e) { args = []; } }
    fn.apply(el, args);
  }
  ['click', 'input', 'change'].forEach(function (type) { document.addEventListener(type, dispatch); });
  try { window.__ACTIONS = ALLOWED; } catch (e) {} // test hook: read-only view of the whitelist (a Set)

  // (4) initialize the calculator — must run before the database loads (menu construction)
  initCalc(true);

  // (5) auto-load the database (progressive: lite first, then full) — was the final inline block
  var ind = byId("dbLoadIndicator"); if (ind) ind.style.display = "inline";
  var _c = (typeof CALC_CONFIG !== "undefined") ? CALC_CONFIG : {};
  var _jsonUrl = _c.databaseJsonUrl || "db.json";
  var _txtUrl = _c.databaseTxtUrl || "db.txt";
  var _mode = _c.databaseMode || "auto";
  var _liteUrl = _c.databaseLiteJsonUrl || "db_lite.json";
  var _dbVer = _c.databaseVersion ? ("?v=" + _c.databaseVersion) : "";

  function _dbLoaded() {
    var i = byId("dbLoadIndicator"); if (i) i.style.display = "none";
    var amb = byId("autoMatchBtn");
    if (amb) { amb.classList.remove("hideValue"); if (!autoMatchEnabled) amb.classList.add("matchOff"); }
    if (typeof syncHltModeBtn === "function") syncHltModeBtn();
    applyUrlQuery(); // ?q= deep link — now that matching can run
  }
  function _fetchFull() {
    fetch(_jsonUrl + _dbVer)
      .then(function (r) { if (!r.ok) throw new Error("full db.json " + r.status); return r.json(); })
      .then(function (data) { swapToFullDB(data); })
      .catch(function (err) { console.log("Full DB unavailable (keeping lite):", err.message); });
  }
  if (_mode === "txt") {
    importFileAction(loadFile(_txtUrl), true); _dbLoaded();
  } else {
    fetch(_liteUrl + _dbVer)
      .then(function (r) { if (!r.ok) throw new Error("lite " + r.status); return r.json(); })
      .then(function (data) { loadPrecomputedDB(data); _dbLoaded(); _fetchFull(); })
      .catch(function () {
        fetch(_jsonUrl + _dbVer)
          .then(function (r) { if (!r.ok) throw new Error("db.json " + r.status); return r.json(); })
          .then(function (data) { loadPrecomputedDB(data); _dbLoaded(); })
          .catch(function () { importFileAction(loadFile(_txtUrl), true); _dbLoaded(); });
      });
  }
})();
