"""FAQ number check: every number in an English FAQ answer should trace to ops/FACTS.md (quality rule:
'Every number shown to users must trace to an official source listed in ops/FACTS.md').
Usage: python3 build/check_faq_numbers.py [--all]      (exit 1 if a number is not backed)
  1. Reads tools/*/faq.json, English question + answer of every item, and (from 2026-12-30) the English
     T table of the tool pages in T_TOOLS (hints, notes, results; via build/dump_T.js, HTML tags removed).
     The other five languages carry the same numbers; their translation is checked by the review process.
     A number counts only when it is in a FACTS.md table row whose 'Used in' column names the same tool.
     Limit: the match is per row, not per figure (a row with '25％以上 (法定休日 35％以上)' lets both pass).
  2. A number passes if FACTS.md contains it as a whole number (commas ignored on both sides, so
     537,600 = 537600; 9.85% needs '9.85' followed by % or ％), or it is listed with a reason in
     build/faq_numbers_ok.json (key 'tool:item:number', FAQ item counted from 1, or T.<path> for page text) — use that only for numbers
     worked out from backed figures (e.g. 9.15% of 650,000), and say how in the reason.
  3. Small whole numbers (under 100, no %) must appear in FACTS.md followed by a unit (年 月 日 歳 倍 人 〜 / か月),
     e.g. '2 years' needs '2年'; otherwise almost any small number would pass. The unit is not matched to the
     English word, except 'N years / months / days / times / hours', which need 年 or 歳 / 月 / 日 / 倍 / 時間.
     '150万' in FACTS.md also matches 1,500,000. A bare '0' is skipped. `--all` lists every
     number with its sentence for a read by eye.
     From 2026-12-31 the Japanese FAQ answers and Japanese T tables are read the same way (ja writes figures
     its own way: 3割, 74万円, 60か月; keys 'tool:ja:<n>:number' / 'tool:ja:T.<path>:number'), because a
     figure written only in Japanese (e.g. '4〜6月', English 'April–June') is not seen in the English text.
     Allowlist entries that no longer match any FAQ number are reported (exit 1) so the file stays clean."""
import argparse, json, re, subprocess, sys, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Small whole numbers (< 100) must stand next to a unit in FACTS.md (2年, 14日, 60月, 10倍, 40〜64歳, 5/1,000),
# otherwise '10' would pass because some other figure in FACTS.md contains a 10.
# When the English text names the unit ('10 years'), the token keeps the word and FACTS.md must have that unit
# ('10年'): '10 years' must not pass on '10倍'.
SMALL_TAIL = r"(?=\s*(?:[年月日歳倍人〜/]|か月))"
# 'N years' also passes on N歳 ('40 to 64 years old' = 40〜64歳).
# A range in FACTS.md counts for its first number too: '40〜64歳' backs '40歳', '4〜6月' backs '4月'.
RANGE = r"(?:\s*〜\s*\d+)?"
UNIT_TAIL = {"year": r"(?=" + RANGE + r"\s*[年歳])", "month": r"(?=" + RANGE + r"\s*(?:か|ヶ|ケ)?月)",
             "day": r"(?=" + RANGE + r"\s*日)", "time": r"(?=\s*倍)", "hour": r"(?=\s*時間)"}
NUM_RE = re.compile(r"(?<![\w.,])(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\s*[%％])?(?:\s+(years?|months?|days?|times|hours?)\b)?")
# Japanese text (from 2026-12-31): a number may follow kana / kanji directly ('最大60か月', '月59,475円'), so only
# ASCII letters and digits block it; the unit follows without a space. 'N万' is kept as written and matched as
# N × 10,000 ('13万円' = 130,000円未満 in FACTS.md); 'N割' needs N割 in FACTS.md ('3割').
# An ordinal counter ('来日1年目' = 'your first year') is not a figure and is skipped, as 'first year' is in English.
NUM_JA_RE = re.compile(r"(?<![A-Za-z0-9.,])(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\s*[%％])?(万|割)?(か月|ヶ月|ケ月|月|年|歳|日|倍|時間)?(目)?")
JA_UNIT = {"か月": "months", "ヶ月": "months", "ケ月": "months", "月": "months", "年": "years", "歳": "years",
           "日": "days", "倍": "times", "時間": "hours"}


