"""Glossary links at the first use of each term in every chapter.

build.py calls link() on a chapter's body (the content of <main>, after the goals list is added and before the Russian
typography). site-src/glossary-links.json gives, for each glossary entry, a regular expression per language for the
words that name it ("en", "ru"), and optionally "en-before"/"ru-before" and "en-after"/"ru-after": a match is skipped
when the text just before it matches the first (anchored at its end) or the text just after it matches the second
(anchored at its start), which keeps homonyms out (Russian «ядро» of a tensor core, «поток команд», a «блок
«Предскажите»»). In a chapter the first match of each entry becomes a link to glossary.html#<entry>.

A match counts only in running prose: text inside a <p> or <li>, and not inside code, a link, a heading, a label, a
button, a caption, an element a script fills or reads (any element with an id, except the page frame), a gated
element (data-gate), the chapter's goals list, a Predict block with its answer, or an emphasised title (<i>, <cite>).
An entry whose definition states, or points to, the answer of a Predict is listed under "after" with that Predict's
id: it is linked only below the Predict, on its page, and in later chapters, never in an earlier one. An entry that a
page uses in another sense is listed under "not" for that page and language ("ru/reduction"). Entries that the page
already links by hand are left as they are.

The links are thinned as in the sister courses, so that a chapter stays readable. An entry listed under "common" (a
word every chapter uses, such as kernel or warp) is not linked. An entry listed under "tools" (the name of a library, tool or
project, such as cuBLAS, Triton or NCCL) is linked only in the first chapter that links it: after that it is noise, while
a borrowed term (coalescing, occupancy, stride) is linked at its first use in every chapter that does not explain it. An
"after" rule that never holds back a match is reported by dead_after(), so a rule that protects nothing does not pass
unnoticed. An entry is not linked in a chapter that its glossary
entry names under "See:", since that chapter explains it, unless it is listed under "home-ok": a term that the chapter
introduces and a reader meets before its explanation (scan, halo, peer access) is linked there too. At most "max" glossary links stand on a chapter page, hand
links included, the first ones in reading order of the English page; the Russian page links the same entries, so the
two stay alike. link() returns the links it made, for the build's report.
"""
import json
import re

SKIP_TAGS = {"a", "code", "pre", "script", "style", "svg", "button", "label", "select", "textarea", "option", "output",
             "h1", "h2", "h3", "h4", "h5", "h6", "summary", "figcaption", "kbd", "nav", "footer", "math", "dt",
             "i", "cite", "q", "table"}
SKIP_CLASSES = {"predict", "ans", "cg", "kv", "tag", "toc", "codebox", "run", "opts", "lbl", "cap", "eyebrow"}
VOID = {"br", "img", "input", "meta", "link", "hr", "wbr", "source", "col", "area", "base", "embed", "track", "param"}
FRAME = {"html", "body", "main", "header", "section", "article"}  # elements whose id says nothing about their text
MARKUP_RE = re.compile(r"(<script\b.*?</script>|<style\b.*?</style>|<!--.*?-->|<[^>]+>)", re.S | re.I)
PREDICT = re.compile(r'<div class="[^"]*\bpredict\b[^"]*"[^>]*\bid="([\w-]+)"')


def _attrs(tag):
    return dict(re.findall(r'([\w-]+)="([^"]*)"', tag))


def _top_alternatives(pattern):
    """The alternatives of a pattern at its top level, not inside a group."""
    alts, depth, cur, esc = [], 0, "", False
    for ch in pattern:
        if esc:
            cur, esc = cur + ch, False
            continue
        if ch == "\\":
            esc = True
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        elif ch == "|" and depth == 0:
            alts.append(cur)
            cur = ""
            continue
        cur += ch
    return alts + [cur]


def _compile(pattern):
    """A lower-case alternative also matches its capitalised form, and a space matches a non-breaking one."""
    alts = []
    for alt in _top_alternatives(pattern):
        if alt[:1].isalpha() and alt[:1].islower():
            alt = f"[{alt[0]}{alt[0].upper()}]" + alt[1:]
        alts.append(alt.replace(" ", "[ \u00a0]"))
    return re.compile(r"(?<![\w-])(?:" + "|".join(alts) + r")(?![\w-])")


