// Test for build/diff_live.js on two small made-up sites.
// usage: node build/test_diff_live.js
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diff-live-'));
const page = (site, dir, body, head = '<title>T</title>', css = '') => {
  fs.mkdirSync(path.join(tmp, site, dir), { recursive: true });
  fs.writeFileSync(path.join(tmp, site, dir, 'index.html'),
    `<!doctype html><html><head><meta charset="utf-8">${head}<style>${css}</style></head><body>${body}</body></html>`);
};
const js = t => `<p id="x"></p><script>document.getElementById("x").textContent=${JSON.stringify(t)}</script>`;
for (const s of ['old', 'new']) {
  page(s, '', '<h1>Root</h1><p>same</p>');                                 // identical
  page(s, 'css', '<h1>C</h1>', '<title>T</title>', s === 'old' ? 'h1{color:red}' : 'h1{color:blue}'); // file-only
  page(s, 'js', '<h1>J</h1>' + js(s === 'old' ? 'most of it back' : 'part of it back'));              // text set by JS
  page(s, 'faq', `<h1>F</h1><details><summary>Q</summary><p>${s === 'old' ? 'answer one' : 'answer two'}</p></details>`); // closed details
  page(s, 'meta', '<h1>M</h1>', `<title>${s === 'old' ? 'Old title' : 'New title'}</title><meta name="description" content="${s === 'old' ? 'd1' : 'd2'}">`);
  fs.writeFileSync(path.join(tmp, s, 'sitemap.xml'), s === 'old' ? '<a/>' : '<b/>');
}
page('new', 'added', '<h1>Brand new page</h1>');
fs.mkdirSync(path.join(tmp, 'old', 'gone'));
fs.writeFileSync(path.join(tmp, 'old', 'gone', 'index.html'), '<!doctype html><title>G</title><h1>Gone page</h1>');
fs.writeFileSync(path.join(tmp, 'old', '.git'), 'gitdir: /somewhere');  // worktree marker must be ignored

const run = (a, b) => {
  try { return { out: execFileSync('node', [path.join(__dirname, 'diff_live.js'), a, b], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), code: 0 }; }
  catch (e) { return { out: e.stdout, code: e.status }; }
};
let fail = 0;
const check = (ok, msg) => { if (!ok) { fail++; console.log('FAIL ' + msg); } };
const r = run(path.join(tmp, 'old'), path.join(tmp, 'new'));
const has = s => r.out.includes(s);
check(r.code === 2, 'exit 2 expected, got ' + r.code);
check(has('- 旧: most of it back') && has('+ 新: part of it back'), 'text written by JS compared');
check(has('- 旧: answer one') && has('+ 新: answer two'), 'closed <details> answer compared');
check(has('- 旧: [title] Old title') && has('+ 新: [title] New title'), 'title compared');
check(has('- 旧: [description] d1') && has('+ 新: [description] d2'), 'meta description compared');
check(has('+ 新: Brand new page') && has('## /added/'), 'added page listed');
check(has('- 旧: Gone page') && has('## /gone/'), 'removed page listed');
check(!has('## /css/') && /ファイルだけ変更\n\n\/css\/\n/.test(r.out), 'css-only page listed as file-only, not as text change');
check(!has('## /\n') && !has('same'), 'identical page not listed');
check(has('- 変更 sitemap.xml') && !has('.git'), 'other files listed, .git ignored');
check(has('文字が変わるページ: 5'), 'summary count (js, faq, meta, added, gone)');
const same = run(path.join(tmp, 'old'), path.join(tmp, 'old'));
check(same.code === 0 && same.out.includes('文字が変わるページ: 0'), 'same site → exit 0');
const missing = run(path.join(tmp, 'old'), path.join(tmp, 'nope'));
check(missing.code === 1, 'missing directory → exit 1');
fs.rmSync(tmp, { recursive: true, force: true });
if (fail) { console.log(r.out); process.exit(1); }
console.log('diff_live test OK (13 checks)');
