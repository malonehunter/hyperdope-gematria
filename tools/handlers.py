#!/usr/bin/env python3
"""handlers.py — convert event-handler syntax both ways between this tree's delegated data-* form and
the inline on*= form of the 2023 engine (NetVoid's tree and other forks).

  data form   (this repo; calc/boot.js dispatches it):  <x data-click="name" data-args="[1,&quot;a&quot;]">
  inline form (the 2023 engine):                        <x onclick="name(1, &quot;a&quot;)">

Usage
  python3 tools/handlers.py check     <file>...            list every inline on*= handler left; exit 1 if any
  python3 tools/handlers.py to-data   <file>... [-o DIR]   inline → data-*   (in place, or written under DIR)
  python3 tools/handlers.py to-inline <file>... [-o DIR]   data-* → inline   (for a patch to an inline-handler tree)
  python3 tools/handlers.py whitelist <file>...            the action names a tree's data-* markup uses (for ALLOWED)

What converts mechanically: on{click,input,change}="name(args)" — ONE call with literal arguments (numbers,
booleans, &quot;strings&quot;, and the JS string-concatenation breaks the menus use, e.g. changeIndLetter('+i+')).
Everything else is reported and left as it is — a composite expression (two statements, an assignment,
event.stopPropagation()) needs a named wrapper function (the data form runs whitelisted names only), and arguments
quoted with &#39; are not JSON. The report names the wrapper this tree uses for the known ones.
Works on the JS source text (the menus build their markup in string literals) and on HTML.
"""
import argparse
import pathlib
import re
import sys

EVENTS = ("click", "input", "change")

# composite inline expressions this tree replaced with named wrappers (the 2023 engine → here)
KNOWN_WRAPPERS = {
    "encOddLength = !encOddLength": "toggleEncOddLength",
    'encPrevAlphStr = document.getElementById(&quot;encAlphabetBox&quot;).value': "syncEncAlphabet",
    'encPrevExcLetStr = document.getElementById(&quot;encExcludeBox&quot;).value': "syncEncExclude",
    'encPrevVowStr = document.getElementById(&quot;encVowelsBox&quot;).value': "syncEncVowels",
    'encSylMaxPhrases = document.getElementById(&quot;encMaxPhrases&quot;).value': "syncEncMaxPhrases",
    "removeActiveFilter();displayCipherCatDetailed(cCat[0]);": "clearFilterShowFirstCat",
    "event.stopPropagation();clearDatabaseQueryTable()": "clearDatabaseQueryTable (+ the #queryCloseBtn guard in init-variables.js)",
}
KNOWN_PREFIXES = {
    "download(&#39;": "downloadPreviewImage (reads _printPreview; export.js)",
    "openImageWindow(&#39;": "refreshPreviewImage (reads _printPreview; export.js)",
}

INLINE_OPEN = re.compile(r'\bon(click|input|change)="')
# one call: name(args) up to the FIRST )" — args may span JS concatenation across lines (see calc.js toggleCipher)
INLINE_CALL = re.compile(r'\bon(click|input|change)="([A-Za-z_$][\w$]*)\((.*?)\)"', re.S)
ANY_INLINE = re.compile(r'\bon[a-z]+="([^"\n]*)"')
DATA_ATTR = re.compile(r'\bdata-(click|input|change)="([A-Za-z_$][\w$]*)"(?: data-args="\[(.*?)\]")?', re.S)


def line_of(text, pos):
    return text.count("\n", 0, pos) + 1


HTML_COMMENT = re.compile(r"<!--.*?-->", re.S)


def is_comment_line(text, pos):
    """A // JS comment line, or inside an HTML <!-- --> comment (index.html keeps the 2023 <body onload> as one)."""
    start = text.rfind("\n", 0, pos) + 1
    if text[start:pos].lstrip().startswith("//"):
        return True
    return any(m.start() <= pos < m.end() for m in HTML_COMMENT.finditer(text))


