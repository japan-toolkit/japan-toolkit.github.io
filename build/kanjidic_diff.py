"""Compare two kanji.js files (old vs new KANJIDIC2 extract) and print a short Japanese report for the owner.
Usage: python3 -I build/kanjidic_diff.py <old kanji.js> <new kanji.js>
Monthly refresh (CLAUDE.md): copy the current tools/kanji-grade/kanji.js somewhere first, run
build/kanjidic_extract.py, then this script with the copy and the new file.
Exit: 0 = data identical (only the version line may differ), 2 = changes listed, 1 = a file could not be read
or the new data looks broken (grade counts not 80/160/200/202/193/191, a kanji without English meaning,
Vietnamese reading or any Japanese reading) — then do not ship the new file.
Stdlib only, offline. Reads the JSON in the file; never runs it."""
import json, re, sys

FIELDS = ["学年", "画数", "音読み", "訓読み", "英語の意味", "漢越音"]  # row[1:] in kanjidic_extract.py order
GRADE_COUNTS = {1: 80, 2: 160, 3: 200, 4: 202, 5: 193, 6: 191}  # 学年別漢字配当表 (2020), 1,026 字


def load(path):
    with open(path, encoding="utf-8") as f:
        text = f.read()
    m = re.search(r"^const KANJI = (\[.*\]);\s*$", text, re.M)
    if not m:
        raise ValueError("const KANJI = [...] が見つかりません")
    rows = json.loads(m.group(1))
    v = re.search(r"^const KANJIDIC_VERSION = (\{.*\});\s*$", text, re.M)
    version = json.loads(v.group(1)) if v else {}
    data = {}
    for r in rows:
        if not (isinstance(r, list) and len(r) == 7 and isinstance(r[0], str)):
            raise ValueError("行の形が違います: %r" % (r,))
        if r[0] in data:
            raise ValueError("同じ漢字が2回あります: " + r[0])
        data[r[0]] = r[1:]
    return version, data


def fmt(v):
    return "・".join(v) if isinstance(v, list) else str(v)


def problems(data):
    out = []
    counts = {g: 0 for g in GRADE_COUNTS}
    for k, r in data.items():
        counts[r[0]] = counts.get(r[0], 0) + 1
        if not r[4]:
            out.append(k + ": 英語の意味がない (意味クイズが作れない)")
        if not r[5]:
            out.append(k + ": 漢越音がない (ベトナム語クイズが作れない)")
        if not r[2] and not r[3]:
            out.append(k + ": 読みがない")
    for g, n in sorted(counts.items()):
        if GRADE_COUNTS.get(g) != n:
            out.append("%s年: %d字 (配当表は %s字)" % (g, n, GRADE_COUNTS.get(g, 0)))
    return out


def main(argv):
    if len(argv) != 3:
        print(__doc__)
        return 1
    try:
        (ov, old), (nv, new) = load(argv[1]), load(argv[2])
    except (OSError, ValueError) as e:
        print("読み込みエラー:", e)
        return 1
    print("KANJIDIC2 更新の差分")
    print("  版: %s → %s" % (ov.get("database_version", "?"), nv.get("database_version", "?")))
    added = sorted(set(new) - set(old))
    removed = sorted(set(old) - set(new))
    changed = []
    for k in sorted(set(old) & set(new)):
        for i, name in enumerate(FIELDS):
            if old[k][i] != new[k][i]:
                changed.append("  %s %s: %s → %s" % (k, name, fmt(old[k][i]) or "(なし)", fmt(new[k][i]) or "(なし)"))
    print("  追加 %d字 / 削除 %d字 / 変更 %d件" % (len(added), len(removed), len(changed)))
    if added:
        print("追加:", " ".join(added))
    if removed:
        print("削除:", " ".join(removed))
    if changed:
        print("変更:")
        print("\n".join(changed))
    bad = problems(new)
    if bad:
        print("新しいデータの問題 (反映しないこと):")
        print("\n".join("  " + b for b in bad))
        return 1
    return 2 if (added or removed or changed) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
