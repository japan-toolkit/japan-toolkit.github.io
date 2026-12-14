#!/usr/bin/env python3
"""Tests for build/check_rates.py on made-up page texts (no real page is stored in the repo)."""
import io, sys, tempfile, contextlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_rates as cr

JS = (Path(__file__).resolve().parent.parent / "tools" / "takehome" / "insurance.js").read_text(encoding="utf-8")
CUR = cr.read_current(JS)
fails = 0


def check(name, cond):
    global fails
    print(("ok   " if cond else "FAIL ") + name)
    fails += 0 if cond else 1


def suffix(p):
    return {"北海道": "", "東京": "都", "京都": "府", "大阪": "府"}.get(p, "県")


def run(text, *extra):
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8") as f:
        f.write(text)
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = cr.main(["check_rates.py", f.name, *extra])
    Path(f.name).unlink()
    return code, out.getvalue()


check("insurance.js table has 47 prefectures", len(CUR) == 47 and set(CUR) == set(cr.PREFS))

# 1. table layout with full names and %: identical → exit 0
table = "| 都道府県 | 健康保険料率 |\n|---|---|\n" + "\n".join(f"| {p}{suffix(p)} | {CUR[p]:.2f}% |" for p in cr.PREFS)
code, out = run(table)
check("identical table → exit 0", code == 0 and "All 47 rates identical" in out)

# 2. 支部 layout, full-width digits and ％, values on the next line
fw = str.maketrans("0123456789.", "０１２３４５６７８９．")
lines = "\n".join(f"{p}支部\n{format(CUR[p], '.2f').translate(fw)}％" for p in cr.PREFS)
code, out = run("令和9年3月分（4月納付分）からの保険料率\n" + lines)
check("支部 + full-width + line breaks → exit 0", code == 0)

# 3. 東京都 must not be read as 京都, 京都府 must not be lost
rates, probs = cr.parse_page("東京都 9.85% 京都府 9.89%")
check("東京都 / 京都府 read separately", rates == {"東京": 9.85, "京都": 9.89} and len(probs) == 45)
r2, _ = cr.parse_page(table.replace(f"| 京都府 | {CUR['京都']:.2f}% |", "| 京都府 | 9.99% |"))
check("東京 unchanged when 京都 changes", r2["東京"] == CUR["東京"] and r2["京都"] == 9.99)

# 4. one rate changed → exit 2 and named
code, out = run(table.replace(f"| 佐賀県 | {CUR['佐賀']:.2f}% |", "| 佐賀県 | 10.60% |"))
check("changed rate → exit 2", code == 2 and "CHANGED 佐賀: 10.55% -> 10.60%" in out)

# 5. a prefecture missing → exit 1, nothing guessed
code, out = run("\n".join(l for l in table.split("\n") if "沖縄" not in l))
check("missing prefecture → exit 1", code == 1 and "沖縄: not found" in out)

# 6. two different values for one prefecture → exit 1
code, out = run(table + "\n東京都 9.90%")
check("conflicting values → exit 1", code == 1 and "東京: two different rates" in out)

# 7. same value repeated is fine; care rate (1.62%) and years are ignored
code, out = run(table + f"\n東京支部 {CUR['東京']:.2f}%（介護保険 1.62%）\n東京 2027.04")
check("repeat + care rate + year ignored → exit 0", code == 0)

# 8. a number is never taken across another prefecture's name
rates, probs = cr.parse_page("北海道 東京 9.85%")
check("北海道 does not take 東京's rate", "北海道" not in rates and rates.get("東京") == 9.85)

# 9. --js prints a line that round-trips
code, out = run(table, "--js", "2027")
line = [l for l in out.splitlines() if l.startswith("const HEALTH_RATE_FY2027")]
check("--js line round-trips", code == 0 and len(line) == 1 and cr.read_current(line[0]) == CUR)

