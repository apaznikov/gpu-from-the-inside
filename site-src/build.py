#!/usr/bin/env python3
"""Generate the site into docs/ (English) and docs/ru/ (Russian).

Page sources are HTML fragments in site-src/pages/<lang>/<slug>.html whose first
line is a JSON comment with page metadata. The build expands these directives:

  <codefile src="programs/..." lang="cuda" lines="10-30">  code shown from the file that runs
  <pre data-lang="wgsl">...</pre>                          inline code, highlighted
  <runlog src="runs/<date>/<file>" lines="1-20">            a recorded run, copied verbatim

It refuses to build when a file a directive names is missing, when two languages
disagree on the set of pages, or when the output contains a local path.
Recorded tables from runs/ go to docs/data.js for the widgets. runs/ holds one folder per recording session; a
file name found in several folders comes from the newest of them (record_index).
"""
import html
import json
import os
import pathlib
import re
import shutil
import sys

import contents
import gates
import glosslink
from highlight import WRAP, highlight, wrap_lines

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "site-src"
# The site is built into a temporary folder beside its destination, checked there, and swapped in only when every
# check has passed: a refused build leaves the published folder exactly as it was.
FINAL = pathlib.Path(os.environ["OUT_DIR"]).resolve() if os.environ.get("OUT_DIR") else ROOT / "docs"
OUT = FINAL.with_name("." + FINAL.name + "-build")
REPO = "https://github.com/apaznikov/gpu-from-the-inside"
LANGS = ["en", "ru"]
EXTRA = ["exercises", "glossary", "instructors"]
FONTS = ("https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700"
         "&family=Onest:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap")
# Host-specific patterns stay out of the repository: one regex per line in .leak-patterns.
_local = ROOT / ".leak-patterns"
LEAKS = [re.compile(p) for p in (r"/home/\w+", r"\bscratchpad\b") +
         tuple(l.strip() for l in (_local.read_text().splitlines() if _local.exists() else [])
               if l.strip() and not l.startswith("#"))]

errors = []
RECORDS = {}  # record file name -> the run folder that supplies it (record_index)
GLOSS_LINKS = []  # the glossary links the build made, for GLOSS_REPORT=<file>
GLOSS_CHOSEN = {}  # slug -> the entries the English page linked; the Russian page links the same ones
PARTIAL = os.environ.get("PARTIAL") == "1"  # skip missing pages while chapters are being written


# The footer's line to the author's other courses and homepage. The same list is in every course's
# build.py (gpu-from-the-inside, compiling-neural-networks, memory-safety-in-hardware): a new course
# goes into all of them, with its name in i18n "courseNames". The homepage's Teaching section is the
# full list (HOME + teaching/).
HOME = "https://apaznikov.github.io/"
COURSES = [("gpu-from-the-inside", HOME + "gpu-from-the-inside/", "GPU from the inside"),
           ("compiling-neural-networks", HOME + "compiling-neural-networks/", "Compiling neural networks"),
           ("memory-safety-in-hardware", "https://edu.kisp-lab.org/memory-safety-in-hardware/",
            "Memory Safety with Hardware Capabilities")]
ME = "gpu-from-the-inside"


def more_courses(T, lang):
    sub = "ru/" if lang == "ru" else ""
    names = T.get("courseNames", {})
    links = " · ".join(f'<a href="{url}{sub}">{names.get(slug, en)}</a>' for slug, url, en in COURSES if slug != ME)
    return '<p class="more">' + T["moreCourses"].format(links=links, all=HOME + "teaching/", home=HOME) + "</p>"


def fail(msg):
    errors.append(msg)


def all_runs():
    return sorted(p for p in (ROOT / "runs").glob("*") if p.is_dir())


