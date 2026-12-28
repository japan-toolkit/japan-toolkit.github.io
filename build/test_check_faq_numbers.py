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
found = [("x", 1, "537,600", "s"), ("x", 2, "0.5%", "s"), ("x", 3, "99,999", "s")]
gaps, unused = cf.check(found, "537,600 円", {"x:2:0.5%": "why", "x:9:1": "gone", "_note": "n"})
ok([g[2] for g in gaps] == ["99,999"], f"gap list {gaps}")
ok(unused == ["x:9:1"], f"unused ok entry reported, _note ignored: {unused}")
gaps, unused = cf.check(found[:1], "537,600", {})
ok(gaps == [] and unused == [], "clean")
print(f"test_check_faq_numbers: {n} checks passed")