def mechanical(args):
    """True when the argument text is safe to carry as a JSON array: no &#39;-quoted strings (not JSON) and no
    second statement (a ';' outside the HTML entities, which carry one of their own: &quot; &#39;)."""
    bare = re.sub(r"&[#\w]+;", "", args)
    return "&#39;" not in args and ";" not in bare


def compact(args):
    # prod's data-args are written compact: no space after a comma (also inside the concatenated segments)
    return re.sub(r",\s+", ",", args.strip())


def to_data(text, report, path):
    out, pos, changed = [], 0, 0
    for m in INLINE_OPEN.finditer(text):
        if m.start() < pos:
            continue
        if is_comment_line(text, m.start()):
            continue
        call = INLINE_CALL.match(text, m.start())
        if call and mechanical(call.group(3)):
            ev, name, args = call.group(1), call.group(2), call.group(3)
            out.append(text[pos:m.start()])
            out.append('data-%s="%s"' % (ev, name))
            if args.strip():
                out.append(' data-args="[%s]"' % compact(args))
            pos = call.end()
            changed += 1
        else:
            raw = ANY_INLINE.match(text, m.start())
            expr = raw.group(1) if raw else text[m.start():m.start() + 80].replace("\n", "⏎")
            hint = KNOWN_WRAPPERS.get(expr)
            if not hint:
                for k, v in KNOWN_PREFIXES.items():
                    if expr.startswith(k):
                        hint = v
            report.append("%s:%d  manual: %s%s" % (path, line_of(text, m.start()), expr[:110], ("  → wrapper: " + hint) if hint else ""))
    out.append(text[pos:])
    return "".join(out), changed


def to_inline(text, report, path):
    out, pos, n = [], 0, 0
    for m in DATA_ATTR.finditer(text):
        if is_comment_line(text, m.start()):  # commented-out markup stays as it is (symmetric with to_data)
            continue
        ev, name, args = m.group(1), m.group(2), m.group(3)
        out.append(text[pos:m.start()])
        out.append('on%s="%s(%s)"' % (ev, name, args if args is not None else ""))
        pos = m.end()
        n += 1
    out.append(text[pos:])
    return "".join(out), n


def check(text, path):
    found = []
    for m in re.finditer(r'\bon[a-z]+="', text):
        if is_comment_line(text, m.start()):
            continue
        raw = ANY_INLINE.match(text, m.start())
        expr = raw.group(0) if raw else text[m.start():m.start() + 60].replace("\n", "⏎") + "…"
        found.append("%s:%d  %s" % (path, line_of(text, m.start()), expr[:120]))
    return found


def whitelist(text):
    return {m.group(2) for m in DATA_ATTR.finditer(text)}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("mode", choices=["check", "to-data", "to-inline", "whitelist"])
    ap.add_argument("files", nargs="+")
    ap.add_argument("-o", "--out-dir", help="write converted files under this directory (same basenames) instead of in place")
    a = ap.parse_args()

    report, names, remaining, total = [], set(), [], 0
    for f in a.files:
        p = pathlib.Path(f)
        text = p.read_text(encoding="utf-8")
        if a.mode == "check":
            remaining += check(text, f)
            continue
        if a.mode == "whitelist":
            names |= whitelist(text)
            continue
        new, n = (to_data if a.mode == "to-data" else to_inline)(text, report, f)
        total += n
        if new != text:
            dest = (pathlib.Path(a.out_dir) / p.name) if a.out_dir else p
            if a.out_dir:
                dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(new, encoding="utf-8")
        elif a.out_dir:
            (pathlib.Path(a.out_dir) / p.name).write_text(text, encoding="utf-8")
        print("%s: %d handler(s) converted" % (f, n))

    if a.mode == "check":
        for line in remaining:
            print(line)
        print("%d inline handler(s)" % len(remaining))
        sys.exit(1 if remaining else 0)
    if a.mode == "whitelist":
        print(",".join("'%s'" % n for n in sorted(names)))
        print("%d names" % len(names))
        return
    if report:
        print("\nleft as-is (needs a named wrapper or hand conversion):")
        for line in report:
            print("  " + line)
    print("total: %d converted, %d left" % (total, len(report)))


if __name__ == "__main__":
    main()