def record_index():
    """Every record file of every run folder, by file name: the newest folder that holds a name supplies it. The
    folders add files beside each other (the 2026-12-20 run adds programs the 2026-12-12 run did not have and replaces
    none of its files), so a name found in two folders is a rerun, and the build says which folder it took."""
    idx = {}
    for run in all_runs():
        for f in sorted(run.iterdir()):
            if f.is_file() and f.suffix in (".tsv", ".txt", ".ptx", ".sass"):
                if f.name in idx:
                    print(f"note: runs/{run.name}/{f.name} replaces runs/{idx[f.name].name}/{f.name}", file=sys.stderr)
                idx[f.name] = run
    return idx


def parse_tsv(path, text=None):
    """A record: '# key<TAB>value' meta lines, then 'table<TAB>name', a header, rows."""
    meta, tables, cur, head = {}, {}, None, None
    for line in (path.read_text() if text is None else text).splitlines():
        if not line.strip():
            continue
        f = line.split("\t")
        if line.startswith("# "):
            meta[f[0][2:]] = f[1] if len(f) > 1 else ""
        elif f[0] == "table":
            cur, head = f[1], None
            tables[cur] = []
        elif head is None:
            head = f
        else:
            row = {}
            for k, v in zip(head, f):
                try:
                    row[k] = int(v) if re.fullmatch(r"-?\d+", v) else float(v)
                except ValueError:
                    row[k] = v
            tables[cur].append(row)
    return meta, tables


def parse_harness(path):
    """An assignment harness's output (runs/<date>/assignments_<name>_<variant>.txt): build.sh's lines and its exit
    status (from the run 2026-12-20b on), the harness's FAIL lines, the record in the .tsv form, the verdict line and the exit
    status that run-extra.sh appends. All but the record go to meta (build, build_exit, fail, verdict, exit); a build
    that build.sh rejected has no record."""
    lines, fails, verdict, code, build, build_code = [], [], None, None, [], None
    for line in path.read_text().splitlines():
        if line.startswith("build: "):  # build.sh's own lines (from the run 2026-12-20b on)
            build.append(line[7:])
        elif re.fullmatch(r"build exit \d+", line):
            build_code = int(line.split()[2])
        elif line.startswith("FAIL: "):
            fails.append(line[6:])
        elif line.startswith("verdict\t"):
            verdict = line.split("\t", 1)[1]
        elif re.fullmatch(r"exit \d+", line):
            code = int(line.split()[1])
        else:
            lines.append(line)
    meta, tables = parse_tsv(path, "\n".join(lines))  # parsed from memory: the run folder is never written to
    meta.update({"fail": fails, "verdict": verdict, "exit": code, "build": build, "build_exit": build_code})
    return meta, tables


def data_js():
    """window.REC: one entry per record file (.tsv, and the assignment harnesses' .txt), each with the run folder it
    came from, so a page can name the date of what it shows."""
    rec = {}
    for name, run in sorted(RECORDS.items()):
        p = run / name
        if p.suffix == ".tsv":
            meta, tables = parse_tsv(p)
        elif p.suffix == ".txt" and name.startswith("assignments_"):
            meta, tables = parse_harness(p)
        else:
            continue
        rec[p.stem] = {"run": run.name, "meta": meta, "tables": tables}
    return "window.REC=" + json.dumps(rec, separators=(",", ":")) + ";\n"


def slice_lines(text, spec, gap="…"):
    if not spec:
        return text.rstrip("\n")
    lines = text.splitlines()
    out = []
    for part in spec.split(","):
        a, _, b = part.partition("-")
        if not 1 <= int(a) <= int(b or a) <= len(lines):
            raise ValueError(f"lines {part} are outside the file's {len(lines)} lines")
        if out:
            out.append(gap)
        out += lines[int(a) - 1:int(b or a)]
    return "\n".join(out)


def wrap_attrs(lang):
    return f' class="wrap" style="--h:{WRAP[lang]}"' if lang in WRAP else ""