def numbers(text, lang="en"):
    """[(token, sentence)] e.g. ('537,600', '...'), ('9.85%', '...'); lang 'ja' reads Japanese text
    ('60か月' → '60 months', '13万' and '3割' kept as written)."""
    if lang == "ja":
        return numbers_ja(text)
    out = []
    for sent in re.split(r"(?<=[.!?])\s+", text):
        for m in NUM_RE.finditer(sent):
            tok = m.group(1) + (m.group(2) or "") + ("%" if m.group(3) else "")
            if m.group(4) and not m.group(2) and not m.group(3) and int(m.group(1).replace(",", "")) < 100:
                tok += " " + m.group(4)
            if tok == "0":  # 'Enter 0 if ...' is not a figure
                continue
            out.append((tok, sent.strip()))
    return out


def numbers_ja(text):
    out = []
    text = unicodedata.normalize("NFKC", text) if re.search(r"[０-９]", text) else text
    for sent in re.split(r"(?<=[。！？!?])\s*", text):
        for m in NUM_JA_RE.finditer(sent):
            num, dec, pct, mult, unit, ordinal = m.groups()
            if ordinal:
                continue
            tok = num + (dec or "") + ("%" if pct else "") + (mult or "")
            if unit and not dec and not pct and not mult and int(num.replace(",", "")) < 100:
                tok += " " + JA_UNIT[unit]
            if tok == "0":
                continue
            out.append((tok, sent.strip()))
    return out


def normalize(text):
    """Full-width % → %, commas out of numbers, and 'N万' also written out (150万 → '150万 1500000')."""
    text = re.sub(r"[０-９]", lambda m: chr(ord(m.group(0)) - 0xFEE0), text.replace("％", "%"))  # 令和８年 → 令和8年
    text = re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", text)
    return re.sub(r"(?<![\d.])(\d+)\s*万", lambda m: f"{m.group(0)} {int(m.group(1)) * 10000} ", text)


# A number only counts when it is in a FACTS.md table row whose 'Used in' column names the same tool,
# so '25% above your hourly rate' cannot pass on the 25% of an unrelated row.
TOOL_ALIASES = {"takehome": ("takehome", "take-home")}


# Only the Figure, Value, Used in and Source columns count. The 'Page 更新日' and 'Checked' columns (the last two)
# are dates of the page and of our re-read, not figures: before 2027-01-02 the year 2027 on the 'Figures checked
# January 2027' line passed only because Checked said 2027-01-01, so a wrong year or a '1' could pass the same way.
FIGURE_COLS = 4


def rows_for(facts, tool):
    """The FACTS.md table rows whose 'Used in' column (3rd) names the tool, as one text (date columns left out)."""
    names = TOOL_ALIASES.get(tool, (tool,))
    rows = []
    for line in facts.splitlines():
        cells = line.split("|")
        if line.startswith("|") and len(cells) > 4 and any(n in cells[3] for n in names):
            rows.append("|".join(cells[:FIGURE_COLS + 1]) + "|")
    return "\n".join(rows)


def in_facts(tok, facts_norm):
    tok, _, word = tok.partition(" ")
    pct = tok.endswith("%")
    num = tok.rstrip("%").replace(",", "")
    if num.endswith("割"):
        return re.search(r"(?<![\d.])" + re.escape(num[:-1]) + r"\s*割", facts_norm) is not None
    if num.endswith("万"):  # 13万 → 130000 (normalize() writes FACTS.md 'N万' out the same way)
        num = str(int(num[:-1]) * 10000)
    if pct:
        tail = r"\s*%"
    elif word:
        tail = UNIT_TAIL[word.rstrip("s")]
    elif "." not in num and int(num) < 100:
        tail = SMALL_TAIL
    else:
        tail = r"(?![\d]|[.,]\d)"
    return re.search(r"(?<![\d.])" + re.escape(num) + tail, facts_norm) is not None


