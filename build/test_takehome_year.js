// Year check for the take-home calculator: which tax year (源泉徴収税額表 令和8年分 / 令和9年分) the page picks by itself.
// Opens the built /en/takehome/ page with a fixed browser clock and time zone (Playwright clock) and checks:
//   - the pressed year button (2026 / 2027) for dates around 2027-01-01 and in 2028 (the page clamps to 2027),
//   - the shown take-home equals engine.js + insurance.js for that year (default inputs: 250,000 yen pay,
//     10,000 yen commuting, 東京, 0 dependants), and that 2026 and 2027 give different results (so the check can tell them apart),
//   - clicking the other year button switches the result,
//   - the 'tables for this year not added yet' notice (#y-note) is hidden up to 2027 and shown from 2028 with the
//     visitor's year (native digits in ne/my) in all six languages.
// Reason: the year switches on its own on 2027-01-01 (ops/FY2027.md D); this proves it now instead of 'check once in January'.
// The year is the visitor's own clock (local time zone), so a visitor in Vietnam (UTC+7) switches 2 hours after Japan.
// usage: node build/test_takehome_year.js dist        (exit 0 = all pass, 1 = a failure)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { withholdingKou } = require('../tools/takehome/engine.js');
const { premiums, HEALTH_RATE_FY2026 } = require('../tools/takehome/insurance.js');

const root = process.argv[2];
if (!root) { console.error('usage: node build/test_takehome_year.js <dist>'); process.exit(2); }
const base = path.resolve(root);

// Same formula as calc() in tools/takehome/index.html (monthly pay, no resident tax).
function expectedNet(y) {
  const pay = 250000, commute = 10000;
  const ins = premiums(pay, { healthRate: HEALTH_RATE_FY2026['東京'] / 100, age40to64: false });
  const A = Math.max(0, pay - commute - ins.total);
  return pay - ins.total - withholdingKou(A, 0, y);
}
const yen = n => '¥' + Math.round(n).toLocaleString('en-US');

// [label, ISO time with offset, browser time zone, expected year]
const CASES = [
  ['today (2026-12-04, Japan)', '2026-12-04T09:00:00+09:00', 'Asia/Tokyo', 2026],
  ['last minute of 2026, Japan', '2026-12-31T23:59:00+09:00', 'Asia/Tokyo', 2026],
  ['first minute of 2027, Japan', '2027-01-01T00:01:00+09:00', 'Asia/Tokyo', 2027],
  ['same moment, visitor clock in Vietnam (still 2026-12-31 local)', '2027-01-01T00:01:00+09:00', 'Asia/Ho_Chi_Minh', 2026],
  ['2027-06-15, Japan', '2027-06-15T12:00:00+09:00', 'Asia/Tokyo', 2027],
  ['2028-01-10, Japan (no 2028 table yet: page clamps to 2027)', '2028-01-10T12:00:00+09:00', 'Asia/Tokyo', 2027],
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
  const url = `http://127.0.0.1:${server.address().port}/en/takehome/`;
  const b = await chromium.launch();
  let fails = 0;
  const fail = m => { fails++; console.log('FAIL', m); };
  const E = { 2026: yen(expectedNet(2026)), 2027: yen(expectedNet(2027)) };
  if (E[2026] === E[2027]) fail(`test inputs give the same result in 2026 and 2027 (${E[2026]}); choose other inputs`);

  for (const [label, when, tz, y] of CASES) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, timezoneId: tz });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    const p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.clock.setFixedTime(new Date(when));
    await p.goto(url, { waitUntil: 'load' });
    const s = await p.evaluate(() => ({
      pressed: [...document.querySelectorAll('.year button[aria-pressed="true"]')].map(x => +x.dataset.y),
      net: document.getElementById('v-net').textContent, now: new Date().getFullYear() }));
    if (errs.length) fail(`${label}: JS error ${errs.join('; ')}`);
    if (s.pressed.length !== 1 || s.pressed[0] !== y) fail(`${label}: pressed year ${JSON.stringify(s.pressed)}, expected [${y}] (browser year ${s.now})`);
    if (s.net !== E[y]) fail(`${label}: take-home ${s.net}, expected ${E[y]} (${y} table)`);
    // The other year button must switch the result.
    const o = y === 2026 ? 2027 : 2026;
    await p.click(`#y${o}`);
    const s2 = await p.evaluate(() => ({ pressed: document.querySelector('.year button[aria-pressed="true"]').dataset.y, net: document.getElementById('v-net').textContent }));
    if (+s2.pressed !== o || s2.net !== E[o]) fail(`${label}: after clicking ${o}: pressed ${s2.pressed}, take-home ${s2.net}, expected ${E[o]}`);
    // Notice: only when the visitor's year has no table yet.
    const want = s.now > 2027;
    const note = await p.evaluate(() => { const n = document.getElementById('y-note'); return { shown: !n.hidden && n.offsetHeight > 0, text: n.textContent }; });
    if (note.shown !== want) fail(`${label}: notice ${note.shown ? 'shown' : 'hidden'}, expected ${want ? 'shown' : 'hidden'}`);
    if (want) {
      const D = { ne: '०१२३४५६७८९', my: '၀၁၂၃၄၅၆၇၈၉' };
      for (const l of ['vi', 'ne', 'id', 'my', 'en', 'ja']) {
        await p.goto(url.replace('/en/', `/${l}/`), { waitUntil: 'load' });
        const t = await p.evaluate(() => { const n = document.getElementById('y-note'); return n.hidden ? '' : n.textContent; });
        const yy = String(s.now).replace(/[0-9]/g, d => D[l] ? D[l][d] : d), y27 = '2027'.replace(/[0-9]/g, d => D[l] ? D[l][d] : d);
        if (!t.includes(yy) || !t.includes(y27) || t.includes('{Y}')) fail(`${label}: ${l} notice "${t}" should name ${yy} and ${y27}`);
      }
      if (errs.length) fail(`${label}: JS error on a language page ${errs.join('; ')}`);
    }
    console.log(`${fails ? '..' : 'ok'} ${label}: ${tz} → ${s.pressed} ${s.net}; click ${o} → ${s2.net}`);
    await ctx.close();
  }
  console.log(fails ? `${fails} failure(s)` : `takehome year: all ${CASES.length} cases pass (2026 ${E[2026]}, 2027 ${E[2027]})`);
  await b.close(); server.close(); process.exit(fails ? 1 : 0);
});
