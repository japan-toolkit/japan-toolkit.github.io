// Untranslated-text check: finds English text left on the vi/ne/id/my/ja pages.
// Serves <dist> locally, opens every page with Playwright after its scripts run, and reads ALL text
// (hidden tabs, closed <details>, <option>s, and the placeholder / aria-label / title / alt attributes).
// A string on a non-English page is flagged when it is identical to a string on the English page of the
// same tool (≥ 2 Latin words or ≥ 8 Latin letters), or, on ne/my pages, when it is a run of ≥ 3 English words.
// On vi/id pages (Latin script) an English phrase inside a translated line is found with a word list: a run of ≥ 3
// consecutive plain-ASCII words that all occur on the English page of the same tool in the same screen state
// ("English phrase inside the line"). Words that are also normal vi/id words are listed under "native" in
// build/untranslated_ok.json ({ "vi": [...], "id": [...] }), so a run of them is not flagged; proper names that stay
// in English or romaji inside vi/id text (official organisation names, place names) are listed under "names".
// On ja pages the same word-list rule runs with a run of ≥ 1 word: Japanese text has no Latin words of its own, so even
// one English word from the English page (e.g. 'Correct!' left in a Japanese line) is flagged. Latin words that are
// normal in Japanese text (abbreviations such as PDF) can be listed under "native" → "ja".
// Allowed English is listed in build/untranslated_ok.json: { "exact": {text: reason}, "patterns": {regex: reason} }.
// The site name 'Japan Practical Toolkit' is ignored inside longer text.
// Text whose nearest lang attribute (below <html>) is English, e.g. <span lang="en">, is intentional English and skipped.
// After the first screen, the screen states in build/untranslated_states.json are read too (results after typing
// numbers, other tabs, quiz answers and the result screen): each state starts from a fresh page and runs the same steps
// on the English page and on each translated page; the translated page is compared with the English page in that state.
// A state for a screen that only some languages have (e.g. the Hán-Việt mode of kanji-grade, vi only) lists them in
// "langs": [...] and gives "enSteps": the steps that bring the English page to the matching screen (e.g. the same
// answers in another mode), so the translated page is still compared with English text of the same kind.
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
const statesFile = process.env.UNTRANSLATED_STATES || path.join(__dirname, 'untranslated_states.json');
const STATES = fs.existsSync(statesFile) ? JSON.parse(fs.readFileSync(statesFile, 'utf8')) : {};
const NATIVE = Object.fromEntries(Object.entries(OKJ.native || {}).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [k, new Set(v.map(w => w.toLowerCase()))]));
const NAMES = Object.keys(OKJ.names || {}).sort((a, b) => b.length - a.length);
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
const TOKEN = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu;
const JOIN = /^[\s,.:;()\/'’-]*$/;   // what may stand between two words of one phrase (no digits, no other words)
const vocab = list => { const v = new Set(); for (const s of list) for (const w of s.match(TOKEN) || []) v.add(w.toLowerCase()); return v; };
// longest run of ≥ min words (vi/id 3, ja 1) that are plain ASCII, on the English page, and not a known native word; null if none
const MIN_RUN = { vi: 3, id: 3, ja: 1 };
function englishRun(s, enVocab, native, min = 3) {
  s = s.replace(/https?:\/\/\S+/g, ' # ').replace(BRAND, ' # ');
  for (const n of NAMES) s = s.split(n).join(' # ');   // '#' ends a phrase: a name is not part of an English run
  let best = null, run = [], prevEnd = 0;
  const flush = () => { if (run.length >= min && (!best || run.length > best.n)) best = { n: run.length, text: s.slice(run[0].i, run[run.length - 1].e) }; run = []; };
  for (const m of s.matchAll(TOKEN)) {
    const w = m[0], lw = w.toLowerCase();
    const eng = /^[A-Za-z'’]+$/.test(w) && enVocab.has(lw) && !(native && native.has(lw));
    if (!eng || (run.length && !JOIN.test(s.slice(prevEnd, m.index)))) flush();
    if (eng) run.push({ i: m.index, e: m.index + w.length });
    prevEnd = m.index + w.length;
  }
  flush();
  return best && best.text;
}
const englishish = s => { const w = latinWords(s); return w.length >= 2 || w.join('').length >= 8; };

// Every page gets the same seeded Math.random, so the same steps on a fresh page always give the same quiz order.
// This lets the 'answer' step pick the right (or a wrong) option on purpose. At the first 'answer' step of a state a
// probe page is opened in a separate browser context (so nothing it stores reaches the real page) and the steps so far
// are replayed on it; from then on it follows the real page step by step. For each 'answer' the probe answers with the
// first option, the option the probe page then marks as right is noted, and that one (or another one) is clicked on the
// real page. The real page must then mark the clicked option as expected, otherwise the state is broken (exit 1), so a
// quiz whose order cannot be reproduced is never read silently in the wrong state.
// step: ["answer", "right" | "wrong", <options selector>, <selector the page puts on the right option after answering>]
const SEED = `(() => { let a = 20261221; Math.random = function () { a |= 0; a = a + 0x6D2B79F5 | 0;
  let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();`;
async function newCtx(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.addInitScript(SEED);
  return ctx;
}
async function doStep(p, st) {
  const [op, sel, val] = st;
  const el = op === 'nth' ? p.locator(sel).nth(val) : p.locator(sel).first();   // a locator, not a handle: pages re-render their controls
  if (!(await el.count())) return `element not found: ${sel}`;
  try {
    if (op === 'fill') await el.fill(String(val));
    else if (op === 'check') await el.check();
    else if (op === 'click' || op === 'nth') await el.click();
    else if (op === 'select') await el.selectOption(String(val));
    else return `unknown step: ${op}`;
  } catch (e) { return `step ${op} ${sel} failed: ${e.message.split('\n')[0]}`; }
  await p.waitForTimeout(30);
  return null;
}
const marked = (loc, m) => loc.evaluate((el, m) => el.matches(m), m);
async function answer(p, st, env) {
  const [, which, opts, mark] = st;
  if (which !== 'right' && which !== 'wrong') return `answer step: '${which}' is not right or wrong`;
  if (!env.probe) {
    env.probeCtx = await newCtx(env.browser);
    env.probe = await env.probeCtx.newPage();
    await env.probe.goto(env.url, { waitUntil: 'load' }); await env.probe.waitForTimeout(150);
    for (const s of env.log) { const e = await doStep(env.probe, s); if (e) return 'answer probe: ' + e; }
  }
  const q = env.probe.locator(opts), n = await q.count();
  if (!n) return `element not found: ${opts}`;
  if (which === 'wrong' && n < 2) return 'answer step: only one option, no wrong answer';
  let e = await doStep(env.probe, ['nth', opts, 0]); if (e) return 'answer probe: ' + e;
  let r = -1;
  for (let i = 0; i < n; i++) if (await marked(q.nth(i), mark)) { r = i; break; }
  if (r < 0) return `answer probe: no option matches ${mark}`;
  const idx = which === 'right' ? r : (r + 1) % n;
  e = await doStep(p, ['nth', opts, idx]); if (e) return e;
  env.log.push(['nth', opts, idx]);
  if (await marked(p.locator(opts).nth(idx), mark) !== (which === 'right'))
    return `answer step: the ${which} answer was not marked so (quiz order not reproducible?)`;
  return null;
}
async function runSteps(p, steps, env) {
  for (const st of steps) {
    const [op, sel, val] = st;
    if (op === 'repeat') {
      for (let i = 0; i < sel; i++) {
        if (!(await p.locator(val[0][0] === 'answer' ? val[0][2] : val[0][1]).count())) break;
        const e = await runSteps(p, val, env); if (e) return e;
      }
      continue;
    }
    if (op === 'answer') { const e = await answer(p, st, env); if (e) return e; continue; }
    const e = await doStep(p, st); if (e) return e;
    env.log.push(st);
    if (env.probe) { const pe = await doStep(env.probe, st); if (pe) return 'answer probe: ' + pe; }
  }
  return null;
}

async function texts(ctx, url, steps) {
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  const r = await p.goto(url, { waitUntil: 'load' });
  if (!r || r.status() !== 200) { await p.close(); return { err: 'status ' + (r && r.status()) }; }
  await p.waitForTimeout(150);
  if (steps) {
    const env = { url, browser: ctx.browser(), log: [] };
    const e = await runSteps(p, steps, env);
    if (env.probeCtx) await env.probeCtx.close();
    if (e) { await p.close(); return { err: e }; }
    await p.waitForTimeout(100);
  }
  const out = await p.evaluate(() => {
    const res = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const tag = n.parentElement && n.parentElement.closest('script,style,noscript,code,[translate=no],[data-untranslated-ok]');
      const L = n.parentElement && n.parentElement.closest('[lang]');
      const en = L && L !== document.documentElement && /^en\b/i.test(L.getAttribute('lang'));
      if (!tag && !en) res.push(n.nodeValue);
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
  const ctx = await newCtx(b);
  let found = 0, broken = 0, checked = 0;
  let states = 0;
  for (const tool of Object.keys(STATES)) if (!tool.startsWith('_') && !pages[tool]) { console.log(`untranslated_states.json: no page for tool '${tool}'`); broken++; }
  for (const [tool, list] of Object.entries(STATES)) for (const st of tool.startsWith('_') ? [] : list) {
    const bad = Array.isArray(st.langs) ? st.langs.filter(L => !LANGS.includes(L)) : [];
    if (st.langs && (!Array.isArray(st.langs) || !st.langs.length || bad.length)) { console.log(`untranslated_states.json: ${tool} [${st.name}]: bad langs ${JSON.stringify(st.langs)}`); broken++; st.skip = true; }
    else if (st.langs && !st.enSteps) { console.log(`untranslated_states.json: ${tool} [${st.name}]: langs needs enSteps (the English page has no such screen)`); broken++; st.skip = true; }
  }
  for (const [tool, enUrl] of Object.entries(pages)) {
    const seen = {};   // per page: strings already reported, so a string seen in several states is listed once
    for (const st of [{ name: 'first screen', steps: null }].concat(STATES[tool] || [])) {
      if (st.skip) continue;
      const where = st.steps ? ` [${st.name}]` : '';
      const en = await texts(ctx, origin + enUrl, st.enSteps || st.steps);
      if (en.err) { console.log(`${enUrl}${where}: cannot read (${en.err})`); broken++; continue; }
      if (st.steps) states++;
      const enSet = new Set(en.list.filter(englishish));
      const enVocab = vocab(en.list);
      for (const L of LANGS) {
        if (st.langs && !st.langs.includes(L)) continue;
        const u = `/${L}/${tool}/`;
        if (!fs.existsSync(path.join(base, L, tool, 'index.html'))) { if (!st.steps) { console.log(`${u}: missing page`); broken++; } continue; }
        const t = await texts(ctx, origin + u, st.steps);
        if (t.err) { console.log(`${u}${where}: cannot read (${t.err})`); broken++; continue; }
        if (!st.steps) checked++;
        seen[u] = seen[u] || new Set();
        for (const s of t.list) {
          if (allowed(s) || seen[u].has(s)) continue;
          let why = null;
          if (enSet.has(s)) why = 'same as the English page';
          else if ((L === 'ne' || L === 'my') && /[A-Za-z]+(?:[ ,.'’-]+[A-Za-z]+){2,}/.test(s.replace(/https?:\/\/\S+/g, '').replace(BRAND, ' '))) why = '3+ English words';
          else if (MIN_RUN[L]) { const ph = englishRun(s, enVocab, NATIVE[L], MIN_RUN[L]); if (ph) why = `English phrase inside the line ("${ph}")`; }
          if (why) { seen[u].add(s); console.log(`${u}${where}: ${why}: "${s.length > 120 ? s.slice(0, 117) + '…' : s}"`); found++; }
        }
      }
    }
  }
  console.log(`${checked} translated pages checked (+ ${states} screen states): ${found} untranslated strings, ${broken} pages not readable`);
  await b.close(); server.close();
  process.exit(broken || !checked ? 1 : found ? 2 : 0);
});