def faq_numbers(root=ROOT, lang="en"):
    """[(tool, item, token, sentence)] for every number in the FAQ text of one language
    (item = FAQ number from 1; 'ja:<n>' for Japanese)."""
    out = []
    for f in sorted((root / "tools").glob("*/faq.json")):
        tool = f.parent.name
        for i, item in enumerate(json.loads(f.read_text(encoding="utf-8"))["items"], 1):
            tx = item[lang]
            for tok, sent in numbers(tx["q"] + " " + tx["a"], lang):
                out.append((tool, i if lang == "en" else f"{lang}:{i}", tok, sent))
    return out


# Tool pages whose T table holds figures users act on. The two kanji quizzes are left out on purpose: their
# numbers are set names ('Care work 2') and counts (1,026 kanji, 10 questions) checked by their own tests.
T_TOOLS = ["leaving-japan", "nenkin-refund", "payslip", "resident-tax", "takehome"]


def plain(text):
    """Page text without HTML tags and {X} placeholders."""
    return re.sub(r"\{\w+\}", " ", re.sub(r"<[^>]+>", " ", text))


def t_numbers(root=ROOT, tools=T_TOOLS, lang="en"):
    """[(tool, 'T.<path>', token, sentence)] for every number in the T table of each tool page
    ('ja:T.<path>' for Japanese)."""
    out = []
    pre = "" if lang == "en" else lang + ":"
    for tool in tools:
        res = subprocess.run(["node", str(root / "build" / "dump_T.js"), tool, lang], cwd=root,
                             capture_output=True, text=True, check=True)
        for path, text in json.loads(res.stdout):
            for tok, sent in numbers(plain(text), lang):
                out.append((tool, pre + "T." + path, tok, sent))
    return out


def check(found, facts, ok):
    """(gaps, unused_ok): gaps = [(tool, item, tok, sentence)] not in FACTS.md and not allow-listed."""
    scoped = {}
    gaps, used = [], set()
    for tool, i, tok, sent in found:
        key = f"{tool}:{i}:{tok}"
        if tool not in scoped:
            scoped[tool] = normalize(rows_for(facts, tool))
        if in_facts(tok, scoped[tool]):
            continue
        if key in ok:
            used.add(key)
            continue
        gaps.append((tool, i, tok, sent))
    unused = sorted(k for k in ok if k not in used and not k.startswith("_"))
    return gaps, unused


def where(i):
    return i if isinstance(i, str) else f"FAQ {i}"


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true", help="list every number with its sentence")
    a = ap.parse_args(argv)
    facts = (ROOT / "ops" / "FACTS.md").read_text(encoding="utf-8")
    ok = json.loads((ROOT / "build" / "faq_numbers_ok.json").read_text(encoding="utf-8"))
    faq, tt = faq_numbers(), t_numbers()
    jfaq, jtt = faq_numbers(lang="ja"), t_numbers(lang="ja")
    found = faq + tt + jfaq + jtt
    gaps, unused = check(found, facts, ok)
    print(f"numbers in English FAQ text: {len(faq)} ({len(set((t, i) for t, i, _, _ in faq))} answers); "
          f"in English page text (T tables of {len(T_TOOLS)} tools): {len(tt)} ({len(set((t, i) for t, i, _, _ in tt))} strings)")
    print(f"numbers in Japanese FAQ text: {len(jfaq)}; in Japanese page text: {len(jtt)} "
          f"({len(set((t, i) for t, i, _, _ in jtt))} strings)")
    if a.all:
        for tool, i, tok, sent in found:
            st = "FACTS" if in_facts(tok, normalize(rows_for(facts, tool))) else ("ok-list" if f"{tool}:{i}:{tok}" in ok else "GAP")
            print(f"  {st:7} {tool} {where(i)}: {tok}  | {sent}")
    for tool, i, tok, sent in gaps:
        print(f"NOT IN FACTS.md: {tool} {where(i)}: {tok}  | {sent}")
    for k in unused:
        print(f"UNUSED in faq_numbers_ok.json: {k}")
    print(f"{len(gaps) + len(unused)} problem(s)")
    return 1 if gaps or unused else 0


if __name__ == "__main__":
    sys.exit(main())
