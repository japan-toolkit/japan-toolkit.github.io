# Translations waiting for a native-speaker check

## AI cross-review (no native reviewer available) — method, 2026-11-08
1. Extract the target-language strings only (no English) from `ops/review/<lang>.md`.
2. A fresh reviewer agent that never sees the English back-translates each string literally and lists native-reader
   problems (grammar, unnatural wording, wrong term, register, Unicode), with a corrected version.
3. A second fresh agent back-translates only the corrections. Claude compares both back-translations with the English
   source and accepts a correction only if the meaning still matches (hedges like "may" kept, numbers unchanged).
4. Apply with `build/apply_translation_fixes.py` — it replaces whole strings by key only. (A first version replaced
   substrings and changed unrelated text, e.g. a short Burmese word inside 'tax'; caught before deploy and redone.)
   Rerun all tests, rebuild review sheets, ship through the normal approval.
This catches meaning errors and obvious unnatural wording, but it is still machine judgement: real users' reports
(the "translation mistake?" link on every page → GitHub issue) stay the final check.

### Done
- 2026-11-08 my + ne: leaving-japan, resident-tax (all strings + FAQ) and all 120 kanji-work words. my: 41 flagged,
  37 corrections applied, 4 rejected (2 kept original wording, 2 replaced by better terms: 図面, 通勤手当); hedges fixed
  ("may not be approved"). ne: 34 flagged, 32 applied, 2 rejected (排泄, 転出届 kept). Consistent terms now:
  my 通勤手当 = အလုပ်သွားလာစရိတ် ထောက်ပံ့ငွေ, 差引支給額 = အသားတင် လက်ခံရငွေ; ne "पेन्सन (नेन्किन)".
- 2026-11-08 my + ne round 2: takehome, payslip, nenkin-refund, kanji-grade/kanji-work UI and FAQs. my: 53 flagged,
  46 applied (4 rejected: 'prefecture' rendered as 'district', a refund line that became 'part of', an eligibility line
  that became ambiguous, 1 style-only). ne: 31 flagged, 30 applied (1 rejected: bonus hint changed meaning).
  Many fixes hedge firm claims ("usually", "may") and fix terms (Burmese 子ども・子育て支援金 no longer reads as an allowance
  you receive; kun label no longer reads as 'tax').
- 2026-11-08 vi + id (all strings, ~390 each): vi 32 flagged / 32 applied, id 14 flagged / 14 applied (1 adjusted).
  Found two content issues that also affected en/ja/ne/my and were fixed in all six languages:
  (1) "giving or selling your phone or SIM is illegal" was too broad → now "a SIM card or phone line in your name";
  (2) "you can get most of this back" (payslip, pension) → "part of this back (up to a limit)" in en/ja/vi/id.
- 2026-11-09 takehome FAQ new Q (bonus income tax, 5th item): vi/ne/id/my cross-reviewed; 0 meaning errors, wording fixes
  applied in all four (vi 'được'/'tiền thuế là', id 'tabel tarif pajak bonus'/'dikalikan', my subject 'အခွန်ကို' + 'တွက်ချက်',
  ne 'बीमा शुल्क'); second back-translation matched the English.
- 2026-11-09 (2) bonus '10×' wording (bSpecial + FAQ, both amounts 'after insurance'): cross-reviewed, meaning OK in all 4;
  applied: my 'နုတ်ပြီးသော' (adjectival, key fix) + sentence split, ne comma, id 'yang juga sudah dipotong', vi 'vượt quá'/'thì'.
  Rejected: new insurance terms (my လူမှုဖူလုံရေး…, id iuran asuransi sosial) to keep site-wide terms; added 'because' clauses.
- 2026-11-09 (3) kanji-work 'fishing' set (12 words + topic name + lede): readings checked blind (all 12 match, single standard
  reading), glosses back-translated blind; applied ne topic grammar, ne 漁港 reorder, ne 船酔い calque removed, my 餌 = feed/bait,
  vi 'và'. Kept my topic ငါးလုပ်ငန်း (ရေလုပ်ငန်း is the official term; consider).