def codebox(code, lang, label, href, T, pid=None):
    idattr = f' id="{pid}"' if pid else ""
    bar = f'<span>{label}</span>' if not href else f'<a href="{href}">{html.escape(label)}</a>'
    body = highlight(code, lang)
    if lang in WRAP:
        body = wrap_lines(body)
    return (f'<div class="codebox"><div class="bar">{bar}<button class="copy" type="button">{T["copy"]}</button></div>'
            f'<pre{idattr}{wrap_attrs(lang)}><code class="lang-{lang}">{body}</code></pre></div>')


def attrs(s):
    return dict(re.findall(r'(\w[\w-]*)="([^"]*)"', s))


def expand(body, T, page):
    def codefile(m):
        a = attrs(m.group(1))
        p = ROOT / a["src"]
        if not p.exists():
            fail(f"{page}: codefile {a['src']} missing")
            return ""
        try:
            code = slice_lines(p.read_text(), a.get("lines"), "# …" if a.get("lang") in ("python", "py") else "// …")
        except ValueError as e:
            fail(f"{page}: codefile {a['src']}: {e}")
            return ""
        label = a["src"] + (f' · {a["lines"]}' if a.get("lines") else "")
        href = f'{REPO}/blob/main/{a["src"]}' + (f'#L{a["lines"].split("-")[0]}' if a.get("lines") else "")
        return codebox(code, a.get("lang", "cuda"), label, href, T)

    def inline(m):
        a = attrs(m.group(1))
        code = html.unescape(m.group(2)).strip("\n")
        return codebox(code, a.get("data-lang", ""), a.get("data-label", a.get("data-lang", "")), None, T, a.get("id"))

    def runlog(m):
        a = attrs(m.group(1))
        src = a["src"]
        if src.startswith("runs/latest/"):
            # the newest run folder that holds this file (record_index); its date labels the listing
            run = RECORDS.get(src[len("runs/latest/"):])
            src = f"runs/{run.name}/" + src[len("runs/latest/"):] if run else src
        p = ROOT / src
        if not p.exists():
            fail(f"{page}: runlog {src} missing")
            return ""
        try:
            text = slice_lines(p.read_text(), a.get("lines"))
        except ValueError as e:
            fail(f"{page}: runlog {src}: {e}")
            return ""
        meta, _ = parse_tsv(p) if p.suffix == ".tsv" else ({}, {})
        dev = meta.get("device", a.get("device", ""))
        date = src.split("/")[1]
        lab = T["recordedOn"].format(html.escape(dev), date) if dev else date
        return (f'<div class="run"><div class="rh"><span><span class="tag rec">{T["recorded"]}</span> {lab}</span>'
                f'<a href="{REPO}/blob/main/{src}">{T["rawRecord"]}: {html.escape(p.name)}</a></div>'
                f'<pre><code>{highlight(text, a["lang"]) if a.get("lang") else html.escape(text)}</code></pre></div>')

    body = re.sub(r"<codefile\b([^>]*)/?>(?:</codefile>)?", codefile, body)
    body = re.sub(r"<pre\b([^>]*data-lang=[^>]*)>(.*?)</pre>", inline, body, flags=re.S)
    body = re.sub(r"<runlog\b([^>]*)/?>(?:</runlog>)?", runlog, body)
    return body


# The learning objectives, one list per chapter in site-src/objectives.json, are the single source of two things: the
# table on the instructors' page (its <!--objectives--> placeholder) and the short "After this chapter you can" list
# each chapter shows under the lead of its hero. An item is a fragment that completes both "The student can" and
# "you can"; the build adds the numbers (chapter.item, from chapters.json) and the punctuation. A chapter whose page
# exists needs its entry here: the build refuses it otherwise (PARTIAL=1 only warns), so a new chapter, such as 14 or
# 15, adds its objectives to this file and nowhere else.
OBJECTIVES = {o["slug"]: o["items"] for o in json.loads((SRC / "objectives.json").read_text())}


