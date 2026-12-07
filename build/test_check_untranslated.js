// Tests for build/check_untranslated.js on made-up sites (no real pages).
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const CHECK = path.join(__dirname, 'check_untranslated.js');
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL: ' + m); } };
const LANGS = ['en', 'vi', 'ne', 'id', 'my', 'ja'];
const OKFILE = path.join(os.tmpdir(), 'untr-ok-' + process.pid + '.json');
fs.writeFileSync(OKFILE, JSON.stringify({ exact: { 'Japan Practical Toolkit': 'brand' }, patterns: { '^Tokyo [\\u4e00-\\u9fff]+$': 'place' } }));
const EN = { h: 'Your take-home pay', tab: 'Hidden tab text here', js: 'Written by script', ph: 'Enter amount', opt: 'Apr 2026 – Mar 2027' };
function site(pages, skip = []) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'untr-'));
  for (const L of LANGS) {
    if (skip.includes(L)) continue;
    const t = Object.assign({}, pages[L] || {});
    const html = `<!doctype html><html lang="${L}"><head><meta charset="utf-8"><title>${t.title || 'x'} | Japan Practical Toolkit</title></head><body>
<div class="brand">Japan Practical Toolkit</div><h1>${t.h}</h1><div hidden>${t.tab}</div><details><summary>q</summary>${t.det || ''}</details>
<input placeholder="${t.ph}"><select><option>${t.opt}</option><option>Tokyo 東京</option></select><p id="j"></p><code>English code ok here</code>
<script>document.getElementById('j').textContent=${JSON.stringify(t.js)};${t.err ? 'null.x;' : ''}</script></body></html>`;
    fs.mkdirSync(path.join(d, L, 'tool'), { recursive: true });
    fs.writeFileSync(path.join(d, L, 'tool', 'index.html'), html);
  }
  return d;
}
const tr = (L, over = {}) => Object.assign({ h: L + ' heading', tab: L + ' tab', js: L + ' script', ph: L + ' ph', opt: L + ' period', title: L + ' title' }, over);
const good = Object.fromEntries(LANGS.map(L => [L, L === 'en' ? Object.assign({ title: 'Take-home pay' }, EN) : tr(L)]));
function run(d) { const r = spawnSync('node', [CHECK, d], { encoding: 'utf8', env: Object.assign({}, process.env, { UNTRANSLATED_OK: OKFILE }) }); return { code: r.status, out: r.stdout + r.stderr }; }

let r = run(site(good));
ok(r.code === 0, 'clean site → exit 0 (got ' + r.code + ')\n' + r.out);
const cases = [
  ['vi', { h: EN.h }, 'Your take-home pay', 'visible English heading'],
  ['id', { tab: EN.tab }, 'Hidden tab text here', 'English in a hidden element'],
  ['ja', { js: EN.js }, 'Written by script', 'English written by JavaScript'],
  ['my', { ph: EN.ph }, 'Enter amount', 'English placeholder attribute'],
  ['ne', { opt: EN.opt }, 'Apr 2026 – Mar 2027', 'English <option> (the 12-07 bug class)'],
  ['vi', { det: EN.tab }, 'Hidden tab text here', 'English inside closed <details>'],
  ['ne', { h: 'नेपाली please check this' }, '3+ English words', 'ne: 3 English words inside Nepali text'],
  ['my', { h: 'မြန်မာ Japan Practical Toolkit စာ' }, null, 'brand inside Burmese text is allowed'],
  ['vi', { h: 'Japan Practical Toolkit' }, null, 'allow-listed exact string'],
];
for (const [L, over, expect, name] of cases) {
  const pages = Object.assign({}, good, { [L]: tr(L, over) });
  r = run(site(pages));
  if (expect) ok(r.code === 2 && r.out.includes(`/${L}/tool/`) && r.out.includes(expect), name + ' → exit 2 + listed (got ' + r.code + ')\n' + r.out);
  else ok(r.code === 0, name + ' → exit 0 (got ' + r.code + ')\n' + r.out);
}
r = run(site(good, ['my']));
ok(r.code === 1 && r.out.includes('/my/tool/: missing page'), 'missing translated page → exit 1');
r = run(site(Object.assign({}, good, { id: tr('id', { err: true }) })));
ok(r.code === 1 && r.out.includes('cannot read'), 'JS error on a page → exit 1');
r = run(fs.mkdtempSync(path.join(os.tmpdir(), 'untr-empty-')));
ok(r.code === 1, 'empty dist → exit 1');
fs.unlinkSync(OKFILE);
console.log(fails ? `${fails} FAILED` : 'test_check_untranslated: all 13 checks passed');
process.exit(fails ? 1 : 0);