class Linker:
    def __init__(self, cfg_path, predict_chapter, glossary_page, chapter_n=None):
        """predict_chapter: Predict id -> chapter number, for every Predict of the course; glossary_page: the source
        of the English glossary, whose "See:" lines name the chapters that explain each entry."""
        self.cfg = json.loads(cfg_path.read_text())
        self.pc = predict_chapter
        self.home = {g: set(re.findall(r'href="([\w-]+)\.html', see))
                     for g, see in re.findall(r'<div class="ge" id="(g-[\w-]+)">.*?<p class="gc">(.*?)</p>',
                                              glossary_page.read_text(), re.S)}
        self.errors = [f"glossary-links.json: 'after' names {p}, which is no Predict of the course"
                       for ps in self.cfg.get("after", {}).values() for p in ps if p not in predict_chapter]
        self.tools = set(self.cfg.get("tools", ()))
        # tool entry -> the chapter that introduces it: the earliest chapter its "See:" line names, else the first chapter
        # whose English page links it; later chapters do not link it
        chapter_n = chapter_n or {}
        self.tool_first = {g: min(chapter_n[s] for s in self.home.get(g, ()) if s in chapter_n)
                           for g in self.tools if any(s in chapter_n for s in self.home.get(g, ()))}
        self.blocked = set()  # (entry, Predict) pairs whose "after" rule held back a match

    def dead_after(self):
        """The "after" rules that never held back a match: the entry never occurred in linkable prose above its Predict or
        in an earlier chapter, so the rule protects nothing on the current pages. build.py prints them as warnings."""
        return [f"glossary-links.json: 'after' rule {g} / {p} never held back a link (dead rule)"
                for g, ps in self.cfg.get("after", {}).items() for p in ps if (g, p) not in self.blocked]

    def link(self, body, slug, n, lang, only=None):
        """only: the entries the English page linked, which the Russian page is limited to."""
        terms = {}
        for g, p in self.cfg["terms"].items():
            if (p.get(lang) and g not in self.cfg.get("common", ())
                    and (slug not in self.home.get(g, ()) or g in self.cfg.get("home-ok", ()))
                    and (only is None or g in only)):
                terms[g] = (_compile(p[lang]),
                            re.compile("(?:" + p[f"{lang}-before"].replace(" ", "[ \u00a0]") + ")$") if p.get(f"{lang}-before") else None,
                            re.compile("^(?:" + p[f"{lang}-after"].replace(" ", "[ \u00a0]") + ")") if p.get(f"{lang}-after") else None)
        for g in self.cfg.get("not", {}).get(f"{lang}/{slug}", []):
            terms.pop(g, None)
        hand = re.findall(r'href="glossary\.html#(g-[\w-]+)"', body)  # linked by hand on this page
        for g in hand:
            terms.pop(g, None)
        # a tool or project name (cuBLAS, Triton, NCCL...) is linked in the first chapter that links it and not again
        for g in [g for g in terms if g in self.tools and self.tool_first.get(g, n) < n]:
            terms.pop(g)
        # "max-page" raises the cap for one page, for a chapter that introduces many terms of its own
        cap = self.cfg.get("max-page", {}).get(f"{lang}/{slug}", self.cfg.get("max", 10 ** 6)) - len(set(hand))
        after = self.cfg.get("after", {})
        passed = set()

        def allowed(g):
            return all(self.pc.get(p, 10 ** 6) < n or (self.pc.get(p) == n and p in passed) for p in after.get(g, ()))

        out, made, stack = [], [], []
        for tok in MARKUP_RE.split(body):
            if not tok:
                continue
            if tok.startswith("<"):
                out.append(tok)
                m = re.match(r"<(/?)([a-zA-Z][\w-]*)", tok)
                if not m or m.group(2).lower() in ("script", "style"):  # whole elements, one token each
                    continue
                name = m.group(2).lower()
                if m.group(1):  # an end tag closes the innermost open element of its name
                    for i in range(len(stack) - 1, -1, -1):
                        if stack[i][0] == name:
                            for _, a in stack[i:]:
                                if "predict" in a.get("class", "").split() and a.get("id"):
                                    passed.add(a["id"])
                            del stack[i:]
                            break
                elif name not in VOID and not tok.endswith("/>"):
                    stack.append((name, _attrs(tok)))
                continue
            ok = any(nm in ("p", "li") for nm, _ in stack) and not any(
                nm in SKIP_TAGS or SKIP_CLASSES & set(a.get("class", "").split()) or "data-gate" in a
                or (a.get("id") and nm not in FRAME) for nm, a in stack)
            pos = 0
            while ok and terms and len(made) < cap:
                best = None
                for g, (rx, nb, na) in terms.items():
                    if not allowed(g):
                        mm = rx.search(tok, pos)
                        if mm and not ((nb and nb.search(tok[:mm.start()])) or (na and na.search(tok[mm.end():]))):
                            for pr in after.get(g, ()):
                                if not (self.pc.get(pr, 10 ** 6) < n or (self.pc.get(pr) == n and pr in passed)):
                                    self.blocked.add((g, pr))
                        continue
                    start = pos
                    while True:
                        m = rx.search(tok, start)
                        if not m:
                            break
                        if (nb and nb.search(tok[:m.start()])) or (na and na.search(tok[m.end():])):
                            start = m.end()
                            continue
                        break
                    if m and (best is None or (m.start(), -len(m.group(0))) < (best[1].start(), -len(best[1].group(0)))):
                        best = (g, m)
                if best is None:
                    break
                g, m = best
                out.append(tok[pos:m.start()] + f'<a href="glossary.html#{g}">{m.group(0)}</a>')
                made.append({"lang": lang, "slug": slug, "entry": g, "text": m.group(0),
                             "before": re.sub(r"\s+", " ", tok[max(0, m.start() - 60):m.start()]),
                             "after": re.sub(r"\s+", " ", tok[m.end():m.end() + 40]),
                             "predicts_above": [p for p in PREDICT.findall(body) if p in passed]})
                del terms[g]
                if g in self.tools and only is None:
                    self.tool_first[g] = min(self.tool_first.get(g, n), n)
                pos = m.end()
            out.append(tok[pos:])
        return "".join(out), made