def objective_items(items, lang, n=None):
    out = []
    for i, it in enumerate(items):
        num = f'<span class="on">{n}.{i + 1}</span> ' if n is not None else ""
        out.append(f'<li>{num}{it[lang]}{"." if i == len(items) - 1 else ";"}</li>')
    return "".join(out)


def objectives_rows(lang, chapters, T):
    return "\n".join(
        f'<tr><td data-l="{T["objChapter"]}"><a href="{c["slug"]}.html">{c["n"]}. {html.escape(c[lang][0])}</a></td>'
        f'<td data-l="{T["objCan"]}"><ol>{objective_items(OBJECTIVES[c["slug"]], lang, c["n"])}</ol></td></tr>'
        for c in chapters if c["slug"] in OBJECTIVES)


def chapter_goals(body, slug, T, lang, page):
    """The chapter's objectives as a short list under the last lead paragraph of its hero, which is above every
    Predict of the page. The markup is the one the sister courses use (div.cg, h2.cg-h); the heading has no id, so it
    stays out of the "On this page" row."""
    hero = re.search(r'<header class="band hero"[^>]*>.*?</header>', body, re.S)
    leads = list(re.finditer(r'<p class="lead"[^>]*>.*?</p>', hero.group(0), re.S)) if hero else []
    if not leads:
        fail(f"{page}: no lead paragraph in the hero to put the chapter's goals under")
        return body
    at = hero.start() + leads[-1].end()
    pred = re.search(r'class="[^"]*\bpredict\b', body)
    if pred and pred.start() < at:
        fail(f"{page}: a Predict comes before the chapter's goals")
    block = (f'\n<div class="cg"><h2 class="cg-h">{T["goalsTitle"]}</h2>'
             f'<ul>{objective_items(OBJECTIVES[slug], lang)}</ul></div>')
    return body[:at] + block + body[at:]


def toc(body, T):
    items = re.findall(r'<h2 id="([\w-]+)"[^>]*>(.*?)</h2>', body, re.S)
    if len(items) < 2:
        return ""
    links = "".join(f'<a href="#{i}">{re.sub("<[^>]+>", "", t)}</a>' for i, t in items)
    return f'<nav class="toc" aria-label="{T["onThisPage"]}"><div class="w">{links}</div></nav>'


CYR = re.compile(r"[А-Яа-яЁё]")


def code_lang_en(doc):
    """On a Russian page, code and records with no Cyrillic in them are English: lang="en" and translate="no", so a
    Russian voice does not read identifiers in Russian phonetics. Code with Russian comments keeps the page language."""
    def tag(m):
        el, attrs, inner = m.group(1), m.group(2), m.group(3)
        if "lang=" in attrs or CYR.search(re.sub(r"<[^>]+>", "", inner)):
            return m.group(0)
        return f'<{el}{attrs} lang="en" translate="no">{inner}</{el}>'
    return re.sub(r"<(pre|code)(\b[^>]*)>(.*?)</\1>", tag, doc, flags=re.S)


def options_a11y(body):
    """Answer options of a Predict or a multiple-choice item, for screen readers: a hidden ". " after the letter, so
    "A" and the option are not read as one word; aria-pressed="false" from the start; and the .opts group labelled by
    its question (the Predict's first <p>, or the item's h3), which gets an id if it has none."""
    body = re.sub(r'(<button class="btn"(?![^>]*aria-pressed)[^>]*data-o="[a-z]")([^>]*>)<b>([A-Z])</b>(?!<span class="vh">)',
                  r'\1 aria-pressed="false"\2<b>\3</b><span class="vh">. </span>', body)
    n = [0]

    def group(m):
        block = m.group(0)
        if 'role="group"' in block:
            return block
        q = re.search(r'<(p|h3)\b([^>]*)>', block[block.find('>') + 1:])
        if not q:
            return block
        n[0] += 1
        qid = re.search(r'\bid="([^"]+)"', q.group(2))
        if qid:
            qid = qid.group(1)
        else:
            qid = f"optq{n[0]}"
            start = block.find('>') + 1 + q.start()
            tag = q.group(0)
            block = block[:start] + tag[:-1] + f' id="{qid}">' + block[start + len(tag):]
        return block.replace('<div class="opts">', f'<div class="opts" role="group" aria-labelledby="{qid}">', 1)
    return re.sub(r'<div class="co (?:predict|check mc)"[^>]*>.*?<div class="opts">', group, body, flags=re.S)


