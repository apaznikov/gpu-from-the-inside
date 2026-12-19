"""Minutes per chapter, computed from the built English page, and the contents table of the front page.

Basis (stated on the front page): the English prose of the page at 200 words a minute, plus 1.5 minutes for each
Predict, 3 for each Think it through, 2 for each interactive panel and 0.5 for each listing or recorded log; rounded up to 5.
Folded text (<details>), code and the chapter's goals list are not counted as reading. The Russian pages show the English figure.
When the site has exercises.html, the table gets one more row: its graded items (data-ex-mark lists, else h2 ids
starting with "ex-") at EX_MIN minutes each.
build.py calls apply() on the temporary output folder after both languages are built and before the gates.
"""
import html
import json
import math
import re

SKIP = re.compile(r"<(pre|code|script|style|svg|nav|footer|details|button|select|textarea)\b.*?</\1>", re.S | re.I)
GOALS = re.compile(r'<div class="cg">.*?</div>', re.S)  # the objectives repeated under the lead (build.py)
LABEL = {"en": ("About {0} min", "Chapter", "What it covers", "Minutes", "Total", "{0} h {1} min", "Exercises: {1} items, about {0} min each", "{0} min"),
         "ru": ("Около {0} мин", "Глава", "О чём", "Минут", "Всего", "{0} ч {1} мин", "Упражнения: заданий {1}, около {0} мин на каждое", "{0} мин")}
EX_MIN = 5  # minutes per exercise, as the front page states


def exercises(out):
    """Number of graded items on exercises.html: the item names in its data-ex-mark lists when the page has them,
    otherwise its h2 headings whose id starts with "ex-"; 0 when there is no such page."""
    p = out / "exercises.html"
    if not p.exists():
        return 0
    s = p.read_text()
    marks = re.findall(r'data-ex-mark="([^"]*)"', s)
    return sum(len(m.split()) for m in marks) if marks else len(re.findall(r'<h2[^>]*\bid="ex-', s))


def minutes(page):
    body = page[page.find("<main"):page.rfind("</main>")] if "<main" in page else page
    body = GOALS.sub(" ", body)
    words = len(re.findall(r"[A-Za-z0-9][\w'’.-]*", html.unescape(re.sub(r"<[^>]+>", " ", SKIP.sub(" ", body)))))
    n_pred = len(re.findall(r'class="[^"]*\bpredict\b', body))
    n_think = len(re.findall(r'class="[^"]*\bthink\b', body))
    n_panel = len(re.findall(r'class="[^"]*\bpanel\b', body))
    n_list = body.count('class="codebox') + body.count('class="run"')
    m = words / 200 + 1.5 * n_pred + 3 * n_think + 2 * n_panel + 0.5 * n_list
    return max(5, int(math.ceil(m / 5.0)) * 5)


def apply(out, chapters):
    """Write 'About N min' at the start of each chapter's 'On this page' strip (both languages) and the contents table into the index pages."""
    mins = {}
    nex = exercises(out)
    for c in chapters:
        p = out / f'{c["slug"]}.html'
        if p.exists():
            mins[c["slug"]] = minutes(p.read_text())
    for lang in ("en", "ru"):
        lab = LABEL[lang]
        d = out if lang == "en" else out / "ru"
        for slug, m in mins.items():
            p = d / f"{slug}.html"
            if not p.exists():
                continue
            s = p.read_text()
            # first item of the "On this page" strip, so no page layout gains a child it does not expect
            nav = re.search(r'<nav class="toc"[^>]*><div class="w">', s)
            if nav and 'class="mins"' not in s:
                s = s[:nav.end()] + f'<span class="mins">{lab[0].format(m)}</span>' + s[nav.end():]
                p.write_text(s)
        idx = d / "index.html"
        if idx.exists() and "<!--contents-->" in idx.read_text():
            rows = "".join(
                f'<tr><td>{c["n"]}</td><td><a href="{c["slug"]}.html">{html.escape(c[lang][0])}</a>'
                + (f'<br><span class="sub">{html.escape(c[lang][1])}</span>' if len(c[lang]) > 1 and c[lang][1] else "")
                + f'</td><td>{mins.get(c["slug"], "")}</td></tr>'
                for c in chapters)
            total = sum(mins.values())
            tot = lab[5].format(total // 60, total % 60)
            em = nex * EX_MIN
            exr = (f'<tr><td></td><td><a href="exercises.html">{lab[6].format(EX_MIN, nex)}</a></td>'
                   f'<td>{lab[5].format(em // 60, em % 60) if em >= 60 else lab[7].format(em)}</td></tr>' if nex else "")
            table = (f'<table class="contents"><thead><tr><th>{lab[1]}</th><th>{lab[2]}</th><th>{lab[3]}</th></tr></thead>'
                     f'<tbody>{rows}</tbody><tfoot><tr><td></td><td>{lab[4]}</td><td>{tot}</td></tr>{exr}</tfoot></table>')
            idx.write_text(idx.read_text().replace("<!--contents-->", table))
        if idx.exists() and "<!--minutes-->" in idx.read_text():  # a page script that lists the chapters itself
            idx.write_text(idx.read_text().replace("<!--minutes-->", "<script>window.MINS=" + json.dumps(mins) + "</script>"))
    return mins
