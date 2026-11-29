#!/usr/bin/env python3
"""
Complete cipher engine — parses ALL ciphers from ciphers.js and scores entries.
Only applies English-alphabet ciphers (a table that maps a-z) to English text; wheel ciphers (string values) are skipped.
"""

import re
import json
import os


def _strip_js_comments(s):
    """Remove // and /* */ comments outside string literals (text only; nothing is executed)."""
    out, i, n, in_str = [], 0, len(s), None
    while i < n:
        c = s[i]
        if in_str:
            out.append(c)
            if c == "\\" and i + 1 < n:
                out.append(s[i + 1]); i += 2; continue
            if c == in_str:
                in_str = None
            i += 1; continue
        if c in "\"'`":
            in_str = c; out.append(c); i += 1; continue
        if s.startswith("//", i):
            j = s.find("\n", i); i = n if j == -1 else j; continue
        if s.startswith("/*", i):
            j = s.find("*/", i + 2); i = n if j == -1 else j + 2; continue
        out.append(c); i += 1
    return "".join(out)


def _split_args(s):
    """Split a JS argument list at depth-0 commas, respecting strings, [], {} and ()."""
    args, depth, cur, in_str, i = [], 0, [], None, 0
    while i < len(s):
        c = s[i]
        if in_str:
            cur.append(c)
            if c == "\\" and i + 1 < len(s):
                cur.append(s[i + 1]); i += 2; continue
            if c == in_str:
                in_str = None
            i += 1; continue
        if c in "\"'`":
            in_str = c; cur.append(c); i += 1; continue
        if c in "([{":
            depth += 1
        elif c in ")]}":
            depth -= 1
        if c == "," and depth == 0:
            args.append("".join(cur).strip()); cur = []; i += 1; continue
        cur.append(c); i += 1
    if "".join(cur).strip():
        args.append("".join(cur).strip())
    return args


def _js_literal(tok):
    """A JS literal → Python: numbers, true/false/null, "strings", [arrays]; an {object} (a derivation) → None."""
    import ast
    tok = tok.strip()
    if tok in ("true", "false", "null", "undefined"):
        return {"true": True, "false": False, "null": None, "undefined": None}[tok]
    if tok.startswith("{"):
        return None
    if tok.startswith('"'):
        return json.loads(tok)
    if tok.startswith("'"):
        return ast.literal_eval(tok)
    if tok.startswith("["):
        inner = tok[1:-1].strip()
        return [_js_literal(x) for x in _split_args(inner)] if inner else []
    return float(tok) if ("." in tok or "e" in tok.lower()) else int(tok)


def parse_ciphers_js(filepath):
    """Parse every `new cipher(...)` in ciphers.js (text only, never executed) into cipher dicts.
    Accepts 7–12 arguments (name, category, H, S, L, charcodes, values, diacritics, enabled, caseSensitive,
    derivation, ignoreDigits). Skips a "wheel" cipher (string values, symbol output): it has no numeric sum."""
    with open(filepath, "r", encoding="utf-8") as f:
        content = _strip_js_comments(f.read())

    ciphers = []
    pos = 0
    while True:
        start = content.find("new cipher(", pos)
        if start == -1:
            break
        i, depth, in_str = start + len("new cipher("), 1, None
        while i < len(content) and depth > 0:
            c = content[i]
            if in_str:
                if c == "\\":
                    i += 2; continue
                if c == in_str:
                    in_str = None
            elif c in "\"'`":
                in_str = c
            elif c in "([{":
                depth += 1
            elif c in ")]}":
                depth -= 1
            i += 1
        pos = i
        try:
            args = [_js_literal(a) for a in _split_args(content[start + len("new cipher("):i - 1])]
        except (ValueError, SyntaxError, json.JSONDecodeError):
            continue  # not a literal definition — e.g. `new cipher(def[0], …)` inside the merge code at the end of the file
        if len(args) < 7 or not isinstance(args[0], str) or not isinstance(args[1], str):
            continue
        chars, vals = args[5], args[6]
        if not isinstance(chars, list) or not isinstance(vals, list) or len(chars) != len(vals):
            continue
        if any(not isinstance(v, (int, float)) or isinstance(v, bool) for v in vals):
            continue  # wheel cipher (string values) — no numeric value to precompute
        chars = [int(x) for x in chars]
        vals = [int(v) if float(v).is_integer() else v for v in vals]
        ciphers.append({
            "name": args[0],
            "category": args[1],
            "char_codes": chars,
            "values": vals,
            "char_map": dict(zip(chars, vals)),
            "diacritics": args[7] if len(args) > 7 and args[7] is not None else True,
            "enabled": args[8] if len(args) > 8 and args[8] is not None else False,
            "case_sensitive": args[9] if len(args) > 9 and args[9] is not None else False,
        })
    return ciphers


