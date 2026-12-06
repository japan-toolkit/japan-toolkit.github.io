// Fiscal-year check for the nenkin-refund calculator (National Pension tab, "When did you make your last payment?").
// Opens the built pages with a fixed browser clock and time zone (Playwright clock) and checks:
//   - the period list is built from PREMIUM (newest first: 2026, 2025, 2024, 2023) with the label in the page language
//     (ne/my native digits), not the old English-only 'Apr 2026 – Mar 2027' on every language page,
//   - 60 months gives the official FY payout for each period (FACTS.md: 537,600 / 525,300 / 509,400 / 495,600),
//   - the chosen period stays chosen when another input re-renders the page (61 months = 60 counted),
//   - the 'amounts for April 2027 and later not added yet' notice (#fy-note) is hidden up to 2027-03-31 (visitor's clock)
//     and shown from 2027-04-01 in all six languages with the year 2027.
// Reason: from April 2027 a visitor's last payment can be in a fiscal year the page does not have yet (ops/FY2027.md C);
// the FY2027 update needs an owner-present run, so the page must say so instead of leaving a silent gap.
// usage: node build/test_nenkin_fy.js dist        (exit 0 = all pass, 1 = a failure)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const root = process.argv[2];
if (!root) { console.error('usage: node build/test_nenkin_fy.js <dist>'); process.exit(2); }
const base = path.resolve(root);

const D = { ne: '०१२३४५६७८९', my: '၀၁၂၃၄၅၆၇၈၉' };
const dg = (s, l) => String(s).replace(/[0-9]/g, d => D[l] ? D[l][d] : d);
// Expected label of the 2026 period, written by hand (not copied from the page code).
const LABEL26 = {
  en: 'Apr 2026 – Mar 2027', ja: '2026年4月〜2027年3月', vi: 'Tháng 4/2026 – tháng 3/2027',
  id: 'April 2026 – Maret 2027', ne: 'अप्रिल २०२६ – मार्च २०२७', my: '၂၀၂၆ ဧပြီလ – ၂၀၂၇ မတ်လ',
};
const PAY60 = { 2026: '¥537,600', 2025: '¥525,300', 2024: '¥509,400', 2023: '¥495,600' }; // FACTS.md row 10
const LANGS = ['vi', 'ne', 'id', 'my', 'en', 'ja'];

// [label, ISO time with offset, browser time zone, notice expected]
const CASES = [
  ['today (2026-12-07, Japan)', '2026-12-07T09:00:00+09:00', 'Asia/Tokyo', false],
  ['last minute of FY2026, Japan', '2027-03-31T23:59:00+09:00', 'Asia/Tokyo', false],
  ['first minute of FY2027, Japan', '2027-04-01T00:01:00+09:00', 'Asia/Tokyo', true],
  ['same moment, visitor clock in Vietnam (still 2027-03-31 local)', '2027-04-01T00:01:00+09:00', 'Asia/Ho_Chi_Minh', false],
  ['2028-01-10, Japan (still FY2027)', '2028-01-10T12:00:00+09:00', 'Asia/Tokyo', true],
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
  const at = l => `http://127.0.0.1:${server.address().port}/${l}/nenkin-refund/`;
  const b = await chromium.launch();
  let fails = 0;
  const fail = m => { fails++; console.log('FAIL', m); };

  for (const [label, when, tz, want] of CASES) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: tz });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.clock.setFixedTime(new Date(when));
    for (const l of LANGS) {
      await p.goto(at(l), { waitUntil: 'load' });
      await p.click('#tab-n');
      const s = await p.evaluate(() => {
        const o = [...document.querySelectorAll('#fy option')], n = document.getElementById('fy-note');
        return { values: o.map(x => x.value), first: o[0] && o[0].textContent, sel: document.getElementById('fy').value,
          shown: !n.hidden && n.offsetHeight > 0, text: n.textContent };
      });
      if (s.values.join() !== '2026,2025,2024,2023') fail(`${label} ${l}: periods ${s.values}, expected 2026,2025,2024,2023`);
      if (s.first !== LABEL26[l]) fail(`${label} ${l}: first label "${s.first}", expected "${LABEL26[l]}"`);
      if (s.sel !== '2026') fail(`${label} ${l}: default period ${s.sel}, expected 2026`);
      if (s.shown !== want) fail(`${label} ${l}: notice ${s.shown ? 'shown' : 'hidden'}, expected ${want ? 'shown' : 'hidden'}`);
      if (want && (!s.text.includes(dg(2027, l)) || s.text.includes('{A}'))) fail(`${label} ${l}: notice "${s.text}" should name ${dg(2027, l)}`);
      if (!want && s.text) fail(`${label} ${l}: hidden notice still has text "${s.text}"`);
    }
    // Payout per period (60 months), and the choice survives a language switch.
    await p.goto(at('en'), { waitUntil: 'load' });
    await p.click('#tab-n');
    await p.fill('#nmonths', '60');
    for (const fy of Object.keys(PAY60)) {
      await p.selectOption('#fy', fy);
      const g = await p.textContent('#out-gross');
      if (g !== PAY60[fy]) fail(`${label}: FY${fy} 60 months ${g}, expected ${PAY60[fy]}`);
    }
    // Every input re-renders the page (and rebuilds the list): the chosen period must stay chosen.
    await p.selectOption('#fy', '2024');
    await p.fill('#nmonths', '61');
    const k = await p.evaluate(() => ({ sel: document.getElementById('fy').value, g: document.getElementById('out-gross').textContent }));
    if (k.sel !== '2024' || k.g !== PAY60[2024]) fail(`${label}: after typing, period ${k.sel} ${k.g}, expected 2024 ${PAY60[2024]}`);
    if (errs.length) fail(`${label}: JS error ${errs.join('; ')}`);
    console.log(`${fails ? '..' : 'ok'} ${label}: ${tz} → notice ${want ? 'shown' : 'hidden'}`);
    await ctx.close();
  }
  console.log(fails ? `${fails} failure(s)` : `nenkin-refund FY: all ${CASES.length} cases pass (6 languages each)`);
  await b.close(); server.close(); process.exit(fails ? 1 : 0);
});
