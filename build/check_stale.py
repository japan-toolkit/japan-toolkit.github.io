"""Stale-translation check: find strings whose English was changed in a later commit than a translation.

Example it catches: the payslip pension note — en/ja/vi/id were corrected on 2026-11-08 ('most of this back' →
'part of this back (up to a limit)') but ne/my were not touched, so they kept the old meaning until 2026-11-29.

How: walks the git history of the sources (oldest → newest), reads every user-facing string at each commit and
remembers, per string and language, the last commit that changed it. A translation is "stale" when the English
was changed in a later commit than that translation (and the translation existed before the English change).

Sources read: tools/<tool>/index.html T table, tools/<tool>/faq.json (heading + items), tools/kanji-work/words.js
meanings, build/build.py SHORT + UI dictionaries.

English-only changes that are fine (a typo, a wording that the translations already had right) go in
build/stale_ok.json: {"<id>": {"en": "<the current English>", "why": "..."}}. An entry only counts while the
English is exactly that text, so a later English change is flagged again.

usage: python3 build/check_stale.py [--rev REV] [--ok build/stale_ok.json]
exit 0 = nothing stale, 2 = stale strings (listed), 1 = cannot run (no git history, shallow clone, parse error).
Needs node (for the JS tables). Offline, stdlib only.
"""
import argparse, ast, json, os, re, subprocess, sys, tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
LANGS = ["vi", "ne", "id", "my", "ja"]
PATHS = ["tools", "build/build.py"]


def git(*args, cwd=None):
    return subprocess.run(["git", *args], cwd=cwd or REPO, capture_output=True, text=True, check=True).stdout


def flat(x, path=""):
    if isinstance(x, str):
        yield path, x
    elif isinstance(x, list):
        for i, v in enumerate(x):
            yield from flat(v, f"{path}[{i}]")
    elif isinstance(x, dict):
        for k, v in x.items():
            yield from flat(v, f"{path}.{k}" if path else k)


def node_json(js):
    r = subprocess.run(["node", "-e", js], capture_output=True, text=True)
    if r.returncode:
        raise ValueError(r.stderr.strip().splitlines()[-1] if r.stderr.strip() else "node failed")
    return json.loads(r.stdout)


def strings_T(src):
    """{key: {lang: text}} from a tool page's T table."""
    js = src.split("<script>")[1].split("\nlet lang")[0]
    js = re.sub(r"/\*@include [\w.-]+\.js\*/", "", js)
    T = node_json(js + "\nconsole.log(JSON.stringify(T))")
    out = {}
    for lang, tbl in T.items():
        for k, v in flat(tbl):
            out.setdefault(k, {})[lang] = v
    return out


def strings_faq(src):
    d = json.loads(src)
    out = {}
    if "heading" in d:
        out["faq.heading"] = dict(d["heading"])
    for i, it in enumerate(d.get("items", [])):
        for lang, qa in it.items():
            if isinstance(qa, dict):
                for part, v in qa.items():
                    if isinstance(v, str):
                        out.setdefault(f"faq[{i}].{part}", {})[lang] = v
    return out


def strings_words(src):
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, "words.js")
        Path(p).write_text(src)
        W = node_json(f"const {{WORDS}}=require({json.dumps(p)});console.log(JSON.stringify(WORDS))")
    out = {}
    for s, ws in W.items():
        for w in ws:
            out[f"words.{s}.{w[0]}"] = {k: v for k, v in w[2].items() if isinstance(v, str)}
    return out


def strings_build(src):
    out = {}
    for node in ast.parse(src).body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and getattr(node.targets[0], "id", None) in ("SHORT", "UI"):
            name = node.targets[0].id
            for k, v in ast.literal_eval(node.value).items():
                if isinstance(v, dict) and all(isinstance(x, str) for x in v.values()):
                    out[f"{name}.{k}"] = dict(v)
    return out


def classify(path):
    """(prefix, parser) for a source file, or None."""
    m = re.fullmatch(r"tools/([\w-]+)/index\.html", path)
    if m:
        return m.group(1), strings_T
    m = re.fullmatch(r"tools/([\w-]+)/faq\.json", path)
    if m:
        return m.group(1), strings_faq
    if path == "tools/kanji-work/words.js":
        return "kanji-work", strings_words
    if path == "build/build.py":
        return "build", strings_build
    return None