- 2026-11-09 (4) kanji-work 'car' (自動車整備) set: readings checked blind (all match; 輪止め わどめ / オイル漏れ noted in ja meaning);
  故障 replaced by 洗車 (overlapped with 油漏れ as a distractor). Applied my 車検 'ကာလအလိုက်', my 燃料 'လောင်စာဆီ', my bolt 'မူလီ',
  id 'Uji berkala kendaraan', ne 'दबाब', ne topic 'गाडी मर्मत सम्भार'; second back-translation clean.
- 2026-11-09 (5) kanji-work 'cleaning' (ビルクリーニング) set: readings checked blind (床 = ゆか on the job); 混ぜるな危険 clear in all 4.
  Fixed ne ladder (सिँढी 'stairs' → भर्याङ 'ladder'), ne detergent/vacuum/ventilation/sign wording, vi 'Đang làm vệ sinh',
  vi bleach 'thuốc tẩy trắng', my detergent (was readable as sanitizer), id topic 'Pembersihan gedung'; second back-translation clean.
- 2026-11-09 (6) kanji-work review mode UI (retry / review / footer note): cross-reviewed; fixed 'wrong words' → 'words you
  answered wrongly' in ne/id, shorter my button labels; second back-translation clean.
- 2026-11-09 (7) kanji-work 'aviation' (航空) set: readings checked blind (all match; staff often say ゲート/エプロン/FOD/ディレイ).
  Sharpened 手荷物 vs 貨物 and 駐機場 vs 立入制限区域 glosses in all languages (could both look right); vi 遅延 no longer reads
  as 'missed my flight'; ne 制限区域 'प्रतिबन्धित', ne nouns instead of verbs; my 誘導/整備士/駐機場 fixed; second back-translation clean.
- 2026-11-09 (8) kanji-grade review mode UI: vi/ne/id fine; my 'မှားသော/မှားခဲ့သော' read as 'incorrect kanji' → 'မှားဖြေခဲ့သော'
  (answered wrongly), same fix applied to the kanji-work strings; back-translation clean.
- 2026-11-10 kanji-work 'shipbuilding' (造船・舶用工業) set: readings checked blind — caught 玉掛け = たまがけ (draft had たまかけ),
  fixed before shipping. Fixed: ne machining no longer says 'cut' (overlapped with 切断; 'खिएर' rejected as ungrammatical → 'ताछेर'),
  vi/id topic names now say marine *equipment* (舶用) not shipping in general, vi 'oxy' spelling, id/vi slinging = tie *and hang*
  on the crane hook, ja 玉掛け explanation; second back-translation clean.
- 2026-11-10 (2) kanji-work 'railways' (鉄道) set: readings checked blind (架線 かせん, on site がせん → noted in ja; 指差確認 しさかくにん,
  also ゆびさしかくにん → noted). Fixed: id 待避 'saat kereta lewat' (= as it passes) → 'mendekat' (safety: step aside *before*),
  ja 待避 'before the train comes', id overhead line = LAA term, ja 改札 'touch an IC card', ja 架線 '線路の上に張った' (not 貼った),
  vi 運休 / signal wording, ne 踏切 and 指差確認 wording; second back-translation clean.
- 2026-11-11 kanji-work 'forestry' (林業) set: readings checked blind (all 12 match; 刈払機 also かりばらいき / 草刈機, かかり木 also 掛かり木,
  蜂 often スズメバチ — noted in ja). Fixed: ne topic वन (forest) → वानिकी (forestry), ne 林道 no longer reads 'a road that works',
  ne 蜂 'bite' → 'sting' (चिल्नु) + अरिङ्गाल (hornet), vi かかり木 'bị mắc' → 'bị vướng', vi/en/ja 蜂 now include hornets, id 下刈り as a noun
  (Penyiangan), my written-form fixes; second back-translation clean.
- 2026-11-12 kanji-work 'wood products' (木材産業) set (製材/原木/乾燥/含水率/合板/集成材/丸のこ/帯のこ/巻き込まれ/木くず/粉じん/耳栓):
  readings checked blind (all 12 match; 合板 also ごうばん, 木くず rarely もくず). Fixed after blind back-translation: my 製材/原木 verb ခွဲစိတ် (surgical)
  → ခွဲ, my 'blocked ear' → နားဆို့, my dust mask → နှာခေါင်းစည်း, my 含水率 အစိုဓာတ်, ne/my/vi glulam no longer reads as chipboard, ne शेविङ्स (रन्दा),
  ne चिस्यान, ne loanword सॉ, id tertarik → terseret into a rotating machine, ja 原木 without 製材; second back-translation → 4 more fixes
  (vi glulam term, id circular saw, my band saw ပတ်လွှ, my wood dust). Low confidence left: my ဘန်းဆော/ပတ်လွှ, ne ग्लुलाम.
