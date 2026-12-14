#!/usr/bin/env python3
"""Compare 協会けんぽ prefecture health-insurance rates in a saved page text with tools/takehome/insurance.js.

Why: new rates are announced every Feb–Mar and the official pages can only be read while the owner is present.
Save the text of the official rate page (e.g. .../rate_prefectures/r09/) to a file, then:

    python3 -I build/check_rates.py <page.txt>            # compare with HEALTH_RATE_FY2026 in insurance.js
    python3 -I build/check_rates.py <page.txt> --js 2027  # also print a ready HEALTH_RATE_FY2027 line

The same page also states the national 介護保険料率 (40〜64歳) and 子ども・子育て支援金率. They are read too and
compared with RATES_FY####.kaigo / .kodomo in insurance.js: CHANGED → exit 2, two different values → exit 1, not in the
saved text → "NOT READ" (exit code unaffected: check those two by hand).

The text may be in any layout ("東京支部 9.85%", a table, full-width digits...). Each of the 47 prefectures must
appear with one rate (the same value repeated is fine). Exit 0 = all 47 found and identical, 2 = all found but some
differ, 1 = a prefecture is missing or has two different values (read the page again; nothing is guessed).
Standard library only; reads the files, sends nothing.
"""
import json, re, sys, unicodedata
from pathlib import Path

PREFS = ["北海道", "青森", "岩手", "宮城", "秋田", "山形", "福島", "茨城", "栃木", "群馬", "埼玉", "千葉", "東京",
         "神奈川", "新潟", "富山", "石川", "福井", "山梨", "長野", "岐阜", "静岡", "愛知", "三重", "滋賀", "京都",
         "大阪", "兵庫", "奈良", "和歌山", "鳥取", "島根", "岡山", "広島", "山口", "徳島", "香川", "愛媛", "高知",
         "福岡", "佐賀", "長崎", "熊本", "大分", "宮崎", "鹿児島", "沖縄"]
# Leftmost match wins, so "東京都" is read as 東京 (never as 京都). Between the name and the rate only a suffix,
# spaces or line breaks, separators or a short label may stand (no digits, no other prefecture), so a number is never taken
# from the next row.
NAME = "|".join(sorted(PREFS, key=len, reverse=True))
PAIR = re.compile(r"(" + NAME + r")(?:都|府|県|支部)*(?:(?!" + NAME + r")[^\d]){0,12}?(\d{1,2}\.\d{1,3})\s*[%％]?")
# National rates on the same page: a label, an optional short (...) such as (40歳から64歳), then up to 20
# (the 支援金 label may stand without 率: the r08 page writes 子ども・子育て支援金（0.23％）)
# non-digit characters, then the rate. Ranges keep a
# year, a prefecture rate or an amount from being taken.
# The note must not be the rate itself: in「子ども・子育て支援金（0.23％）」に…介護保険料率（1.62％）the bracket is the rate,
# and taking it as a note skipped 0.23 and reached the next rate (out of range → NOT READ; 2026-12-15).
PAREN = r"(?:\((?!\s*\d+(?:\.\d+)?\s*%\s*\))[^()]{0,20}\))?"  # optional short note after the label, e.g. (40歳から64歳) — NFKC turns （） into ()
NATIONAL = {
    "kaigo": ("介護保険料率", re.compile(r"介護保険(?:料率|料|の保険料率)" + PAREN + r"[^\d]{0,20}?(\d\.\d{1,3})\s*%"), 0.5, 3.0),
    "kodomo": ("子ども・子育て支援金率", re.compile(r"(?:子ども・子育て支援金|支援金)(?:率|の率)?" + PAREN + r"[^\d]{0,20}?(\d\.\d{1,3})\s*%"), 0.05, 1.0),
}


def read_national(js_text):
    """{kaigo: %, kodomo: %} from the newest RATES_FY#### line in insurance.js."""
    m = re.search(r"const RATES_FY\d{4}\s*=\s*\{([^}]*)\}", js_text)
    if not m:
        raise SystemExit("insurance.js: RATES_FY#### not found")
    vals = dict(re.findall(r"(\w+)\s*:\s*([\d.]+)", m.group(1)))
    return {k: round(float(vals[k]) * 100, 3) for k in NATIONAL}


