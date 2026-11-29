// =====================================================================
// Cypher Calculator Configuration (Default / Opensource)
// Copy this file to config.js and customize for your site.
// =====================================================================

var CALC_CONFIG = {

  // --- Branding ---
  siteName: "Cypher Calculator",                              // logo text
  siteTitle: "Cypher Calculator — Gematria",                  // browser tab title
  logoColor: "hsl(148, 60%, 45%)",                            // green (match code rain)
  logoGlow: "0 0 8px rgba(0,255,65,0.3), 0 0 16px rgba(0,255,65,0.15)",
  logoHoverMatrix: true,                                      // flip letters to matrix font on hover
  faviconUrl: "res/favicon.png",

  // Masthead text (display only; siteName/siteTitle keep their meaning everywhere else): a wordmark in the
  // logo letterforms plus a small lowercase descriptor beside it. Empty => the logo shows siteName alone.
  // Example: logoWordmark: "my brand", logoDescriptor: "cyphers",
  logoWordmark: "",
  logoDescriptor: "",

  // Parent brand: a small mark at the top-left of the page linking a parent site, built by calc/boot.js from
  // these values (DOM calls, never markup). imgUrl must be a path on this site (the CSP's img-src is 'self').
  // null/omitted => no mark. Example:
  // parentBrand: { url: "https://example.com", imgUrl: "res/my-mark.png", alt: "Example", width: 560, height: 111 },
  parentBrand: null,

  // --- Messages ---
  welcomeMessage: "loading cypher database...",
  loadedMessage: "{count} entries × {ciphers} cyphers ready",

  // --- Links ---
  siteUrl: "",
  githubUrl: "https://github.com/malonehunter/hyperdope-gematria",
  aboutLinks: [
    // Add your own links here:
    // { text: "My Site", url: "https://example.com" },
    { text: "GitHub", url: "https://github.com/malonehunter/hyperdope-gematria" },
  ],

  // --- Credits ---
  credits: [
    { name: "Saun-Virroco", role: "Original Gematro creator" },
    { name: "NetVoid", url: "https://cyphers.news/", role: "Preserved codebase & database" },
    { name: "Alektryon", url: "https://github.com/Alektryon", role: "Cipher contributions" },
    { name: "Hyperdope", url: "https://hyperdope.com", role: "Database overhaul & v2 architecture" },
  ],

  // --- Database ---
  databaseMode: "auto",           // "auto" tries db.json then db.txt | "json" | "txt"
  databaseJsonUrl: "db.json",           // full set — loaded in background
  databaseLiteJsonUrl: "db_lite.json",  // lite set (common ciphers) — loaded first for fast paint
  databaseTxtUrl: "db.txt",
  databaseVersion: 3,                   // bump on each db.json regen -> cache-busts the db fetch (?v=N); 3 = the v2.8.0 assets (135 columns)

  // --- Defaults ---
  autoMatchDesktop: true,
  autoMatchMobile: false,
  resultsPerPage: 12,
  newPhrasesOnTop: true,

  // Ciphers enabled by default on first load + "reset to defaults". Overrides the
  // enabled:true flags in ciphers.js. Empty => use ciphers.js defaults (classic 4).
  // Names must match ciphers.js exactly; keep every name in the lite db
  // (tools/generate_db_json.py LITE_CIPHERS) so it matches at first paint. Example:
  // defaultEnabledCiphers: ["Ordinal", "Reduction", "Reverse Ordinal", "Reverse Reduction"],
  defaultEnabledCiphers: [],

  // The cipher selected (pressed) on first load and after "Reset" then "Load": the word-breakdown
  // cipher and where a number query starts. Empty => the first enabled cipher; a name that is not
  // an enabled cipher falls back to it. A visitor's own selection is saved with their settings
  // (Save/Load, Export/Import) and wins over this on their later loads. Example:
  // defaultSelectedCipher: "Ordinal",
  defaultSelectedCipher: "",

  // Optional "Curated" preset button — a one-click extended loadout. Empty/omitted => no
  // button shown. Keep in sync with the lite db.json (tools/generate_db_json.py LITE_CIPHERS).
  // Example: recommendedCiphers: ["Ordinal", "Reduction", "Alphanumeric Qabbala", ...],
  recommendedCiphers: [],

  // --- Custom Cipher Categories ---
  // Group ciphers into custom menu sections. Ciphers are referenced by
  // their exact name from ciphers.js. They still appear in their original
  // category too — custom categories are convenience shortcuts.
  customCategories: [
    // Example: CCRU section for Anglossic Qabbala research
    // {
    //   name: "CCRU",
    //   ciphers: ["Alphanumeric Qabbala", "Synx", "Keypad"]
    // },
  ],

  // --- Cypher menu order ---
  // ciphers.js orders the Cyphers menu by category rank, alphabetises the grab-bag categories, then pins a few
  // ciphers to lead their category (cyphers.news' order, 2026-11-29); the enabled-ciphers strip and a multi-number
  // query follow it. The shipped lists live in ciphers.js; set a key here to override it (absent/empty = shipped):
  // cipherCategoryOrder: ["Base-4", "CCRU", "CCRU Extra", "Gematria", "Reverse", "Alphanumeric", "Archaic", "Extra",
  //   "Illuminati", "Latin", "Maths", "Thelemic", "Alchemology", "Cryptography", "Experimental", "Polygonal", "Languages", "Hebrew", "Greek"],
  // alphabeticalCategories: ["Languages", "Extra", "Experimental", "Maths", "Polygonal", "Archaic", "Cryptography", "Alphanumeric", "Alchemology", "CCRU Extra"],
  // pinnedCiphers: [{ category: "CCRU", names: ["Alphanumeric Qabbala", "Synx", "Standard", "Based Atlanteanism", "Based Atlanteanism Denovated"] }],
};
