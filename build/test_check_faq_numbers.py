"""Tests for build/check_faq_numbers.py (made-up FACTS text; no network)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_faq_numbers as cf  # noqa: E402

n = 0


def ok(cond, msg):
    global n
    n += 1
    if not cond:
        print("FAIL:", msg)
        sys.exit(1)


FACTS = cf.normalize("""| a | 6月=53,760円 … 60月以上=537,600円 | t | u | — | 2026-12-29 |
| b | 20.42% / 9.85％ | t | u | — | 2026-12-29 |
| c | 2年以内; 14日以内; 10倍超; 40〜64歳; 5/1,000; 1月1日 | t | u | — | 2026-12-29 |
| d | 2027年分; 1,390,000円 | t | u | — | 2026-12-29 |
""")
toks = [t for t, _ in cf.numbers("Pay 537,600 yen. It is 20.42% (5 per 1,000). Within 2 years, 10 years or 14 days.")]
ok(toks == ["537,600", "20.42%", "5", "1,000", "2 years", "10 years", "14 days"], f"tokens {toks}")
ok(cf.numbers("one. two 3.")[0][1] == "two 3.", "sentence kept")
ok(cf.in_facts("537,600", FACTS), "comma number found without commas")
ok(cf.in_facts("53,760", FACTS), "second number")
ok(not cf.in_facts("537", FACTS), "part of a larger number does not pass")
ok(not cf.in_facts("37,600", FACTS), "tail of a larger number does not pass")
ok(cf.in_facts("1,390,000", FACTS), "million with two commas")
ok(cf.in_facts("20.42%", FACTS), "percent")
ok(cf.in_facts("9.85%", FACTS), "full-width percent")
ok(not cf.in_facts("0.42%", FACTS), "part of a decimal does not pass")
ok(not cf.in_facts("20.4%", FACTS), "shorter decimal does not pass")
ok(cf.in_facts("2 years", FACTS), "2 years = 2年")
ok(cf.in_facts("14 days", FACTS), "14 days = 14日")
ok(not cf.in_facts("10 years", FACTS), "10 years must not pass on 10倍")
ok(cf.in_facts("10 times", FACTS), "10 times = 10倍")
ok(cf.in_facts("40", FACTS) and cf.in_facts("64", FACTS), "ages with 〜 / 歳")
ok(cf.in_facts("5", FACTS), "5 per 1,000 = 5/1,000")
ok(not cf.in_facts("7", FACTS), "small number with no unit does not pass")
ok(not cf.in_facts("60 days", FACTS), "60 days must not pass on 60月")
ok(cf.in_facts("60 months", FACTS), "60 months = 60月")
ok(cf.in_facts("2027", FACTS), "year")
XF = "| f | 537,600円 | x | u | — | d |\n"
found = [("x", 1, "537,600", "s"), ("x", 2, "0.5%", "s"), ("x", 3, "99,999", "s")]
gaps, unused = cf.check(found, XF, {"x:2:0.5%": "why", "x:9:1": "gone", "_note": "n"})
ok([g[2] for g in gaps] == ["99,999"], f"gap list {gaps}")
ok(unused == ["x:9:1"], f"unused ok entry reported, _note ignored: {unused}")
gaps, unused = cf.check(found[:1], XF, {})
ok(gaps == [] and unused == [], "clean")
# Row scoping: a number only counts in a row whose 'Used in' (3rd cell) names the tool.
SF = """| a | 25%〜2% | takehome (notice) | u | — | d |
| b | 週40時間・1日8時間; 25％以上 | payslip r.overtime | u | — | d |
| c | 150万円; 74 万円 | take-home bonus.js | u | — | d |
text outside the table: 30% 99,999
"""
ok(cf.check([("payslip", "T.r", "25%", "s")], SF, {})[0] == [], "25% passes in its own row")
ok(cf.check([("leaving-japan", "T.r", "25%", "s")], SF, {})[0] != [], "25% of another tool's row does not pass")
ok(cf.check([("payslip", "T.r", "30%", "s")], SF, {})[0] != [], "text outside the table does not count")
ok(cf.check([("takehome", "T.b", "1,500,000", "s"), ("takehome", "T.b", "740,000", "s")], SF, {})[0] == [],
   "N万 written out (also with a space before 万); 'take-home' alias")
ok("payslip" not in cf.rows_for(SF, "takehome") and "週40" in cf.rows_for(SF, "payslip"), "rows_for")
# Date columns (Page 更新日, Checked) do not back a number (from 2027-01-02): a year or a '1' on a check date is no figure.
DF = """| a | 9.85% | resident-tax | https://x/20150406.html 「2年以内」 | 2026-04-01 | 2027-01-01 |
"""
ok(cf.check([("resident-tax", "T.c", "2027", "s")], DF, {})[0] != [], "year in the Checked column does not pass")
ok(cf.check([("resident-tax", "T.c", "2026", "s")], DF, {})[0] != [], "year in the 更新日 column does not pass")
ok(cf.check([("resident-tax", "T.c", "9.85%", "s"), ("resident-tax", "T.c", "2 years", "s")], DF, {})[0] == [],
   "Value and Source columns still count")
ok("2027-01-01" not in cf.rows_for(DF, "resident-tax") and "9.85%" in cf.rows_for(DF, "resident-tax"), "rows_for drops date columns")
# Units: hours need 時間, years also pass on 歳; '0' is skipped; tags and {X} removed from page text.
toks = [t for t, _ in cf.numbers("Beyond 8 hours a day or 40 hours a week. Between 40 and 64 years old. Enter 0.")]
ok(toks == ["8 hours", "40 hours", "40", "64 years"], f"hour / age tokens {toks}")
F2 = cf.normalize("週40時間・1日8時間; 40〜64歳; 5年")
ok(cf.in_facts("8 hours", F2) and cf.in_facts("40 hours", F2), "hours = 時間")
ok(not cf.in_facts("5 hours", F2), "5 hours must not pass on 5年")
ok(cf.in_facts("64 years", F2), "64 years = 64歳")
ok(cf.plain('<b>The {Y} rule:</b> 2 <a href="../x/">see</a>') .split() == ["The", "rule:", "2", "see"], "plain()")
# Real page text: the T tables are read (no network; runs node on tools/*/index.html).
tt = cf.t_numbers()
ok(len(tt) > 30 and any(k == "T.taxNote" for _, k, _, _ in tt), f"T tables read: {len(tt)}")
ok(all(not tok.startswith("0") or "." in tok for _, _, tok, _ in tt), "no bare 0 tokens")
# Japanese text (from 2026-12-31): numbers right after kana / kanji, units without a space, 万 / 割, ordinals skipped.
toks = [t for t, _ in cf.numbers("最大60か月（5年）分です。本人負担は月59,475円。13万円未満。3割です。来日1年目は0円。令和８年度。40歳〜64歳。", "ja")]
ok(toks == ["60 months", "5 years", "59,475", "13万", "3割", "8 years", "40 years", "64 years"], f"ja tokens {toks}")
ok(cf.numbers("4〜6月の平均", "ja")[0][0] == "4" and cf.numbers("4〜6月の平均", "ja")[1][0] == "6 months", "ja range")
JF = cf.normalize("130,000円未満; 3割; 40〜64歳; 4月、5月、6月 (4〜6月); 令和８年度; 74 万円")
ok(cf.in_facts("13万", JF), "13万 = 130,000")
ok(cf.in_facts("74万", JF) and not cf.in_facts("75万", JF), "74万 = 74 万円, 75万 not")
ok(cf.in_facts("3割", JF) and not cf.in_facts("2割", JF), "N割")
ok(cf.in_facts("40 years", JF), "40歳 passes on the range 40〜64歳")
ok(cf.in_facts("4", JF) and cf.in_facts("6 months", JF), "4〜6月")
ok(not cf.in_facts("7 months", JF), "7月 not in it")
ok(cf.in_facts("8 years", JF), "full-width digits in FACTS.md read (令和８年度)")
ok(not cf.in_facts("30 years", JF), "30歳 does not pass on 130,000")
jt = cf.t_numbers(lang="ja")
ok(len(jt) > 50 and all(i.startswith("ja:T.") for _, i, _, _ in jt), f"ja T tables read: {len(jt)}")
jf = cf.faq_numbers(lang="ja")
ok(len(jf) > 40 and all(str(i).startswith("ja:") for _, i, _, _ in jf), f"ja FAQ read: {len(jf)}")
print(f"test_check_faq_numbers: {n} checks passed")
