// Check of the take-home calculator's 保険料調整制度 notice (#low-note, added 2026-12-13).
// The notice must appear only when the 標準報酬月額 (health grade) is 126,000 yen or less and pay > 0,
// i.e. pay below 130,000 yen (FACTS.md row 保険料調整制度), on all six language pages, with the page
// language's text (T[lang].lowNote) and the link to the nenkin gaiyo page.
// Expectations come from insurance.js (healthStd) and the T table in tools/takehome/index.html, not from the page.
// usage: node build/test_takehome_lownote.js dist        (exit 0 = all pass, 1 = a failure)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { healthStd } = require('../tools/takehome/insurance.js');

const root = process.argv[2];
if (!root) { console.error('usage: node build/test_takehome_lownote.js <dist>'); process.exit(2); }
const base = path.resolve(root);

// T table from the source page (same method as build/get_string.js).
const src = fs.readFileSync(path.join(__dirname, '../tools/takehome/index.html'), 'utf8');
const T = (new Function(src.split('<script>')[1].split('\nlet lang')[0].replace(/\/\*@include [\w.-]+\.js\*\//g, '') + ';return T'))();
const LANGS = ['vi', 'ne', 'id', 'my', 'en', 'ja'];
const HREF = 'https://www.nenkin.go.jp/service/kounen/hokenryo/hokenryochosei/gaiyo.html';
const LIMIT = 126000;

// [pay typed, label]; null = the page's default value (250,000), not typed.
const PAYS = [[null, 'default 250,000'], [129999, 'just under 130,000'], [130000, '130,000'], [88000, '88,000'],
              [58000, 'lowest grade'], [0, '0'], [1500000, 'high pay']];
const want = pay => pay > 0 && healthStd(pay) <= LIMIT;

const server = http.createServer((req, res) => {
  let f = path.join(base, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(base)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
  fs.createReadStream(f).pipe(res);
});

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  const b = await chromium.launch();
  let fails = 0, checks = 0;
  const fail = m => { fails++; console.log('FAIL', m); };
  // The boundary must really sit between 129,999 and 130,000, or the cases below test nothing.
  if (!want(129999) || want(130000)) fail(`insurance.js boundary moved: healthStd(129999)=${healthStd(129999)}, healthStd(130000)=${healthStd(130000)}`);

  for (const l of LANGS) {
    if (!T[l] || !T[l].lowNote) { fail(`${l}: no T.lowNote in the source`); continue; }
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(`http://127.0.0.1:${port}/${l}/takehome/`, { waitUntil: 'load' });
    const seen = [];
    for (const [pay, label] of PAYS) {
      if (pay !== null) await p.fill('#pay', String(pay));
      const s = await p.evaluate(() => {
        const n = document.getElementById('low-note'), a = n.querySelector('a');
        return { shown: !n.hidden && n.offsetHeight > 0, text: document.getElementById('low-text').textContent,
                 href: a && a.href, pay: +document.getElementById('pay').value,
                 hscroll: document.documentElement.scrollWidth > window.innerWidth };
      });
      const exp = want(s.pay);
      checks++;
      if (s.shown !== exp) fail(`${l} pay ${label} (${s.pay}, 標準報酬 ${healthStd(s.pay)}): notice ${s.shown ? 'shown' : 'hidden'}, expected ${exp ? 'shown' : 'hidden'}`);
      if (s.shown) {
        if (s.text !== T[l].lowNote) fail(`${l} pay ${label}: text is not T.${l}.lowNote: "${s.text.slice(0, 60)}…"`);
        if (s.href !== HREF) fail(`${l} pay ${label}: link ${s.href}, expected ${HREF}`);
        if (s.hscroll) fail(`${l} pay ${label}: horizontal scroll at 390px with the notice shown`);
      }
      seen.push(`${s.pay}:${s.shown ? 'on' : 'off'}`);
    }
    if (errs.length) fail(`${l}: JS error ${errs.join('; ')}`);
    console.log(`${fails ? '..' : 'ok'} ${l}: ${seen.join(' ')}`);
    await ctx.close();
  }
  console.log(fails ? `${fails} failure(s)` : `takehome 保険料調整制度 notice: all ${checks} checks pass (${LANGS.length} languages × ${PAYS.length} pays)`);
  await b.close(); server.close(); process.exit(fails ? 1 : 0);
});
