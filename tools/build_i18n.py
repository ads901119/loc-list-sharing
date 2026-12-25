"""texts.txt (繁中|English|日本語) -> public/i18n.js. 簡中 is converted by OpenCC. pip install opencc-python-reimplemented"""
import re,json
from opencc import OpenCC
cc=OpenCC('tw2sp'); import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/'
D={}
for l in open(ROOT+'tools/texts.txt'):
    a=l.rstrip('\n').split('|'); assert len(a)==3,l
    h=cc.convert(a[0])
    for x,y in (('纪录','记录'),('拷贝','复制'),('范例','示例')): h=h.replace(x,y)
    D[a[0]]=[h,a[1],a[2]]
s=open(ROOT+'public/app.js').read()+open(ROOT+'public/index.html').read()+open(ROOT+'public/map.js').read()
use={m[1] or m[2] for m in re.finditer(r"\bT\('([^']*)'|data-ta?=\"([^\"]*)\"",s)}
print('missing',[u for u in use if u not in D]); print('unused',[u for u in D if u not in use])
P=json.load(open(ROOT+'tools/prefectures.json'))
open(ROOT+'public/i18n.js','w').write('''// Interface language. The Traditional Chinese text is the key; each row holds [zh-Hans, en, ja].
const TEXT = {
'''+''.join(f' {json.dumps(k,ensure_ascii=False)}: {json.dumps(v,ensure_ascii=False)},\n' for k,v in D.items())+'''};
// Prefecture names: Japanese -> [zh-Hant, zh-Hans, en]
const PREF_TEXT = '''+json.dumps(P,ensure_ascii=False).replace('], ','],\n ')+''';
let LANG = (() => { let s; try { s = localStorage.getItem('ashiato-lang'); } catch {} if (['zh-Hant', 'zh-Hans', 'en', 'ja'].includes(s)) return s;
  for (const l of navigator.languages || []) { if (/^ja/i.test(l)) return 'ja'; if (/^zh/i.test(l)) return /hans|cn|sg|^zh$/i.test(l) ? 'zh-Hans' : 'zh-Hant'; if (/^en/i.test(l)) return 'en'; } return 'zh-Hant'; })();
const setLang = l => { LANG = l; try { localStorage.setItem('ashiato-lang', l); } catch {} };
const T = (k, ...a) => { const r = TEXT[k], i = { 'zh-Hans': 0, en: 1, ja: 2 }[LANG]; let s = r && i !== undefined ? r[i] : k; return a.length ? s.replace(/\\{(\\d)\\}/g, (_, n) => a[n]) : s; };
// Names and descriptions of lists and places: chosen language, then the other Chinese, then the stored original.
const word = (o, f) => o.i18n?.[LANG]?.[f] || (LANG === 'zh-Hans' && o.i18n?.['zh-Hant']?.[f]) || (LANG === 'zh-Hant' && f === 'name' && o.i18n?.['zh-Hans']?.[f]) || o[f] || '';
const pn = o => word(o, 'name'), pd = o => word(o, 'description');
const la = (o, desc) => o.i18n?.[LANG]?.[desc ? 'description' : 'name'] ? LANG : desc ? 'zh-Hant' : 'ja';
const townName = g => LANG === 'en' ? g[5] : LANG === 'zh-Hant' ? g[6] : LANG === 'zh-Hans' ? g[7] : g[0];
const sepr = () => LANG === 'en' ? ', ' : '、';
// "静岡県・山梨県" in the chosen language; all=true gives every language, for searching.
const prefs = (s, all) => { if (!s) return ''; if (all) return s + ' ' + Object.keys(PREF_TEXT).filter(k => s.includes(k)).map(k => PREF_TEXT[k].join(' ')).join(' ');
  const i = { 'zh-Hant': 0, 'zh-Hans': 1, en: 2 }[LANG]; if (i === undefined) return s; let o = s; for (const k in PREF_TEXT) if (o.includes(k)) o = o.replace(k, PREF_TEXT[k][i]); return LANG === 'en' ? o.replace(/\\s*[・、,，]\\s*/g, ', ') : o; };
''')