- 2026-11-13 kanji-work 'care work 2' (介護 2) set (誤嚥/褥瘡/体位変換/水分補給/見守り/認知症/記録/更衣/歩行/手すり/嘔吐/声かけ):
  readings checked blind (all 12 match; 声かけ also こえがけ, 体位変換 often 体交 in records). Fixed after blind back-translation: vi 認知症 no longer
  'mất trí' (also 'insane'), ne 歩行 हिँडाइ ('gait') → हिँड्ने, ne 見守り no longer निगरानी ('surveillance'), my 褥瘡 standard spelling အိပ်ရာ,
  my 認知症 ဒီမန်းရှား + explanation (avoids သူငယ်ပြန်), my 水分補給 plain ရေတိုက် first, id 誤嚥 + aspirasi; second back-translation → 5 more fixes
  (my လဲ→လှဲ 'lie down' ×2, id removed 'pikun' (insulting), ne 'sitting' dropped, vi 'Lên tiếng'). Low confidence left: my 12, ne 5.
- 2026-11-14 kanji-work 'food service 2' (外食 2) set (接客/注文/食材/包丁/火傷/揚げ物/洗い場/解凍/中心温度/衛生/品切れ/食器):
  readings checked blind (all 12 match; 火傷 also かしょう in formal first-aid texts). Fixed after blind back-translation: id 揚げ物 no longer
  'gorengan' (= street snacks), vi/ne/my 食器 now eating tableware incl. chopsticks (ne भाँडाकुँडा = all pots; vi chén/bát mixed),
  id 衛生 'Higiene (… agar tidak sakit)' (kebersihan alone ≈ cleaning), vi 'Vết bỏng' (bỏng alone can be a puffed snack), ne 3/8, my 9;
  rejected vi 'vệ sinh thực phẩm' (too narrow). Second back-translation → 1 more fix (my ခွက် = cup → ပန်းကန်ပြား/ပန်းကန်လုံး).
  Low confidence left: ne पगाल्ने ('melt', used for thawing), my 1 ဖောက်သည်.
- 2026-11-15 kanji-work 'care work 3' (介護 3) set (誤薬/脱水/発熱/脈拍/意識/清拭/義歯/失禁/寝たきり/杖/居室/救急車):
  readings checked blind (all 12 match; 清拭 also せいしょく (dictionary reading) — quiz uses せいしき, the care/nursing reading; 杖 is not 常用漢字).
  Fixed after blind back-translation: vi 失禁 bracket now covers stool too, ne 意識 spelling होस (not Hindi होश), ne 義歯 कृत्रिम (नक्कली = fake),
  ne 清拭 verbal noun -नु, my 意識 သတိရှိခြင်း + နိုးနေ (bare သတိ = caution), my 杖 တုတ်ကောက် (bare တုတ် = club), id 'pemberian obat';
  dose added to 誤薬 in all languages; ja explanations clearer (起きていて→目がさめていて, おふろに入ることができない, no childish うんち).
  Second back-translation of revised strings: no errors; applied my ဆေးပမာဏ, ja 使う人, ja 寝たきり grammar. Low confidence left: my 2 (意識, 清拭).
- 2026-11-15 (2) kanji-work new field 'food and drink manufacturing' (飲食料品製造) set (原材料/計量/包装/殺菌/異物混入/金属探知機/製造日/冷却/充填/作業着/毛髪/交差汚染)
  + topic name + lede: readings checked blind (all 12 match; notes: factories also say 金属検出機, 作業服; 充填 also written 充てん/充塡).
  Fixed after blind back-translation: my 包装 spelling ထုပ်ပိုး (not ထုတ်), ne 殺菌 ताप (तातो = adjective), my 交差汚染 'raw food' explicit, 包装 vs 充填 made
  distinct in every language (wrap in bag/box vs fill bottle/container), vi 作業着 no longer 'protective gear', 殺菌 not 'sterilise completely',
  dirty hands added to 交差汚染; ja explanations clearer. Second back-translation → 4 more (vi 'ruột' = intestines removed, id 'wrap with a box').
  Low confidence left: my 2 (金属探知機 သတ္တုရှာဖွေစက်, 交差汚染 wording).
