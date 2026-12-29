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
     Allowlist entries that no longer match any FAQ number are reported (exit 1) so the file stays clean."""
import argparse, json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Small whole numbers (< 100) must stand next to a unit in FACTS.md (2年, 14日, 60月, 10倍, 40〜64歳, 5/1,000),
# otherwise '10' would pass because some other figure in FACTS.md contains a 10.
# When the English text names the unit ('10 years'), the token keeps the word and FACTS.md must have that unit
# ('10年'): '10 years' must not pass on '10倍'.
SMALL_TAIL = r"(?=\s*(?:[年月日歳倍人〜/]|か月))"
# 'N years' also passes on N歳 ('40 to 64 years old' = 40〜64歳).
UNIT_TAIL = {"year": r"(?=\s*[年歳])", "month": r"(?=\s*(?:か|ヶ|ケ)?月)", "day": r"(?=\s*日)", "time": r"(?=\s*倍)",
             "hour": r"(?=\s*時間)"}
NUM_RE = re.compile(r"(?<![\w.,])(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\s*[%％])?(?:\s+(years?|months?|days?|times|hours?)\b)?")


def numbers(text):
    """[(token, sentence)] e.g. ('537,600', '...'), ('9.85%', '...')."""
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


def normalize(text):
    """Full-width % → %, commas out of numbers, and 'N万' also written out (150万 → '150万 1500000')."""
    text = text.replace("％", "%")
    text = re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", text)
    return re.sub(r"(?<![\d.])(\d+)\s*万", lambda m: f"{m.group(0)} {int(m.group(1)) * 10000} ", text)


# A number only counts when it is in a FACTS.md table row whose 'Used in' column names the same tool,
# so '25% above your hourly rate' cannot pass on the 25% of an unrelated row.
TOOL_ALIASES = {"takehome": ("takehome", "take-home")}


def rows_for(facts, tool):
    """The FACTS.md table rows whose 'Used in' column (3rd) names the tool, as one text."""
    names = TOOL_ALIASES.get(tool, (tool,))
    rows = []
    for line in facts.splitlines():
        cells = line.split("|")
        if line.startswith("|") and len(cells) > 4 and any(n in cells[3] for n in names):
            rows.append(line)
    return "\n".join(rows)


def in_facts(tok, facts_norm):
    tok, _, word = tok.partition(" ")
    pct = tok.endswith("%")
    num = tok.rstrip("%").replace(",", "")
    if pct:
        tail = r"\s*%"
    elif word:
        tail = UNIT_TAIL[word.rstrip("s")]
    elif "." not in num and int(num) < 100:
        tail = SMALL_TAIL
    else:
        tail = r"(?![\d]|[.,]\d)"
    return re.search(r"(?<![\d.])" + re.escape(num) + tail, facts_norm) is not None


def faq_numbers(root=ROOT):
    """[(tool, item_no, token, sentence)] for every number in the English FAQ text."""
    out = []
    for f in sorted((root / "tools").glob("*/faq.json")):
        tool = f.parent.name
        for i, item in enumerate(json.loads(f.read_text(encoding="utf-8"))["items"], 1):
            en = item["en"]
            for tok, sent in numbers(en["q"] + " " + en["a"]):
                out.append((tool, i, tok, sent))
    return out


# Tool pages whose T table holds figures users act on. The two kanji quizzes are left out on purpose: their
# numbers are set names ('Care work 2') and counts (1,026 kanji, 10 questions) checked by their own tests.
T_TOOLS = ["leaving-japan", "nenkin-refund", "payslip", "resident-tax", "takehome"]


def plain(text):
    """Page text without HTML tags and {X} placeholders."""
    return re.sub(r"\{\w+\}", " ", re.sub(r"<[^>]+>", " ", text))


def t_numbers(root=ROOT, tools=T_TOOLS):
    """[(tool, 'T.<path>', token, sentence)] for every number in the English T table of each tool page."""
    out = []
    for tool in tools:
        res = subprocess.run(["node", str(root / "build" / "dump_T.js"), tool, "en"], cwd=root,
                             capture_output=True, text=True, check=True)
        for path, text in json.loads(res.stdout):
            for tok, sent in numbers(plain(text)):
                out.append((tool, "T." + path, tok, sent))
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
    found = faq + tt
    gaps, unused = check(found, facts, ok)
    print(f"numbers in English FAQ text: {len(faq)} ({len(set((t, i) for t, i, _, _ in faq))} answers); "
          f"in English page text (T tables of {len(T_TOOLS)} tools): {len(tt)} ({len(set((t, i) for t, i, _, _ in tt))} strings)")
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