def build_lang(lang, chapters):
    T = json.loads((SRC / "i18n" / f"{lang}.json").read_text())
    pre = "" if lang == "en" else "../"
    out = OUT if lang == "en" else OUT / lang
    out.mkdir(parents=True, exist_ok=True)
    order = ["index"] + [c["slug"] for c in chapters] + EXTRA
    titles = {"index": T["home"], "exercises": T["exercises"], "instructors": T["instructors"], "glossary": T["glossary"]}
    for c in chapters:
        titles[c["slug"]] = c[lang][0]
    for i, slug in enumerate(order):
        src = SRC / "pages" / lang / f"{slug}.html"
        if not src.exists():
            if not PARTIAL and any((SRC / "pages" / lang).glob("*.html")):
                fail(f"{lang}/{slug}.html missing")
            continue
        raw = src.read_text()
        m = re.match(r"\s*<!--(.*?)-->", raw, re.S)
        meta = json.loads(m.group(1)) if m else {}
        body = options_a11y(expand(raw[m.end():] if m else raw, T, f"{lang}/{slug}"))
        # counts the front page and the instructors' page state, computed here so no page types them
        body = (body.replace("<!--n-chapters-->", str(len(chapters)))
                .replace("<!--n-live-->", str(sum('class="status"' in (SRC / "pages" / "en" / f'{c["slug"]}.html').read_text()
                                                  for c in chapters if (SRC / "pages" / "en" / f'{c["slug"]}.html').exists())))
                .replace("<!--n-programs-->", str(len(list((ROOT / "programs").glob("[0-9][0-9]-*/*.cu")))))
                .replace("<!--n-assignments-->", str(len([d for d in (ROOT / "programs" / "assignments").iterdir() if (d / "test.cu").exists()]))))
        if slug == "instructors":
            if body.count("<!--objectives-->") != 1:
                fail(f"{lang}/instructors: the objectives table needs one <!--objectives--> placeholder")
            body = body.replace("<!--objectives-->", objectives_rows(lang, chapters, T))
        nav_toc = toc(body, T)
        if any(c["slug"] == slug for c in chapters):
            if slug in OBJECTIVES:
                body = chapter_goals(body, slug, T, lang, f"{lang}/{slug}")
            elif PARTIAL:
                print(f"note: {lang}/{slug}: no objectives in site-src/objectives.json; the page has no goals list",
                      file=sys.stderr)
            else:
                fail(f"{lang}/{slug}: no objectives in site-src/objectives.json")
            # glossary links at the first use of each term (glosslink.py, glossary-links.json); a Russian page gets its
            # non-breaking spaces first, since a link between a number and its unit would hide the pair from them
            if lang == "ru":
                body = gates.ru_typography(body)
            body, made = LINKER.link(body, slug, next(c["n"] for c in chapters if c["slug"] == slug), lang,
                                     None if lang == "en" else GLOSS_CHOSEN.get(slug, set()))
            if lang == "en":
                GLOSS_CHOSEN[slug] = {x["entry"] for x in made}
            GLOSS_LINKS.extend(made)
        die = "".join(
            f'<a href="{c["slug"]}.html" aria-label="{c["n"]}. {html.escape(c[lang][0])}" title="{c["n"]}. {html.escape(c[lang][0])}" data-t="{c["n"]}. {html.escape(c[lang][0])}" class="{"on" if c["slug"] == slug else ""}"{" aria-current=\"page\"" if c["slug"] == slug else ""}>{c["n"]}</a>'
            for c in chapters)
        other = "ru" if lang == "en" else "en"
        olink = (f"ru/{slug}.html" if lang == "en" else f"../{slug}.html")
        # the current language is marked, the other is a link that the page script points at the section in view
        langsw = ('<span class="lang lsw">'
                  + ('<span lang="en" aria-current="true">EN</span>' if lang == "en" else f'<a href="{olink}" lang="en" hreflang="en">EN</a>')
                  + ' <span aria-hidden="true">·</span> '
                  + ('<span lang="ru" aria-current="true">RU</span>' if lang == "ru" else f'<a href="{olink}" lang="ru" hreflang="ru">RU</a>')
                  + '</span>')
        prev_ = order[i - 1] if i > 0 else None
        next_ = order[i + 1] if i + 1 < len(order) else None
        pn = ""
        if prev_ or next_:
            pn = f'<nav class="band pn-wrap" aria-label="{T.get("navPages", "pages")}"><div class="w pn">'
            pn += f'<a href="{prev_}.html"><span>{T["prev"]}</span>{html.escape(titles[prev_])}</a>' if prev_ else "<span></span>"
            pn += f'<a class="nx" href="{next_}.html"><span>{T["next"]}</span>{html.escape(titles[next_])}</a>' if next_ else ""
            pn += "</div></nav>"
        scripts = "".join(f'<script src="{pre}js/{s}"></script>' for s in meta.get("js", []))
        title = meta.get("title", titles[slug])
        full_title = T["site"] if slug == "index" else f'{title} · {T["site"]}'
        num = {c["slug"]: c["n"] for c in chapters}
        exlink = (f'<div class="band exl"><div class="w"><p class="exlink"><a href="exercises.html#ex-{slug}">'
                  f'{T["exFor"].format(num[slug])}</a></p></div></div>\n') if slug in num else ""
        doc = f"""<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(full_title)}</title>
<meta name="description" content="{html.escape(meta.get('desc', ''))}">
<link rel="alternate" hreflang="{other}" href="{olink}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="{FONTS}">
<link rel="stylesheet" href="{pre}site.css">
<script>try{{var t=JSON.parse(localStorage.getItem('gft.theme'));if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}}catch(e){{}}</script>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='2' fill='%23b0591f'/%3E%3Crect x='3' y='3' width='4' height='4' fill='%23fff'/%3E%3Crect x='9' y='3' width='4' height='4' fill='%23fff' opacity='.6'/%3E%3Crect x='3' y='9' width='4' height='4' fill='%23fff' opacity='.6'/%3E%3Crect x='9' y='9' width='4' height='4' fill='%23fff' opacity='.6'/%3E%3C/svg%3E">
</head>
<body>
<a class="skip" href="#main">{T["skip"]}</a>
<header class="top"><div class="w"><a class="brand" href="index.html">{T["site"]}</a><nav class="die" aria-label="{T.get("navChapters", "chapters")}">{die}</nav><a href="index.html#contents" class="lang chl">{T["navChapters"]}</a><a href="exercises.html" class="lang">{T["exercises"]}</a><a href="glossary.html" class="lang">{T["glossary"]}</a><a href="instructors.html" class="lang">{T["instructors"]}</a><button class="theme" type="button" aria-label="{T["theme"]}" title="{T["theme"]}" aria-pressed="false"><span aria-hidden="true">◐</span></button>{langsw}</div></header>
{nav_toc}
<main id="main">
{body}
{exlink}</main>
{pn}
<footer class="band ft"><div class="w"><p>{T["footer"]}</p><p>{T["license"]} <a href="{REPO}">{T["repo"]}</a>.</p><p class="fnav"><a href="exercises.html">{T["exercises"]}</a> · <a href="glossary.html">{T["glossary"]}</a> · <a href="instructors.html">{T["instructors"]}</a></p>{more_courses(T, lang)}</div></footer>
<script>window.I18N={json.dumps({k: T[k] for k in T}, ensure_ascii=False)};window.CHAPTERS={json.dumps(chapters, ensure_ascii=False)};</script>
<script src="{pre}data.js"></script>
<script src="{pre}js/common.js"></script>
{scripts}
</body>
</html>
"""
        for rx in LEAKS:
            if rx.search(doc):
                fail(f"{lang}/{slug}: output contains a local name matching {rx.pattern}")
        if lang == "ru":
            doc = gates.ru_typography(doc)
            doc = code_lang_en(doc)
        (out / f"{slug}.html").write_text(doc)


