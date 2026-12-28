"""FAQ number check: every number in an English FAQ answer should trace to ops/FACTS.md (quality rule:
'Every number shown to users must trace to an official source listed in ops/FACTS.md').
Usage: python3 build/check_faq_numbers.py [--all]      (exit 1 if a number is not backed)
  1. Reads tools/*/faq.json, English question + answer of every item (the other five languages carry the
     same numbers; their translation is checked by the review process, not here).
  2. A number passes if FACTS.md contains it as a whole number (commas ignored on both sides, so
     537,600 = 537600; 9.85% needs '9.85' followed by % or ％), or it is listed with a reason in
     build/faq_numbers_ok.json (key 'tool:item:number', item counted from 1) — use that only for numbers
     worked out from backed figures (e.g. 9.15% of 650,000), and say how in the reason.
  3. Small whole numbers (under 100, no %) must appear in FACTS.md followed by a unit (年 月 日 歳 倍 人 〜 / か月),
     e.g. '2 years' needs '2年'; otherwise almost any small number would pass. The unit is not matched to the
     English word, except 'N years / months / days / times', which need 年 / 月 / 日 / 倍. `--all` lists every
     number with its sentence for a read by eye.
     Allowlist entries that no longer match any FAQ number are reported (exit 1) so the file stays clean."""
import argparse, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Small whole numbers (< 100) must stand next to a unit in FACTS.md (2年, 14日, 60月, 10倍, 40〜64歳, 5/1,000),
# otherwise '10' would pass because some other figure in FACTS.md contains a 10.
# When the English text names the unit ('10 years'), the token keeps the word and FACTS.md must have that unit
# ('10年'): '10 years' must not pass on '10倍'.
SMALL_TAIL = r"(?=\s*(?:[年月日歳倍人〜/]|か月))"
UNIT_TAIL = {"year": r"(?=\s*年)", "month": r"(?=\s*(?:か|ヶ|ケ)?月)", "day": r"(?=\s*日)", "time": r"(?=\s*倍)"}
NUM_RE = re.compile(r"(?<![\w.,])(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\s*[%％])?(?:\s+(years?|months?|days?|times)\b)?")


def numbers(text):
    """[(token, sentence)] e.g. ('537,600', '...'), ('9.85%', '...')."""
    out = []
    for sent in re.split(r"(?<=[.!?])\s+", text):
        for m in NUM_RE.finditer(sent):
            tok = m.group(1) + (m.group(2) or "") + ("%" if m.group(3) else "")
            if m.group(4) and not m.group(2) and not m.group(3) and int(m.group(1).replace(",", "")) < 100:
                tok += " " + m.group(4)
            out.append((tok, sent.strip()))
    return out


def normalize(text):
    text = text.replace("％", "%")
    return re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", text)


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


def check(found, facts, ok):
    """(gaps, unused_ok): gaps = [(tool, item, tok, sentence)] not in FACTS.md and not allow-listed."""
    facts_norm = normalize(facts)
    gaps, used = [], set()
    for tool, i, tok, sent in found:
        key = f"{tool}:{i}:{tok}"
        if in_facts(tok, facts_norm):
            continue
        if key in ok:
            used.add(key)
            continue
        gaps.append((tool, i, tok, sent))
    unused = sorted(k for k in ok if k not in used and not k.startswith("_"))
    return gaps, unused


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true", help="list every number with its sentence")
    a = ap.parse_args(argv)
    facts = (ROOT / "ops" / "FACTS.md").read_text(encoding="utf-8")
    ok = json.loads((ROOT / "build" / "faq_numbers_ok.json").read_text(encoding="utf-8"))
    found = faq_numbers()
    gaps, unused = check(found, facts, ok)
    print(f"numbers in English FAQ text: {len(found)} ({len(set((t, i) for t, i, _, _ in found))} answers)")
    if a.all:
        fn = normalize(facts)
        for tool, i, tok, sent in found:
            st = "FACTS" if in_facts(tok, fn) else ("ok-list" if f"{tool}:{i}:{tok}" in ok else "GAP")
            print(f"  {st:7} {tool} FAQ {i}: {tok}  | {sent}")
    for tool, i, tok, sent in gaps:
        print(f"NOT IN FACTS.md: {tool} FAQ {i}: {tok}  | {sent}")
    for k in unused:
        print(f"UNUSED in faq_numbers_ok.json: {k}")
    print(f"{len(gaps) + len(unused)} problem(s)")
    return 1 if gaps or unused else 0


if __name__ == "__main__":
    sys.exit(main())
