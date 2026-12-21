// Tests for build/check_untranslated.js on made-up sites (no real pages).
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const CHECK = path.join(__dirname, 'check_untranslated.js');
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL: ' + m); } };
const LANGS = ['en', 'vi', 'ne', 'id', 'my', 'ja'];
const OKFILE = path.join(os.tmpdir(), 'untr-ok-' + process.pid + '.json');
fs.writeFileSync(OKFILE, JSON.stringify({ exact: { 'Japan Practical Toolkit': 'brand' }, patterns: { '^Tokyo [\\u4e00-\\u9fff]+$': 'place' }, names: { 'Written by script': 'test name' }, native: { _: 'note', id: ['tab'], ja: ['hidden'] } }));
const EN = { h: 'Your take-home pay', tab: 'Hidden tab text here', js: 'Written by script', ph: 'Enter amount', opt: 'Apr 2026 – Mar 2027', after: 'Shown after clicking' };
const STFILE = path.join(os.tmpdir(), 'untr-st-' + process.pid + '.json');
const NOSTATES = path.join(os.tmpdir(), 'untr-none-' + process.pid + '.json');   // does not exist → no states
const states = obj => { fs.writeFileSync(STFILE, JSON.stringify(obj)); return STFILE; };
const GO = { tool: [{ name: 'go', steps: [['fill', '#n', '5'], ['click', '#go']] }] };
function site(pages, skip = []) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'untr-'));
  for (const L of LANGS) {
    if (skip.includes(L)) continue;
    const t = Object.assign({}, pages[L] || {});
    const html = `<!doctype html><html lang="${L}"><head><meta charset="utf-8"><title>${t.title || 'x'} | Japan Practical Toolkit</title></head><body>
<div class="brand">Japan Practical Toolkit</div><h1>${t.h}</h1><div hidden>${t.tab}</div><details><summary>?</summary>${t.det || ''}</details>
<input placeholder="${t.ph}"><input id="n"><button id="go">▶</button><p id="j2"></p><span lang="en">Same English meaning words</span><select><option>${t.opt}</option><option>Tokyo 東京</option></select><p id="j"></p><code>English code ok here</code>
<script>document.getElementById('j').textContent=${JSON.stringify(t.js)};document.getElementById('go').onclick=()=>{document.getElementById('j2').textContent=${JSON.stringify(t.after)}+' '+document.getElementById('n').value;};${t.err ? 'null.x;' : ''}</script></body></html>`;
    fs.mkdirSync(path.join(d, L, 'tool'), { recursive: true });
    fs.writeFileSync(path.join(d, L, 'tool', 'index.html'), html);
  }
  return d;
}
const JA = { h: '見出し', tab: 'タブ', js: 'スクリプト', ph: '金額', opt: '期間', title: '題名', after: '結果' };   // ja: Latin words are checked one by one, so the fixture text is Japanese
const tr = (L, over = {}) => Object.assign(L === 'ja' ? Object.assign({}, JA) : { h: L + ' heading', tab: L + ' tab', js: L + ' script', ph: L + ' ph', opt: L + ' period', title: L + ' title', after: L + ' after' }, over);
const good = Object.fromEntries(LANGS.map(L => [L, L === 'en' ? Object.assign({ title: 'Take-home pay' }, EN) : tr(L)]));
function run(d, st = NOSTATES) { const r = spawnSync('node', [CHECK, d], { encoding: 'utf8', env: Object.assign({}, process.env, { UNTRANSLATED_OK: OKFILE, UNTRANSLATED_STATES: st }) }); return { code: r.status, out: r.stdout + r.stderr }; }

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
  // vi/id: English phrase inside a translated line (words from the English page, ≥ 3 in a row)
  ['vi', { h: 'Lương Your take-home pay mỗi tháng' }, 'English phrase inside the line ("Your take-home pay")', 'vi: English phrase inside a Vietnamese line'],
  ['id', { tab: 'Teks (Hidden text here)' }, 'English phrase inside the line ("Hidden text here")', 'id: phrase in a hidden element, brackets do not break it'],
  ['vi', { h: 'Lương take-home mỗi tháng' }, null, 'vi: 2 English words only (below the 3-word rule)'],
  ['id', { h: 'Kata Written by script ini' }, null, 'id: listed proper name inside the line is allowed'],
  ['id', { h: 'Kata hidden tab text ini' }, null, 'id: a word listed as native Indonesian breaks the run'],
  ['vi', { h: 'Lương Hidden 6 tab text' }, null, 'vi: a number between words ends the phrase'],
  ['vi', { h: 'Lương Hidden tab Japan Practical Toolkit text' }, null, 'vi: the site name is not part of a phrase'],
  ['vi', { h: 'Xem https://example.com/your-take-home-pay-here' }, null, 'vi: words inside a URL are ignored'],
  ['ne', { h: 'नेपाली Hidden tab' }, null, 'ne: 2 English words, phrase rule is only for vi/id'],
  // ja: one English word from the English page inside a Japanese line is enough
  ['ja', { h: '手取り take-home 月額' }, 'English phrase inside the line ("take-home")', 'ja: one English word inside a Japanese line'],
  ['ja', { h: '正解 Correct!' }, null, 'ja: a Latin word that is not on the English page is not flagged (no outside dictionary)'],
  ['ja', { h: '手取り Your 月額 pay' }, 'English phrase inside the line ("Your")', 'ja: Japanese between two English words splits them, each word still flagged'],
  ['ja', { h: '手取り（Written by script）' }, null, 'ja: listed proper name inside Japanese text is allowed'],
  ['ja', { h: '手取り Hidden 月額' }, null, 'ja: a word listed as native Japanese (ja list) is allowed'],
  ['ja', { h: '手取り https://example.com/take-home' }, null, 'ja: words inside a URL are ignored'],
  ['ja', { h: '手取り 2026 Japan Practical Toolkit' }, null, 'ja: the site name and numbers are allowed'],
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
// screen states (build/untranslated_states.json)
const after = Object.assign({}, good, { vi: tr('vi', { after: EN.after }) });
r = run(site(after));
ok(r.code === 0, 'English shown only after a click, no states → not seen, exit 0 (got ' + r.code + ')\n' + r.out);
r = run(site(after), states(GO));
ok(r.code === 2 && r.out.includes('/vi/tool/ [go]: same as the English page: "Shown after clicking 5"'), 'English shown after fill + click → exit 2 + listed with the state name (got ' + r.code + ')\n' + r.out);
r = run(site(good), states(GO));
ok(r.code === 0 && r.out.includes('+ 1 screen states'), 'clean site with a state → exit 0, state counted (got ' + r.code + ')\n' + r.out);
r = run(site(good), states({ tool: [{ name: 'x', steps: [['click', '#nope']] }] }));
ok(r.code === 1 && r.out.includes('element not found: #nope'), 'state with a missing element → exit 1 (got ' + r.code + ')\n' + r.out);
r = run(site(good), states({ tool: [{ name: 'x', steps: [['repeat', 3, [['click', '#nope'], ['click', '#go']]]] }] }));
ok(r.code === 0, 'repeat stops quietly when its first element is gone → exit 0 (got ' + r.code + ')\n' + r.out);
r = run(site(good), states({ other: [{ name: 'x', steps: [] }] }));
ok(r.code === 1 && r.out.includes("no page for tool 'other'"), 'state for a tool that does not exist → exit 1 (got ' + r.code + ')\n' + r.out);
const enTwice = Object.assign({}, good, { vi: tr('vi', { after: EN.after }) });
r = run(site(enTwice), states({ tool: [{ name: 'a', steps: [['click', '#go']] }, { name: 'b', steps: [['click', '#go']] }] }));
ok(r.code === 2 && (r.out.match(/Shown after clicking/g) || []).length === 1, 'same string in two states → listed once (got ' + r.code + ')\n' + r.out);
// text inside lang="en" (below <html>) is intentional English: the span above is identical on every page and never flagged
ok(!run(site(good)).out.includes('Same English meaning words'), 'lang="en" text is skipped');
// 'answer' step: pick the right or a wrong option of a shuffled quiz on purpose (seeded Math.random + probe page)
const QEN = { right: 'Correct answer here', wrong: 'Wrong answer there', done: 'Whole round finished' };
const QTR = L => L === 'ja' ? { right: '正解', wrong: '不正解', done: '終わり' } : { right: L + ' right', wrong: L + ' wrong', done: L + ' done' };
function quizSite(over = {}, rnd = 'Math.random()') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'untr-q-'));
  for (const L of LANGS) {
    const t = L === 'en' ? QEN : Object.assign(QTR(L), over[L] || {});
    const html = `<!doctype html><html lang="${L}"><head><meta charset="utf-8"><title>${L === 'ja' ? 'クイズ' : L + ' q'}</title></head><body><h1>${L === 'ja' ? '問題' : L + ' quiz'}</h1><div id="q"></div>
<script>const T=${JSON.stringify(t)};let i=0,ans=false,ok=false,rightIx;
function draw(){const q=document.getElementById('q');if(i>=3){q.innerHTML='<p>'+T.done+'</p>';return;}
if(!ans)rightIx=Math.floor(${rnd}*4);
q.innerHTML=[0,1,2,3].map(k=>'<button data-opt="'+k+'" class="'+(ans&&k===rightIx?'right':'')+'">'+(k+1)+'</button>').join('')+(ans?'<p>'+(ok?T.right:T.wrong)+'</p><button id="next">→</button>':'');}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.opt!=null&&!ans){ans=true;ok=+b.dataset.opt===rightIx;draw();}else if(b.id==='next'){i++;ans=false;draw();}});draw();</script></body></html>`;
    fs.mkdirSync(path.join(d, L, 'tool'), { recursive: true });
    fs.writeFileSync(path.join(d, L, 'tool', 'index.html'), html);
  }
  return d;
}
const A = w => ['answer', w, '[data-opt]', '[data-opt].right'];
const Q = (name, steps) => states({ tool: [{ name, steps }] });
r = run(quizSite(), Q('r', [A('right')]));
ok(r.code === 0, 'quiz: clean site, answer right → exit 0 (got ' + r.code + ')\n' + r.out);
r = run(quizSite({ vi: { right: QEN.right } }), Q('r', [A('right')]));
ok(r.code === 2 && r.out.includes('/vi/tool/ [r]: same as the English page: "Correct answer here"'), 'quiz: English right-answer text, answer right → always caught (got ' + r.code + ')\n' + r.out);
r = run(quizSite({ vi: { right: QEN.right } }), Q('w', [A('wrong')]));
ok(r.code === 0, 'quiz: English right-answer text, answer wrong → not on screen, exit 0 (got ' + r.code + ')\n' + r.out);
r = run(quizSite({ id: { wrong: QEN.wrong } }), Q('w', [A('wrong')]));
ok(r.code === 2 && r.out.includes('/id/tool/ [w]: same as the English page: "Wrong answer there"'), 'quiz: English wrong-answer text, answer wrong → always caught (got ' + r.code + ')\n' + r.out);
r = run(quizSite({ ja: { right: '正解 Correct' } }), Q('last', [['repeat', 2, [A('wrong'), ['click', '#next']]], A('right')]));
ok(r.code === 2 && r.out.includes('/ja/tool/ [last]') && r.out.includes('"正解 Correct"'), 'quiz: answers inside repeat, then the last one right → caught (got ' + r.code + ')\n' + r.out);
r = run(quizSite({ my: { done: QEN.done } }), Q('end', [['repeat', 5, [A('right'), ['click', '#next']]]]));
ok(r.code === 2 && r.out.includes('/my/tool/ [end]: same as the English page: "Whole round finished"'), 'quiz: repeat of answers runs to the end screen and stops there (got ' + r.code + ')\n' + r.out);
r = run(quizSite({}, '((performance.now()*7919)%1)'), Q('r', [A('right')]));
ok(r.code === 1 && r.out.includes('not marked so'), 'quiz: order not reproducible (not Math.random) → exit 1, not read in the wrong state (got ' + r.code + ')\n' + r.out);
r = run(quizSite(), Q('x', [A('maybe')]));
ok(r.code === 1 && r.out.includes("'maybe' is not right or wrong"), 'quiz: answer step with an unknown choice → exit 1 (got ' + r.code + ')\n' + r.out);
r = run(quizSite(), Q('x', [['answer', 'right', '#none', '.right']]));
ok(r.code === 1 && r.out.includes('element not found: #none'), 'quiz: answer step with missing options → exit 1 (got ' + r.code + ')\n' + r.out);
// states for a screen only some languages have: "langs" + "enSteps" (the 12-22 kanji-grade Hán-Việt states)
function modeSite(over = {}) {   // a #vimode button only on vi; English text after it is compared with en after #go
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'untr-m-'));
  for (const L of LANGS) {
    const t = L === 'en' ? { h: 'Mode quiz', go: 'Shown after clicking' } : Object.assign({ h: L === 'ja' ? '問題' : L + ' quiz', go: L === 'ja' ? '結果' : L + ' after', vi: L + ' viet text' }, over[L] || {});
    const html = `<!doctype html><html lang="${L}"><head><meta charset="utf-8"><title>${L === 'ja' ? '題名' : L + ' t'}</title></head><body><h1>${t.h}</h1><button id="go">▶</button>${L === 'vi' ? '<button id="vimode">V</button>' : ''}<p id="o"></p>
<script>document.getElementById('go').onclick=()=>{document.getElementById('o').textContent=${JSON.stringify(t.go)};};${L === 'vi' ? `document.getElementById('vimode').onclick=()=>{document.getElementById('o').textContent=${JSON.stringify(t.vi)};};` : ''}</script></body></html>`;
    fs.mkdirSync(path.join(d, L, 'tool'), { recursive: true });
    fs.writeFileSync(path.join(d, L, 'tool', 'index.html'), html);
  }
  return d;
}
const VS = (extra = {}) => states({ tool: [Object.assign({ name: 'vi mode', langs: ['vi'], steps: [['click', '#vimode']], enSteps: [['click', '#go']] }, extra)] });
r = run(modeSite(), VS());
ok(r.code === 0 && r.out.includes('+ 1 screen states'), 'langs/enSteps: clean vi-only state → exit 0, counted (got ' + r.code + ')\n' + r.out);
r = run(modeSite({ vi: { vi: 'Shown after clicking' } }), VS());
ok(r.code === 2 && r.out.includes('/vi/tool/ [vi mode]: same as the English page: "Shown after clicking"'), 'langs/enSteps: English left on the vi-only screen → caught against the enSteps screen (got ' + r.code + ')\n' + r.out);
r = run(modeSite({ vi: { vi: 'Xem Shown after clicking nhé' } }), VS());
ok(r.code === 2 && r.out.includes('English phrase inside the line ("Shown after clicking")'), 'langs/enSteps: English phrase inside the vi-only line → caught with the enSteps word list (got ' + r.code + ')\n' + r.out);
r = run(modeSite(), states({ tool: [{ name: 'vi mode', steps: [['click', '#vimode']] }] }));
ok(r.code === 1 && r.out.includes('element not found: #vimode'), 'the same state without langs → exit 1 (en/ne/… have no such button)');
r = run(modeSite(), VS({ enSteps: undefined }));
ok(r.code === 1 && r.out.includes('langs needs enSteps'), 'langs without enSteps → exit 1 (got ' + r.code + ')\n' + r.out);
r = run(modeSite(), VS({ langs: ['xx'] }));
ok(r.code === 1 && r.out.includes('bad langs'), 'unknown language in langs → exit 1 (got ' + r.code + ')\n' + r.out);
r = run(modeSite(), VS({ langs: 'vi' }));
ok(r.code === 1 && r.out.includes('bad langs'), 'langs not a list → exit 1 (got ' + r.code + ')\n' + r.out);
r = run(modeSite({ ne: { go: 'Shown after clicking' } }), VS());
ok(r.code === 0, 'langs: other languages are not read in a vi-only state (got ' + r.code + ')\n' + r.out);
fs.unlinkSync(OKFILE); if (fs.existsSync(STFILE)) fs.unlinkSync(STFILE);
console.log(fails ? `${fails} FAILED` : 'test_check_untranslated: all 54 checks passed');
process.exit(fails ? 1 : 0);
