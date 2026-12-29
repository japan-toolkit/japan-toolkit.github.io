// Prints the strings of one language of a tool page's T table as JSON: [["path", "text"], ...].
// usage: node build/dump_T.js <tool> [lang=en]      (offline; reads tools/<tool>/index.html, runs only the T table)
const fs = require('fs');
const [tool, lang = 'en'] = process.argv.slice(2);
const src = fs.readFileSync(`tools/${tool}/index.html`, 'utf8');
const js = src.split('<script>')[1].split('\nlet lang')[0].replace(/\/\*@include [\w.-]+\.js\*\//g, '');
const T = (new Function(js + ';return T'))();
const out = [];
(function walk(v, p) {
  if (typeof v === 'string') out.push([p, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${p}[${i}]`));
  else if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], p ? `${p}.${k}` : k);
})(T[lang], '');
console.log(JSON.stringify(out));
