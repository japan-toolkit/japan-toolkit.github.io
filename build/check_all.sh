#!/bin/sh
# Every check before a deploy, in one command. Stops at the first failure (exit 1).
# usage: sh build/check_all.sh            (from the repo root, branch `source` or a daily/ branch)
# Optional: AXE=/path/to/axe.min.js sh build/check_all.sh   also runs the accessibility check (see build/check_a11y.js).
set -e
cd "$(dirname "$0")/.."
step() { printf '\n== %s\n' "$1"; }
step "build";                 python3 build/build.py
step "calculator tests";      for t in tools/*/test_*.js; do echo "$t"; node "$t" >/dev/null; done
step "Python tool tests";     for t in build/test_*.py; do echo "$t"; python3 -I "$t" >/dev/null; done
step "check script test";     node build/test_check_pages.js
step "live-diff script test"; node build/test_diff_live.js
step "untranslated script test"; node build/test_check_untranslated.js
step "term check";            python3 build/check_terms.py
step "stale translations";    python3 build/check_stale.py
step "official sources";      python3 build/check_sources.py
step "FAQ + page numbers in FACTS.md"; python3 build/check_faq_numbers.py
step "links / hreflang";      python3 build/check_links.py dist
step "pages at 390px";        node build/check_pages.js dist
step "untranslated English";  node build/check_untranslated.js dist
step "takehome year switch";  node build/test_takehome_year.js dist
step "nenkin-refund FY list";  node build/test_nenkin_fy.js dist
step "takehome low-pay notice"; node build/test_takehome_lownote.js dist
step "payslip low-pay notice";  node build/test_payslip_lownote.js dist
step "language picker";       node build/test_lang_picker.js dist
if [ -n "$AXE" ]; then step "accessibility"; node build/check_a11y.js dist "$AXE"; else step "accessibility: skipped (set AXE=...)"; fi
printf '\nALL CHECKS PASSED\n'
