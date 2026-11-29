"""Tests for build/check_stale.py on made-up git repositories (no real site text).
usage: python3 -I build/test_check_stale.py   -> prints OK, exit 1 on the first failure."""
import json, os, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = HERE / "check_stale.py"
fails = []


def check(name, cond):
    if not cond:
        fails.append(name)
        print("FAIL", name)


def page(T):
    return "<html><body><script>const T=" + json.dumps(T, ensure_ascii=False) + ";\nlet lang='en';</script></body></html>"


def tbl(**over):
    base = {l: {"title": f"t-{l}", "note": f"n-{l}"} for l in ["vi", "ne", "id", "my", "en", "ja"]}
    for k, v in over.items():
        lang, key = k.split("__")
        base[lang][key] = v
    return base


class Repo:
    def __init__(self):
        self.d = tempfile.mkdtemp()
        self.git("init", "-q")
        self.git("config", "user.name", "t"); self.git("config", "user.email", "t@example.invalid")

    def git(self, *a):
        return subprocess.run(["git", *a], cwd=self.d, capture_output=True, text=True, check=True).stdout

    def write(self, path, text, msg):
        p = Path(self.d) / path
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text)
        self.git("add", "-A"); self.git("commit", "-q", "-m", msg)

    def run(self, ok=None):
        okp = Path(self.d) / "ok.json"
        okp.write_text(json.dumps(ok or {}))
        r = subprocess.run([sys.executable, "-I", str(SCRIPT), "--repo", self.d, "--ok", str(okp)], capture_output=True, text=True)
        return r.returncode, r.stdout


# 1. English changed later than ne/my → both flagged, others not
r = Repo()
r.write("tools/a/index.html", page(tbl()), "first")
r.write("tools/a/index.html", page(tbl(en__note="N2", vi__note="v2", id__note="i2", ja__note="j2")), "en fix, ne/my missed")
code, out = r.run()
check("1 exit 2", code == 2)
check("1 ne flagged", "STALE a:note [ne]" in out)
check("1 my flagged", "STALE a:note [my]" in out)
check("1 vi not flagged", "[vi]" not in out)
check("1 title not flagged", "a:title" not in out)

# 2. translation fixed in a later commit → clean
r.write("tools/a/index.html", page(tbl(en__note="N2", vi__note="v2", id__note="i2", ja__note="j2", ne__note="ne2", my__note="my2")), "ne/my follow")
code, out = r.run()
check("2 clean after follow-up", code == 0 and "0 stale" in out)

# 3. new key added in all languages later → not stale; key added in en only → no translation, not stale
T = tbl(en__note="N2", vi__note="v2", id__note="i2", ja__note="j2", ne__note="ne2", my__note="my2")
for l in T:
    T[l]["extra"] = f"x-{l}"
T["en"]["enonly"] = "only english"
r.write("tools/a/index.html", page(T), "new keys")
code, out = r.run()
check("3 new keys clean", code == 0)

# 4. allow-list: matching English → allowed; English changed again → flagged again + note
T["en"]["title"] = "T2"
r.write("tools/a/index.html", page(T), "en-only typo")
code, out = r.run()
check("4a flagged without ok", code == 2 and out.count("STALE a:title") == 5)
code, out = r.run({"a:title": {"en": "T2", "why": "typo"}})
check("4b allowed", code == 0 and "5 allowed" in out)
code, out = r.run({"a:title": {"en": "T2", "why": "typo", "langs": ["vi"]}})
check("4c langs limits the allowance", code == 2 and "[vi]" not in out and out.count("STALE a:title") == 4)
T["en"]["title"] = "T3"
r.write("tools/a/index.html", page(T), "en changed again")
code, out = r.run({"a:title": {"en": "T2", "why": "typo"}})
check("4d old allowance no longer counts", code == 2 and out.count("STALE a:title") == 5)
check("4e unused entry noted", "stale_ok entry a:title no longer needed" in out)

# 5. faq.json, words.js and build.py dictionaries
r = Repo()
faq = {"heading": {l: f"h-{l}" for l in ["vi", "ne", "id", "my", "en", "ja"]},
       "items": [{l: {"q": f"q-{l}", "a": f"a-{l}"} for l in ["vi", "ne", "id", "my", "en", "ja"]}]}
words = 'const WORDS = {s1: [["危険","きけん",{vi:"v",ne:"n",id:"i",my:"m",en:"Danger",ja:"j"}]]};\nif (typeof module !== "undefined") module.exports = { WORDS };\n'
build = 'X = 1\nUI = {\n "more": {"vi":"v","ne":"n","id":"i","my":"m","en":"More","ja":"j"},\n}\nSHORT = {"a": {"vi":"v","ne":"n","id":"i","my":"m","en":"A","ja":"j"}}\n'
r.write("tools/a/faq.json", json.dumps(faq), "faq")
r.write("tools/kanji-work/words.js", words, "words")
r.write("build/build.py", build, "build")
code, out = r.run()
check("5a clean", code == 0)
faq["items"][0]["en"]["a"] = "a2"
r.write("tools/a/faq.json", json.dumps(faq), "faq en")
r.write("tools/kanji-work/words.js", words.replace('en:"Danger"', 'en:"Danger!"').replace('vi:"v"', 'vi:"v2"'), "words en+vi")
r.write("build/build.py", build.replace('"en":"More"', '"en":"More tools"'), "build en")
code, out = r.run()
check("5b faq flagged", out.count("STALE a:faq[0].a") == 5)
check("5c words: vi follows, 4 flagged", out.count("STALE kanji-work:words.s1.危険") == 4 and "危険 [vi]" not in out)
check("5d build UI flagged", out.count("STALE build:UI.more") == 5)
check("5e SHORT untouched", "SHORT" not in out)
check("5f heading untouched", "heading" not in out)

# 6. a broken revision is skipped with a warning, the check still runs
r.write("tools/b/index.html", "<html>no script here</html>", "broken page")
code, out = r.run()
check("6 broken revision warned", "warning: could not read" in out and "check_stale:" in out)

# 7. shallow clone → exit 1 with a clear message
sh = tempfile.mkdtemp()
subprocess.run(["git", "clone", "-q", "--depth", "1", "file://" + r.d, sh], check=True, capture_output=True)
p = subprocess.run([sys.executable, "-I", str(SCRIPT), "--repo", sh, "--ok", os.devnull], capture_output=True, text=True)
check("7 shallow → exit 1", p.returncode == 1 and "shallow" in p.stdout)

if fails:
    print(f"{len(fails)} FAILED")
    sys.exit(1)
print("OK test_check_stale (20 checks)")
