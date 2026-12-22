// Check of the language picker on every built tool page (added 2026-12-23).
// build.py rewrites each tool's picker so that choosing a language goes to the sibling URL /<lang>/<tool>/ (the page
// language comes from the URL, not from localStorage). Nothing else opened the picker, so a broken rewrite (picker
// re-rendering in place, wrong path, missing option) would only be seen by a user. For every tool × 6 languages:
//   - the picker shows the page's own language, has exactly the 6 languages in site order, each option with lang=<code>;
//   - choosing each other language loads /<other>/<tool>/ with <html lang="<other>"> and the picker showing <other>;
//   - no JS errors on any page.
// Tools and languages come from build/build.py (TOOLS / LANGS), so a new tool is checked without editing this file.
// usage: node build/test_lang_picker.js dist        (exit 0 = all pass, 1 = a failure)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const root = process.argv[2];
if (!root) { console.error('usage: node build/test_lang_picker.js <dist>'); process.exit(2); }
const base = path.resolve(root);

const py = fs.readFileSync(path.join(__dirname, 'build.py'), 'utf8');
const list = name => {
  const m = py.match(new RegExp('^' + name + '\\s*=\\s*\\[([^\\]]*)\\]', 'm'));
  if (!m) { console.error(`cannot read ${name} from build.py`); process.exit(1); }
  return [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
};
const TOOLS = list('TOOLS'), LANGS = list('LANGS');
const ONLY = process.env.PICKER_TOOLS ? process.env.PICKER_TOOLS.split(',') : TOOLS; // for a quicker local run

const server = http.createServer((req, res) => {
  let f = path.join(base, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(base)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
  fs.createReadStream(f).pipe(res);
});

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port, origin = `http://127.0.0.1:${port}`;
  const b = await chromium.launch();
  let fails = 0, checks = 0;
  const fail = m => { fails++; console.log('FAIL', m); };
  const ok = (cond, m) => { checks++; if (!cond) fail(m); };
  const state = p => p.evaluate(() => {
    const s = document.getElementById('lang');
    return s && { html: document.documentElement.lang, value: s.value, path: location.pathname,
      opts: [...s.options].map(o => [o.value, o.getAttribute('lang')]) };
  });

  for (const tool of ONLY) {
    for (const l of LANGS) {
      const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
      await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
      const p = await ctx.newPage(), errs = [];
      p.on('pageerror', e => errs.push(e.message));
      const where = `/${l}/${tool}/`;
      await p.goto(origin + where, { waitUntil: 'load' });
      const s = await state(p);
      if (!s) { fail(`${where}: no #lang picker`); await ctx.close(); continue; }
      ok(s.html === l, `${where}: <html lang> is "${s.html}"`);
      ok(s.value === l, `${where}: picker shows "${s.value}"`);
      ok(JSON.stringify(s.opts.map(o => o[0])) === JSON.stringify(LANGS), `${where}: options ${s.opts.map(o => o[0])}`);
      ok(s.opts.every(([v, a]) => v === a), `${where}: option without matching lang= (${JSON.stringify(s.opts)})`);
      for (const o of LANGS) {
        if (o === l) continue;
        if (!s.opts.some(x => x[0] === o)) { fail(`${where} → ${o}: no such option`); continue; }
        await p.goto(origin + where, { waitUntil: 'load' });
        await Promise.all([p.waitForNavigation({ waitUntil: 'load', timeout: 5000 }).catch(() => null), p.selectOption('#lang', o)]);
        const t = await state(p);
        const want = `/${o}/${tool}/`;
        ok(t && t.path === want, `${where} → ${o}: landed on ${t && t.path} (want ${want})`);
        ok(t && t.html === o && t.value === o, `${where} → ${o}: html lang ${t && t.html}, picker ${t && t.value}`);
      }
      ok(errs.length === 0, `${where}: JS errors ${errs.join(' | ')}`);
      await ctx.close();
    }
  }
  await b.close(); server.close();
  console.log(`test_lang_picker: ${ONLY.length} tools × ${LANGS.length} languages, ${checks} checks, ${fails} failed`);
  process.exit(fails ? 1 : 0);
});
