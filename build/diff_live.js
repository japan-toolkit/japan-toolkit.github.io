// What would visitors see change? Compares the visible text of two built sites (e.g. the live `main` and a new dist/)
// page by page, after the page scripts have run (tool pages fill their text from JS, so the HTML alone is not enough).
// Per page it reads: <title>, meta description, and the body text at 390px with every <details> opened (FAQ answers).
// Only the first screen state is compared (no clicks or typing): calculator results for other inputs are not covered.
// Output: a Japanese report for the owner (Markdown) on stdout, or into --out <file>.
// Exit: 0 = no text difference and no file difference, 2 = differences listed, 1 = error (page failed to load etc.).
// usage: node build/diff_live.js <old_site_dir> <new_site_dir> [--out report.md]
//   live site: git worktree add /tmp/live origin/main  (then: node build/diff_live.js /tmp/live dist)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const args = process.argv.slice(2);
let outFile = null;
const oi = args.indexOf('--out');
if (oi >= 0) { outFile = args[oi + 1]; args.splice(oi, 2); }
if (args.length !== 2 || !outFile && oi >= 0) { console.error('usage: node build/diff_live.js <old_site_dir> <new_site_dir> [--out report.md]'); process.exit(1); }
const [oldRoot, newRoot] = args.map(a => path.resolve(a));
for (const r of [oldRoot, newRoot]) if (!fs.existsSync(r) || !fs.statSync(r).isDirectory()) { console.error('not a directory: ' + r); process.exit(1); }

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.xml': 'application/xml', '.txt': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

function listFiles(base) {
  const files = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d).sort()) {
      const p = path.join(d, f);
      if (f === '.git') continue;  // a git worktree has a .git file or folder
      if (fs.statSync(p).isDirectory()) walk(p);
      else files.push(path.relative(base, p).split(path.sep).join('/'));
    }
  })(base);
  return files;
}
const pageUrl = f => '/' + f.replace(/index\.html$/, '');

function serve(base) {
  return new Promise(resolve => {
    const s = http.createServer((req, res) => {
      const u = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
      let f = path.join(base, u);
      if (!f.startsWith(base)) { res.writeHead(403); return res.end(); }
      if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
      if (!fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    });
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
}

async function readText(ctx, origin, u) {
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  const r = await p.goto(origin + u, { waitUntil: 'load' });
  if (!r || r.status() !== 200) errs.push('HTTP ' + (r && r.status()));
  await p.waitForTimeout(150);
  const lines = await p.evaluate(() => {
    document.querySelectorAll('details').forEach(d => { d.open = true; });
    const meta = document.querySelector('meta[name="description"]');
    const out = ['[title] ' + document.title.trim()];
    if (meta) out.push('[description] ' + (meta.getAttribute('content') || '').trim());
    for (const l of document.body.innerText.split('\n')) { const t = l.replace(/\s+/g, ' ').trim(); if (t) out.push(t); }
    return out;
  });
  await p.close();
  return { lines, errs };
}

// Line diff (LCS). Returns [['-', line] | ['+', line]] in page order.
function diff(a, b) {
  const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push(['-', a[i++]]);
    else out.push(['+', b[j++]]);
  }
  while (i < n) out.push(['-', a[i++]]);
  while (j < m) out.push(['+', b[j++]]);
  return out;
}

(async () => {
  const oldFiles = listFiles(oldRoot), newFiles = listFiles(newRoot);
  const oldSet = new Set(oldFiles), newSet = new Set(newFiles);
  const isPage = f => f.endsWith('index.html');
  const added = newFiles.filter(f => !oldSet.has(f)), removed = oldFiles.filter(f => !newSet.has(f));
  const changedFiles = newFiles.filter(f => oldSet.has(f) && !fs.readFileSync(path.join(oldRoot, f)).equals(fs.readFileSync(path.join(newRoot, f))));
  const pages = [...new Set([...oldFiles, ...newFiles].filter(isPage))].sort();

  const [so, sn] = await Promise.all([serve(oldRoot), serve(newRoot)]);
  const oo = `http://127.0.0.1:${so.address().port}`, no = `http://127.0.0.1:${sn.address().port}`;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const textDiffs = [], errors = [], sameText = [];
  for (const f of pages) {
    const u = pageUrl(f);
    const o = oldSet.has(f) ? await readText(ctx, oo, u) : { lines: [], errs: [] };
    const n = newSet.has(f) ? await readText(ctx, no, u) : { lines: [], errs: [] };
    for (const e of o.errs) errors.push(`${u} (旧): ${e}`);
    for (const e of n.errs) errors.push(`${u} (新): ${e}`);
    const d = diff(o.lines, n.lines);
    if (d.length) textDiffs.push([u, d]);
    else if (changedFiles.includes(f)) sameText.push(u);
  }
  await b.close(); so.close(); sn.close();

  const r = [];
  r.push('# 公開中のサイトとの違い（訪問者に見える文字）', '');
  r.push(`旧: ${oldRoot}  /  新: ${newRoot}`, '');
  r.push(`- ページ数: 旧 ${oldFiles.filter(isPage).length} → 新 ${newFiles.filter(isPage).length}`);
  r.push(`- 文字が変わるページ: ${textDiffs.length}`);
  r.push(`- 文字は同じでファイルだけ変わるページ（見た目・構造・色など）: ${sameText.length}`);
  r.push(`- その他のファイル（sitemap など）の変更: ${changedFiles.filter(f => !isPage(f)).length}、追加 ${added.filter(f => !isPage(f)).length}、削除 ${removed.filter(f => !isPage(f)).length}`);
  r.push('- 比べたもの: タイトル、説明文（検索結果に出る文）、最初の画面の本文（FAQ は開いた状態）。計算結果は初期値のみ。', '');
  if (errors.length) { r.push('## 読み込みエラー', ''); for (const e of errors) r.push('- ' + e); r.push(''); }
  for (const [u, d] of textDiffs) {
    r.push(`## ${u}`, '');
    for (const [s, l] of d) r.push(`${s === '-' ? '- 旧:' : '+ 新:'} ${l}`);
    r.push('');
  }
  if (sameText.length) { r.push('## 文字は同じ、ファイルだけ変更', '', sameText.join(' '), ''); }
  const other = [...changedFiles.filter(f => !isPage(f)).map(f => '変更 ' + f), ...added.filter(f => !isPage(f)).map(f => '追加 ' + f), ...removed.filter(f => !isPage(f)).map(f => '削除 ' + f)];
  if (other.length) { r.push('## その他のファイル', ''); for (const o of other) r.push('- ' + o); r.push(''); }
  const text = r.join('\n');
  if (outFile) fs.writeFileSync(outFile, text); else process.stdout.write(text);
  console.error(`diff_live: ${textDiffs.length} pages with text changes, ${sameText.length} file-only, ${other.length} other files, ${errors.length} errors`);
  process.exit(errors.length ? 1 : (textDiffs.length || sameText.length || other.length) ? 2 : 0);
})().catch(e => { console.error(e); process.exit(1); });