def swap():
    """Replace FINAL with the checked build; a CNAME file carries over."""
    keep = ["CNAME"]
    for name in keep:
        if (FINAL / name).exists() and not (OUT / name).exists():
            shutil.move(str(FINAL / name), str(OUT / name))
    old = FINAL.with_name("." + FINAL.name + "-old")
    if old.exists():
        shutil.rmtree(old)
    if FINAL.exists():
        FINAL.rename(old)
    OUT.rename(FINAL)
    if old.exists():
        shutil.rmtree(old)


def main():
    chapters = json.loads((SRC / "chapters.json").read_text())
    for slug in OBJECTIVES:
        if slug not in {c["slug"] for c in chapters}:
            fail(f"objectives.json: {slug} is not a chapter in chapters.json")
    # each Predict's chapter, so that a glossary entry that answers one is linked only below it
    global LINKER
    pc = {}
    for c in chapters:
        p = SRC / "pages" / "en" / f'{c["slug"]}.html'
        if p.exists():
            for pid in re.findall(r'<div class="[^"]*\bpredict\b[^"]*"[^>]*\bid="([\w-]+)"', p.read_text()):
                pc[pid] = c["n"]
    global RECORDS
    RECORDS = record_index()
    LINKER = glosslink.Linker(SRC / "glossary-links.json", pc, SRC / "pages" / "en" / "glossary.html",
                              {c["slug"]: c["n"] for c in chapters})
    errors.extend(LINKER.errors)
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    (OUT / ".nojekyll").write_text("")
    shutil.copy(SRC / "css" / "site.css", OUT / "site.css")
    shutil.copytree(SRC / "js", OUT / "js")
    (OUT / "data.js").write_text(data_js())
    for lang in LANGS:
        build_lang(lang, chapters)
    en = {p.name for p in (SRC / "pages/en").glob("*.html")}
    ru = {p.name for p in (SRC / "pages/ru").glob("*.html")}
    if en != ru and not PARTIAL:
        fail(f"pages differ between languages: {sorted(en ^ ru)}")
    contents.apply(OUT, chapters)  # minutes under each chapter's title and the contents table on the front page
    # checks over everything the build wrote: leaks in every file, links and anchors, scripts, Predict ids
    # and answers in both languages, and the published run's checksums and exit statuses
    errors.extend(gates.check_site(OUT, LEAKS, gates.js_string_ids(SRC / "js")))
    runs = all_runs()
    if not runs:
        errors.append("no run under runs/")
    for run in runs:  # every folder, not only the newest: each one supplies records
        errors.extend(gates.check_records(run))
    for w in LINKER.dead_after():
        print("warning: " + w, file=sys.stderr)
    if os.environ.get("GLOSS_REPORT"):
        pathlib.Path(os.environ["GLOSS_REPORT"]).write_text(json.dumps(GLOSS_LINKS, ensure_ascii=False, indent=0))
    if not _local.exists():
        print("note: no .leak-patterns file; only the generic leak patterns ran", file=sys.stderr)
    if errors:
        print("build refused:\n  " + "\n  ".join(errors), file=sys.stderr)
        shutil.rmtree(OUT, ignore_errors=True)
        sys.exit(1)
    swap()
    print(f"built {len(en)} pages x {len(LANGS)} languages into {FINAL}/")


if __name__ == "__main__":
    main()
