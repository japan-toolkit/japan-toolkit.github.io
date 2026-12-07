// Untranslated-text check: finds English text left on the vi/ne/id/my/ja pages.
// Serves <dist> locally, opens every page with Playwright after its scripts run, and reads ALL text
// (hidden tabs, closed <details>, <option>s, and the placeholder / aria-label / title / alt attributes).
// A string on a non-English page is flagged when it is identical to a string on the English page of the
// same tool (≥ 2 Latin words or ≥ 8 Latin letters), or, on ne/my pages, when it is a run of ≥ 3 English words.
// Allowed English is listed in build/untranslated_ok.json: { "exact": {text: reason}, "patterns": {regex: reason} }.
// The site name 'Japan Practical Toolkit' is ignored inside longer text.
// Exit 0 = nothing found, 2 = untranslated text found (listed), 1 = a page could not be read.
// usage: node build/check_untranslated.js dist
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = process.argv[2];
if (!root) { console.error('usage: node build/check_untranslated.js <dist>'); process.exit(1); }
const base = path.resolve(root);
const okFile = process.env.UNTRANSLATED_OK || path.join(__dirname, 'untranslated_ok.json');
const OKJ = fs.existsSync(okFile) ? JSON.parse(fs.readFileSync(okFile, 'utf8')) : {};
const OK_EXACT = OKJ.exact || {}, OK_PAT = Object.keys(OKJ.patterns || {}).map(r => new RegExp(r, 'u'));
const allowed = s => OK_EXACT[s] !== undefined || OK_PAT.some(r => r.test(s));
const BRAND = /\s*\|?\s*Japan Practical Toolkit\s*/g;   // the site name may appear inside translated text
const LANGS = ['vi', 'ne', 'id', 'my', 'ja'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

// pages: /en/<tool>/ and its translations; also the language portals /<lang>/
const pages = {};
if (fs.existsSync(path.join(base, 'en'))) {
  for (const t of fs.readdirSync(path.join(base, 'en')).sort()) {
    if (fs.existsSync(path.join(base, 'en', t, 'index.html'))) pages[t] = `/en/${t}/`;
  }
}
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0].split('#')[0]);
  let f = path.join(base, u);
  if (!f.startsWith(base)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const norm = s => s.replace(/\s+/g, ' ').trim();
const latinWords = s => (s.match(/[A-Za-z][A-Za-z'’-]*/g) || []);
const englishish = s => { const w = latinWords(s); return w.length >= 2 || w.join('').length >= 8; };

async function texts(ctx, url) {
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  const r = await p.goto(url, { waitUntil: 'load' });
  if (!r || r.status() !== 200) { await p.close(); return { err: 'status ' + (r && r.status()) }; }
  await p.waitForTimeout(150);
  const out = await p.evaluate(() => {
    const res = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const tag = n.parentElement && n.parentElement.closest('script,style,noscript,code,[translate=no],[data-untranslated-ok]');
      if (!tag) res.push(n.nodeValue);
    }
    for (const el of document.body.querySelectorAll('[placeholder],[aria-label],[title],[alt]')) {
      for (const a of ['placeholder', 'aria-label', 'title', 'alt']) if (el.hasAttribute(a)) res.push(el.getAttribute(a));
    }
    res.push(document.title);
    const md = document.querySelector('meta[name=description]'); if (md) res.push(md.content);
    return res;
  });
  await p.close();
  if (errs.length) return { err: 'JS error: ' + errs[0] };
  return { list: [...new Set(out.map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean))] };
}

server.listen(0, '127.0.0.1', async () => {
  const origin = `http://127.0.0.1:${server.address().port}`;
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  let found = 0, broken = 0, checked = 0;
  for (const [tool, enUrl] of Object.entries(pages)) {
    const en = await texts(ctx, origin + enUrl);
    if (en.err) { console.log(`${enUrl}: cannot read (${en.err})`); broken++; continue; }
    const enSet = new Set(en.list.filter(englishish));
    for (const L of LANGS) {
      const u = `/${L}/${tool}/`;
      if (!fs.existsSync(path.join(base, L, tool, 'index.html'))) { console.log(`${u}: missing page`); broken++; continue; }
      const t = await texts(ctx, origin + u);
      if (t.err) { console.log(`${u}: cannot read (${t.err})`); broken++; continue; }
      checked++;
      for (const s of t.list) {
        if (allowed(s)) continue;
        let why = null;
        if (enSet.has(s)) why = 'same as the English page';
        else if ((L === 'ne' || L === 'my') && /[A-Za-z]+(?:[ ,.'’-]+[A-Za-z]+){2,}/.test(s.replace(/https?:\/\/\S+/g, '').replace(BRAND, ' '))) why = '3+ English words';
        if (why) { console.log(`${u}: ${why}: "${s.length > 120 ? s.slice(0, 117) + '…' : s}"`); found++; }
      }
    }
  }
  console.log(`${checked} translated pages checked: ${found} untranslated strings, ${broken} pages not readable`);
  await b.close(); server.close();
  process.exit(broken || !checked ? 1 : found ? 2 : 0);
});
