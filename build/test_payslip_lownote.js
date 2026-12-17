// Check of the pay slip reader's 保険料調整制度 notice (#low-note, added 2026-12-18).
// Rule (FACTS.md row 保険料調整制度): part-time workers with 報酬月額 under 130,000 yen (標準報酬月額 ≤ 126,000) may pay
// less health insurance / employees' pension for up to 3 years when the employer applied. The pay slip reader flags such
// a deduction as "lower than usual", so the notice must appear only when gross pay is > 0 and < 130,000 AND the health
// or pension amount is below its expected band; on all six language pages, with T[lang].lowNote and the nenkin link.
// Expectations come from the ROWS bands and the T table in tools/payslip/index.html, not from the page's own check().
// usage: node build/test_payslip_lownote.js dist        (exit 0 = all pass, 1 = a failure)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const root = process.argv[2];
if (!root) { console.error('usage: node build/test_payslip_lownote.js <dist>'); process.exit(2); }
const base = path.resolve(root);

const src = fs.readFileSync(path.join(__dirname, '../tools/payslip/index.html'), 'utf8');
const script = src.split('<script>')[1].split('\n// status:')[0];
const { T, ROWS } = (new Function(script + ';return {T, ROWS}'))();
const LANGS = ['vi', 'ne', 'id', 'my', 'en', 'ja'];
const HREF = 'https://www.nenkin.go.jp/service/kounen/hokenryo/hokenryochosei/gaiyo.html';
const LIMIT = 130000; // 報酬月額 130,000円未満
const band = k => ROWS.find(r => r.k === k).band;
const below = (k, v, gross) => v > 0 && v < Math.floor(gross * band(k)[0]) - 3;
const want = c => c.gross > 0 && c.gross < LIMIT && (below('health', c.health, c.gross) || below('pension', c.pension, c.gross));

// gross = 基本給 only (other earnings set to 0); null = page defaults untouched.
const CASES = [
  { label: 'default sample (260,000)', gross: null },
  { label: '120,000, health low', gross: 120000, health: 4000, pension: 10797 },
  { label: '120,000, both normal (東京 grade 118,000)', gross: 120000, health: 5811, pension: 10797 },
  { label: '120,000, pension low', gross: 120000, health: 5811, pension: 8000 },
  { label: '129,999, health low', gross: 129999, health: 4000, pension: 10797 },
  { label: '130,000, health low (boundary)', gross: 130000, health: 4000, pension: 10797 },
  { label: '120,000, health 0 (not enrolled)', gross: 120000, health: 0, pension: 10797 },
  { label: '200,000, health low (pay too high)', gross: 200000, health: 4000, pension: 18300 },
  { label: 'gross 0', gross: 0, health: 4000, pension: 8000 },
];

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
  // The cases must test both sides of every condition, or they prove nothing.
  const exps = CASES.filter(c => c.gross !== null).map(want);
  if (exps.filter(Boolean).length !== 3) fail(`case set broken: expected 3 'shown' cases, got ${exps.filter(Boolean).length}`);

  for (const l of LANGS) {
    if (!T[l] || !T[l].lowNote) { fail(`${l}: no T.lowNote in the source`); continue; }
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    const seen = [];
    for (const c of CASES) {
      await p.goto(`http://127.0.0.1:${port}/${l}/payslip/`, { waitUntil: 'load' });
      if (c.gross !== null) {
        await p.fill('#in-overtime', '0'); await p.fill('#in-commute', '0'); await p.fill('#in-other', '0');
        await p.fill('#in-base', String(c.gross));
        await p.fill('#in-health', String(c.health)); await p.fill('#in-pension', String(c.pension));
      }
      const s = await p.evaluate(() => {
        const n = document.getElementById('low-note'), a = n.querySelector('a');
        const v = id => +document.getElementById(id).value;
        return { shown: !n.hidden && n.offsetHeight > 0, text: document.getElementById('low-text').textContent,
                 href: a && a.href, gross: v('in-base') + v('in-overtime') + v('in-commute') + v('in-other'),
                 health: v('in-health'), pension: v('in-pension'),
                 hscroll: document.documentElement.scrollWidth > window.innerWidth };
      });
      const exp = want(s);
      checks++;
      if (s.shown !== exp) fail(`${l} ${c.label}: notice ${s.shown ? 'shown' : 'hidden'}, expected ${exp ? 'shown' : 'hidden'}`);
      if (s.shown) {
        if (s.text !== T[l].lowNote) fail(`${l} ${c.label}: text is not T.${l}.lowNote: "${s.text.slice(0, 60)}…"`);
        if (s.href !== HREF) fail(`${l} ${c.label}: link ${s.href}, expected ${HREF}`);
        if (s.hscroll) fail(`${l} ${c.label}: horizontal scroll at 390px with the notice shown`);
      }
      seen.push(s.shown ? 'on' : 'off');
    }
    if (errs.length) fail(`${l}: JS error ${errs.join('; ')}`);
    console.log(`${fails ? '..' : 'ok'} ${l}: ${seen.join(' ')}`);
    await ctx.close();
  }
  console.log(fails ? `${fails} failure(s)` : `payslip 保険料調整制度 notice: all ${checks} checks pass (${LANGS.length} languages × ${CASES.length} cases)`);
  await b.close(); server.close(); process.exit(fails ? 1 : 0);
});