def history(rev, repo=REPO):
    """Yield (sha, date, subject, {id: {lang: text}}) for every commit touching the sources, oldest first.
    Each snapshot holds every source file as of that commit. Files that fail to parse keep their previous strings
    (counted in the returned warnings list)."""
    log = git("log", "--reverse", "--format=%H\t%ad\t%s", "--date=short", rev, "--", *PATHS, cwd=repo).splitlines()
    cache, per_file, warnings = {}, {}, []
    for line in log:
        sha, date, subj = line.split("\t", 2)
        changed = git("diff-tree", "--root", "--no-commit-id", "-r", "--name-only", sha, "--", *PATHS, cwd=repo).split()
        for path in changed:
            c = classify(path)
            if not c:
                continue
            prefix, parser = c
            try:
                blob = git("rev-parse", f"{sha}:{path}", cwd=repo).strip()
            except subprocess.CalledProcessError:
                per_file.pop(path, None)  # file deleted
                continue
            if blob not in cache:
                try:
                    src = git("cat-file", "blob", blob, cwd=repo)
                    cache[blob] = {f"{prefix}:{k}": v for k, v in parser(src).items()}
                except Exception as e:  # old layout the parser does not understand
                    warnings.append(f"{sha[:7]} {path}: {e}")
                    cache[blob] = None
            if cache[blob] is not None:
                per_file[path] = cache[blob]
        snap = {}
        for strings in per_file.values():
            snap.update(strings)
        yield sha, date, subj, snap
    history.warnings = warnings


def find_stale(rev="HEAD", repo=REPO):
    """Return (stale list, warnings). Each stale item: dict(id, lang, en, tr, en_commit, tr_commit)."""
    last = {}      # (id, lang) -> (index, sha, date)
    prev = {}
    snap = {}
    commits = []
    for i, (sha, date, subj, snap) in enumerate(history(rev, repo)):
        commits.append((sha, date, subj))
        for sid, langs in snap.items():
            old = prev.get(sid, {})
            for lang, text in langs.items():
                if old.get(lang) != text:
                    last[(sid, lang)] = (i, sha, date)
        prev = snap
    stale = []
    for sid, langs in sorted(snap.items()):
        if "en" not in langs:
            continue
        en_i, en_sha, en_date = last[(sid, "en")]
        for lang in LANGS:
            if lang not in langs:
                continue
            tr_i, tr_sha, tr_date = last[(sid, lang)]
            if tr_i < en_i:
                stale.append(dict(id=sid, lang=lang, en=langs["en"], tr=langs[lang],
                                  en_commit=f"{en_sha[:7]} {en_date}", tr_commit=f"{tr_sha[:7]} {tr_date}"))
    return stale, getattr(history, "warnings", []), len(commits)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rev", default="HEAD")
    ap.add_argument("--ok", default=str(REPO / "build" / "stale_ok.json"))
    ap.add_argument("--repo", default=str(REPO))
    a = ap.parse_args()
    repo = Path(a.repo)
    try:
        if git("rev-parse", "--is-shallow-repository", cwd=repo).strip() == "true":
            print("check_stale: shallow clone — history incomplete. Run `git fetch --unshallow` first.")
            return 1
        stale, warnings, n = find_stale(a.rev, repo)
    except (subprocess.CalledProcessError, FileNotFoundError, ValueError) as e:
        print(f"check_stale: cannot run: {e}")
        return 1
    okt = Path(a.ok).read_text() if Path(a.ok).is_file() else ""
    ok = json.loads(okt) if okt.strip() else {}
    shown, skipped, unused = [], 0, set(ok)
    for s in stale:
        e = ok.get(s["id"])
        if e and e.get("en") == s["en"] and s["lang"] in e.get("langs", LANGS):
            skipped += 1
            unused.discard(s["id"])
            continue
        shown.append(s)
    for w in warnings:
        print("warning: could not read", w)
    for s in shown:
        print(f"STALE {s['id']} [{s['lang']}]: English changed {s['en_commit']}, {s['lang']} last changed {s['tr_commit']}")
        print(f"   en: {s['en'][:140]}")
        print(f"   {s['lang']}: {s['tr'][:140]}")
    for u in sorted(unused):
        print(f"note: stale_ok entry {u} no longer needed (English changed again or translation updated)")
    print(f"check_stale: {n} commits, {len(shown)} stale, {skipped} allowed by stale_ok.json")
    return 2 if shown else 0


if __name__ == "__main__":
    sys.exit(main())