def filter_english_ciphers(ciphers):
    """Keep only ciphers that map the standard English lowercase letters (a-z, codes 97-122): a table of another
    script (Hebrew, Greek, Arabic, Cyrillic, Armenian, runes, …) scores 0 on English text and gets no db column.
    Decided by the table itself, not the category name."""
    return [c for c in ciphers if any(97 <= code <= 122 for code in c["char_codes"])]


def compute_value(text, cipher):
    """Compute gematria value of text using given cipher."""
    char_map = cipher["char_map"]
    total = 0
    for ch in text:
        lowered = ch.lower() if not cipher.get("case_sensitive") else ch
        if len(lowered) != 1:
            continue
        code = ord(lowered)
        if code in char_map:
            total += char_map[code]
    return total


# Singleton: loaded ciphers
_CIPHERS = None
_CIPHERS_PATH = os.path.join(os.path.dirname(__file__), "..", "calc", "ciphers.js")


def get_ciphers():
    global _CIPHERS
    if _CIPHERS is None:
        all_ciphers = parse_ciphers_js(_CIPHERS_PATH)
        _CIPHERS = filter_english_ciphers(all_ciphers)
    return _CIPHERS


def score_all_ciphers(text):
    """Score text against ALL English ciphers. Returns dict of cipher_name -> value."""
    ciphers = get_ciphers()
    return {c["name"]: compute_value(text, c) for c in ciphers}


def score_entry_full(text, hot_numbers=None):
    """Score entry with all ciphers and check against hot numbers.
    Returns dict with values, hits, and significance score."""
    values = score_all_ciphers(text)

    if hot_numbers is None:
        hot_numbers = DEFAULT_HOT_NUMBERS

    hits = {}
    significance = 0
    for cipher_name, val in values.items():
        if val in hot_numbers:
            tier = hot_numbers[val]
            if tier not in hits:
                hits[tier] = []
            hits[tier].append((cipher_name, val))
            significance += 10 if tier == "t1" else 3

    return {
        "values": values,
        "hits": hits,
        "significance": significance,
    }


# Will be updated after book extraction completes
DEFAULT_HOT_NUMBERS = {}
# Build from tiers
_T1 = {11, 13, 22, 26, 27, 33, 38, 39, 42, 47, 52, 58, 62, 66, 69, 73, 74,
       77, 88, 93, 99, 101, 108, 112, 119, 137, 147, 153, 156, 174, 187,
       201, 206, 216, 227, 260, 314, 322, 333, 351, 444, 555, 666, 777,
       888, 911, 999, 1776}
_T2 = {3, 5, 7, 9, 12, 17, 19, 23, 28, 30, 32, 35, 36, 37, 40, 44, 46,
       48, 49, 50, 51, 53, 55, 56, 57, 59, 60, 61, 63, 64, 65, 67, 68,
       70, 71, 72, 75, 76, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 89,
       90, 91, 92, 94, 95, 96, 97, 98, 100, 104, 105, 106, 107, 110,
       113, 116, 117, 118, 120, 121, 123, 128, 131, 133, 139, 142, 144,
       149, 150, 151, 155, 157, 159, 160, 163, 166, 169, 170, 173, 175,
       177, 180, 188, 189, 191, 193, 196, 199, 200, 203, 209, 211, 212,
       213, 218, 223, 229, 233, 239, 241, 243, 246, 249, 252, 253, 257,
       263, 269, 271, 277, 281, 283, 293, 307, 311, 313, 317, 331, 337,
       347, 349, 353, 359, 367, 373, 379, 383, 389, 397}

for n in _T1:
    DEFAULT_HOT_NUMBERS[n] = "t1"
for n in _T2:
    if n not in DEFAULT_HOT_NUMBERS:
        DEFAULT_HOT_NUMBERS[n] = "t2"


if __name__ == "__main__":
    ciphers = get_ciphers()
    print(f"Loaded {len(ciphers)} English-applicable ciphers:\n")
    for c in ciphers:
        print(f"  {c['name']:30s} [{c['category']}]")

    print(f"\n--- Sample scoring ---")
    test_words = ["God", "Masonry", "Jesus", "Freemason", "English", "Gematria",
                  "Bible", "asdfghjkl", "Climate Change Hoax"]
    for word in test_words:
        result = score_entry_full(word)
        # Show only the 4 base ciphers + any ciphers that hit hot numbers
        base = {k: v for k, v in result["values"].items()
                if k in ("Ordinal", "Reduction", "Reverse Ordinal", "Reverse Reduction")}
        base_str = ", ".join(f"{k}={v}" for k, v in base.items())
        hit_count = sum(len(v) for v in result["hits"].values())
        print(f"  {word:30s} sig={result['significance']:>3}  base:[{base_str}]  hot_hits={hit_count}")
