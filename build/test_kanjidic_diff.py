#!/usr/bin/env python3
"""Tests for build/kanjidic_diff.py: the real kanji.js vs. edited copies (made-up changes only)."""
import io, json, re, sys, tempfile, contextlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import kanjidic_diff as kd

REAL = Path(__file__).resolve().parent.parent / "tools" / "kanji-grade" / "kanji.js"
TEXT = REAL.read_text(encoding="utf-8")
ROWS = json.loads(re.search(r"^const KANJI = (\[.*\]);\s*$", TEXT, re.M).group(1))
fails = 0
tmp = Path(tempfile.mkdtemp())


def check(name, cond):
    global fails
    print(("ok   " if cond else "FAIL ") + name)
    fails += 0 if cond else 1


def write(rows, version="2026-335", text=None):
    p = tmp / ("k%d.js" % len(list(tmp.iterdir())))
    if text is None:
        text = re.sub(r"^const KANJI = .*$", lambda m: "const KANJI = " + json.dumps(rows, ensure_ascii=False, separators=(",", ":")) + ";", TEXT, flags=re.M)
        text = text.replace('"database_version": "2026-311"', '"database_version": "%s"' % version)
    p.write_text(text, encoding="utf-8")
    return str(p)


def run(new_path, old_path=str(REAL)):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = kd.main(["kanjidic_diff.py", old_path, new_path])
    return code, out.getvalue()


def edited(fn):
    rows = json.loads(json.dumps(ROWS))
    fn(rows)
    return rows


def find(rows, k):
    return next(r for r in rows if r[0] == k)


check("real data has 1,026 kanji", len(ROWS) == 1026)
code, out = run(str(REAL))
check("same file → exit 0", code == 0 and "追加 0字 / 削除 0字 / 変更 0件" in out)

code, out = run(write(ROWS))
check("only the version changed → exit 0, versions shown", code == 0 and "2026-311 → 2026-335" in out)

code, out = run(write(edited(lambda r: find(r, "警")[5].append("warn"))))
check("new English meaning → exit 2, named", code == 2 and "警 英語の意味: admonish・commandment → admonish・commandment・warn" in out)

code, out = run(write(edited(lambda r: find(r, "九")[6].remove("Cưu"))))
check("Vietnamese reading removed → exit 2, named", code == 2 and "九 漢越音: Cửu・Cưu → Cửu" in out)

def stroke(r):
    find(r, "一")[2] = 2
code, out = run(write(edited(stroke)))
check("stroke count change → exit 2", code == 2 and "一 画数: 1 → 2" in out)

def swap(r):  # one kanji replaced by another of the same grade: counts stay right
    find(r, "臓")[0] = "鬱"
code, out = run(write(edited(swap)))
check("kanji replaced → added + removed listed", code == 2 and "追加: 鬱" in out and "削除: 臓" in out and "追加 1字 / 削除 1字" in out)

code, out = run(write(edited(lambda r: r.remove(find(r, "臓")))))
check("kanji missing → grade count problem, exit 1", code == 1 and "6年: 190字 (配当表は 191字)" in out)

def no_en(r):
    find(r, "力")[5] = []
code, out = run(write(edited(no_en)))
check("no English meaning → exit 1", code == 1 and "力: 英語の意味がない" in out)

def no_vi(r):
    find(r, "力")[6] = []
code, out = run(write(edited(no_vi)))
check("no Vietnamese reading → exit 1", code == 1 and "力: 漢越音がない" in out)

def no_read(r):
    find(r, "八")[3] = []
    find(r, "八")[4] = []
code, out = run(write(edited(no_read)))
check("no reading at all → exit 1", code == 1 and "八: 読みがない" in out)

def only_on(r):
    find(r, "八")[4] = []
code, out = run(write(edited(only_on)))
check("kun removed but on left → exit 2, not a problem", code == 2 and "問題" not in out)

def grade(r):
    find(r, "警")[1] = 5
code, out = run(write(edited(grade)))
check("grade moved → change listed + both counts wrong → exit 1",
      code == 1 and "警 学年: 6 → 5" in out and "5年: 194字" in out and "6年: 190字" in out)

code, out = run(write(edited(lambda r: r.append(list(r[0])))))
check("duplicate kanji → read error, exit 1", code == 1 and "同じ漢字が2回" in out)

code, out = run(write(None, text="// not data\n"))
check("no KANJI line → exit 1", code == 1 and "読み込みエラー" in out)

code, out = run(str(tmp / "missing.js"))
check("missing file → exit 1", code == 1 and "読み込みエラー" in out)

code, out = run(write(None, text=TEXT.replace('["一",1,1,', '["一",1,', 1)))
check("short row → exit 1", code == 1 and "行の形" in out)

print("FAILED: %d" % fails if fails else "all ok")
sys.exit(1 if fails else 0)