# 10. national rates (介護 / 子ども・子育て支援金) on the same page
NAT = cr.read_national(JS)
check("insurance.js national rates read as %", NAT == {"kaigo": 1.62, "kodomo": 0.23})
page = table + "\n介護保険料率（40歳から64歳）は全国一律で１．６２％です。\n子ども・子育て支援金率は0.23％（全国一律）"
code, out = run(page)
check("national identical → exit 0", code == 0 and "介護保険料率: 1.62% (identical)" in out and "子ども・子育て支援金率: 0.23% (identical)" in out)
# the r08 page form (2026-12-14): 支援金 and 介護 rates written in brackets right after the label
r08 = ("40歳から64歳までの方（介護保険第2号被保険者）は、上記「健康保険料率」と「子ども・子育て支援金（0.23％）」に全国一律の介護保険料率（1.62％）が加わります。\n"
       "令和8年4月分（5月納付分）からは、これに全国一律の子ども・子育て支援金（0.23％）が加わります。")
code, out = run(table + "\n" + r08)
check("r08 bracket form → both read, exit 0", code == 0 and "介護保険料率: 1.62% (identical)" in out and "子ども・子育て支援金率: 0.23% (identical)" in out and "NOT READ" not in out)
code, out = run(table + "\n" + r08.replace("0.23", "0.31"))
check("r08 bracket form, 支援金 changed → exit 2", code == 2 and "CHANGED 子ども・子育て支援金率: 0.23% -> 0.31%" in out)
# 2026-12-15: the first r08 sentence alone (a stored copy of the page showed only this one) — the bracket right after
# 支援金 is the rate, not a note; before the fix it was skipped and 子ども・子育て支援金率 was NOT READ
first = r08.split("\n")[0]
code, out = run(table + "\n" + first)
check("r08 first sentence only → both read, exit 0", code == 0 and "子ども・子育て支援金率: 0.23% (identical)" in out and "介護保険料率: 1.62% (identical)" in out and "NOT READ" not in out)
code, out = run(table + "\n" + first.replace("0.23", "0.31"))
check("r08 first sentence, 支援金 changed → exit 2", code == 2 and "CHANGED 子ども・子育て支援金率: 0.23% -> 0.31%" in out)
r, p = cr.parse_national("介護保険料率（40歳から64歳）は1.62％、子ども・子育て支援金（全国一律）0.23％")
check("a note in brackets is still skipped", r == {"kaigo": 1.62, "kodomo": 0.23} and not p)
r, p = cr.parse_national("子ども・子育て支援金は令和8年4月分から")
check("支援金 with a date but no rate → not read", "kodomo" not in r and not p)
code, out = run(table)
check("national not in text → NOT READ, exit 0", code == 0 and out.count("NOT READ") == 2)
code, out = run(page.replace("１．６２", "1.59"))
check("介護 changed → exit 2", code == 2 and "CHANGED 介護保険料率: 1.62% -> 1.59%" in out)
code, out = run(page.replace("0.23％", "0.35％"))
check("子ども changed → exit 2", code == 2 and "CHANGED 子ども・子育て支援金率: 0.23% -> 0.35%" in out)
code, out = run(page + "\n（前年度の介護保険料率 1.59%）")
check("two 介護 rates → exit 1", code == 1 and "介護保険料率: two different rates" in out and "NOT READ" not in out)
r, p = cr.parse_national("令和9年3月分からの介護保険料率は1.62% / 東京支部の健康保険料率 9.85% / 介護保険料率 令和9年度 2.0%")
check("year and prefecture rate not taken as national", r == {"kaigo": 1.62} and not p)
code, out = run(page.replace(f"| 佐賀県 | {CUR['佐賀']:.2f}% |", "| 佐賀県 | 10.60% |").replace("１．６２", "1.70"))
check("prefecture + national changed → exit 2, both named", code == 2 and "CHANGED 佐賀" in out and "CHANGED 介護保険料率" in out)

print("check_rates tests:", "ALL OK" if not fails else f"{fails} FAILED")
sys.exit(1 if fails else 0)