- 2026-11-15 (3) request link + prefilled request text (build.py UI 'ask' / 'askbody'): vi/ne/id/my back-translated blind; meaning OK in all four.
  Applied: id subject fix ('Apa yang perlu kami tambahkan' — the old wording read as if the user adds it) + 'mohon' + '(kartu zairyu)',
  my question split in two + မြန်မာဘာသာဖြင့် (register). Not applied (optional): vi 'thẻ ngoại kiều', ne 'टुल' (site uses उपकरण).
- 2026-11-17 request text: vi/ne 在留カード term aligned with the site (thẻ cư trú / निवास कार्ड + 在留カード); blind back-translation clean.
  Optional, not applied: ne softer 'नलेख्नुहोला'.
- Status: all four languages AI-cross-reviewed once. Next: re-run after each text change; watch GitHub issues.

## How to get a free review (plan, 2026-11-08)
- Review sheets: `ops/review/<lang>.md` (vi, ne, id, my, ja). Each lists every string next to the English, with a
  "correction" column. Regenerate after any text change: `python3 build/export_review.py`.
- Share the GitHub link of one sheet with a native speaker you know (friend, coworker, language-exchange partner).
  They can reply with corrections in any form; Claude applies them, rebuilds and asks for approval as usual.
- Priority order: 1) kanji-work safety words and leaving-japan/resident-tax steps (wrong = real harm),
  2) calculators' labels and notes, 3) FAQ, 4) everything else. Burmese (my) first, then Nepali (ne).
- No paid services or companies. Credit reviewers only if they want it (first name or handle), never the owner.

Machine-written; confidence noted. The owner decides when to order a review.

| Language | Pages | Confidence | Status |
|---|---|---|---|
| ne (Nepali) | all tools | medium → AI cross-reviewed 2026-11-08 | no native review |
| my (Burmese) | all tools | medium-low → AI cross-reviewed 2026-11-08 | no native review — highest priority |
| vi (Vietnamese) | all tools | good → AI cross-reviewed 2026-11-08 | no native review |
| id (Indonesian) | all tools | good → AI cross-reviewed 2026-11-08 | no native review |
| all five | nenkin-refund FAQ (tools/nenkin-refund/faq.json, 4 Q&A, added 2026-11-08) | vi/id good, ne medium, my medium-low | not reviewed |
| all five | payslip FAQ (tools/payslip/faq.json, 4 Q&A, added 2026-11-08) | vi/id good, ne medium, my medium-low | not reviewed |
| all five | leaving-japan FAQ (tools/leaving-japan/faq.json, 4 Q&A, added 2026-11-08) | vi/id good, ne medium, my medium-low | not reviewed |
| all five | takehome calculator (tools/takehome/index.html, new tool, added 2026-11-08) | vi/id good, ne medium, my medium-low | not reviewed |
| all five | takehome FAQ (tools/takehome/faq.json, 5 Q&A, added 2026-11-08; bonus Q added 2026-11-09) | vi/id good, ne medium, my medium-low | not reviewed |
| all five | resident-tax guide (tools/resident-tax/index.html, new tool, added 2026-11-08) | vi/id good, ne medium, my medium-low | not reviewed |
| all five | resident-tax FAQ (tools/resident-tax/faq.json, 4 Q&A, added 2026-11-08) | vi/id good, ne medium, my medium-low | not reviewed |
| all five | kanji-work quiz (tools/kanji-work/words.js 264 words in 22 sets incl. construction/care/food/farm/factory/hotel/fishing/car/cleaning/aviation/shipbuilding, added 2026-11-08) — also check readings/meanings of every word | vi/id good, ne medium, my medium-low | not reviewed |
| all five | payslip 保険料調整制度 note (T.lowNote, added 2026-12-18; middle sentence reused from the takehome lowNote, first/last sentences new; blind AI back-translation, 5 fixes applied) | vi/id good, ne medium, my medium-low | not reviewed |
| all five | kanji-grade quiz UI strings (tools/kanji-grade/index.html, added 2026-11-08; data itself is KANJIDIC2) | vi/id good, ne medium, my medium-low | not reviewed |