def parse_national(text):
    """Return ({key: rate}, [problems]); a key missing from both means it is not in the text."""
    text = unicodedata.normalize("NFKC", text)
    rates, problems = {}, []
    for key, (label, rx, lo, hi) in NATIONAL.items():
        vals = {float(v) for v in rx.findall(text) if lo <= float(v) <= hi}
        if len(vals) > 1:
            problems.append(f"{label}: two different rates {sorted(vals)}")
        elif vals:
            rates[key] = vals.pop()
    return rates, problems


def read_current(js_text):
    m = re.search(r"const HEALTH_RATE_FY\d{4}\s*=\s*(\{[^}]*\})", js_text)
    if not m:
        raise SystemExit("insurance.js: HEALTH_RATE_FY#### table not found")
    return {k: float(v) for k, v in json.loads(m.group(1)).items()}


def parse_page(text):
    """Return ({pref: rate}, [problems])."""
    text = unicodedata.normalize("NFKC", text)
    found, problems = {}, []
    for m in PAIR.finditer(text):
        name = m.group(1)
        rate = float(m.group(2))
        if not 5.0 <= rate <= 15.0:
            continue  # not a health-insurance rate (e.g. a year or a care-insurance rate)
        found.setdefault(name, set()).add(rate)
    rates = {}
    for p in PREFS:
        vals = found.get(p)
        if not vals:
            problems.append(f"{p}: not found in the page text")
        elif len(vals) > 1:
            problems.append(f"{p}: two different rates {sorted(vals)}")
        else:
            rates[p] = next(iter(vals))
    return rates, problems


def compare(current, new):
    return [(p, current.get(p), new[p]) for p in PREFS if p in new and current.get(p) != new[p]]


def js_line(rates, year):
    body = ", ".join(f'"{p}":{rates[p]:.2f}' for p in PREFS)
    return f"const HEALTH_RATE_FY{year} = {{{body}}};"


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 1
    page = Path(argv[1]).read_text(encoding="utf-8", errors="replace")
    js = Path(__file__).resolve().parent.parent / "tools" / "takehome" / "insurance.js"
    current = read_current(js.read_text(encoding="utf-8"))
    new, problems = parse_page(page)
    nat_cur = read_national(js.read_text(encoding="utf-8"))
    nat_new, nat_problems = parse_national(page)
    problems += nat_problems
    print(f"check_rates: {len(new)}/47 prefectures read from {argv[1]}")
    for p in problems:
        print("  PROBLEM", p)
    diffs = compare(current, new)
    for p, old, rate in diffs:
        print(f"  CHANGED {p}: {old:.2f}% -> {rate:.2f}%")
    nat_diffs = 0
    for key, (label, *_rest) in NATIONAL.items():
        if key in nat_new and nat_new[key] != nat_cur[key]:
            nat_diffs += 1
            print(f"  CHANGED {label}: {nat_cur[key]:.2f}% -> {nat_new[key]:.2f}%")
        elif key in nat_new:
            print(f"  {label}: {nat_new[key]:.2f}% (identical)")
        elif not any(p.startswith(label) for p in nat_problems):
            print(f"  NOT READ {label}: not found in this text. Check it on the official page by hand.")
    if problems:
        print("Some rates could not be read for certain. Nothing is guessed: read the official page again.")
        return 1
    hi = max(new, key=new.get); lo = min(new, key=new.get)
    print(f"  range: {lo} {new[lo]:.2f}% (lowest) – {hi} {new[hi]:.2f}% (highest); 東京 {new['東京']:.2f}%")
    if "--js" in argv:
        print(js_line(new, argv[argv.index("--js") + 1]))
    if nat_diffs:
        print("A national rate differs from insurance.js. Update RATES_FY####, the payslip FAQ/bands and FACTS.md (see ops/FY2027.md).")
    if diffs:
        print(f"{len(diffs)} prefecture(s) differ from insurance.js. Update insurance.js, FACTS.md and the payslip range.")
    if diffs or nat_diffs:
        return 2
    print("All 47 rates identical to insurance.js.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
