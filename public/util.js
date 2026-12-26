// Small helpers shared by every script: escaping, search normalising, CSV, dates.
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => 'abcdefghijklmnopqrstuvwxyz234567'[b & 31]).join('');
const today = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const okDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
const httpUrl = u => /^https?:\/\//i.test(u || '') ? u : '';

// Chinese (traditional / simplified) forms are folded to the Japanese form, so 瀧 finds 滝 and 溫泉 finds 温泉.
const VARIANTS = '姬姫户戸內内檜桧淵渕渊渕劍剣剑剣籠篭笼篭彥彦槇槙飞飛鸟鳥桥橋灣湾渔漁阳陽馆館园園场場军軍仓倉库庫贵貴贺賀诸諸须須头頭爱愛德徳靜静奧奥绪緒汤湯濤涛濑瀬绳縄冲沖泽沢鹤鶴龙竜滨浜广広盐塩铁鉄县県气気树樹樱桜莲蓮叶葉绿緑红紅瀧滝龍竜溫温國国縣県澤沢廣広濱浜櫻桜嶽岳嶌島嶋島驛駅圖図鐵鉄齋斎齊斉瀨瀬賴頼關関黑黒榮栄惠恵豐豊藏蔵寶宝靜静淺浅鹽塩磯礒燒焼繩縄壹壱澁渋舊旧學学會会來来氣気藝芸樂楽榆楡樓楼橫横德徳緖緒緣縁綠緑祿禄禮礼神神福福社社祖祖條条條条殘残戶戸臺台灣湾萬万與与專専傳伝佛仏假仮價価兒児兩両圓円壽寿寫写將将專専對対屆届峽峡巖巌嚴厳帶帯廳庁彌弥從従應応懷懐戰戦戲戯拂払拔抜據拠擴拡攝摂收収敍叙數数斷断晝昼曉暁曾曽棧桟檢検權権歐欧歡歓步歩歷歴歸帰殼殻每毎沒没涉渉淚涙淨浄渴渇溪渓滿満潛潜濕湿濟済瀧滝爐炉爭争牆塀狀状獨独獵猟瓣弁畫画當当疊畳癡痴發発盜盗眞真碎砕祕秘稻稲穗穂穩穏竝並粹粋絲糸經経續続總総繪絵繼継纖繊罐缶聲声聽聴肅粛腦脳膽胆臟臓艷艶莊荘萊莱著着薰薫藥薬虛虚蟲虫蠶蚕蠻蛮衞衛裝装覺覚覽覧觀観觸触譯訳證証讀読變変讓譲豫予貳弐賣売贊賛踐践輕軽轉転辨弁辭辞遞逓遲遅邊辺鄉郷醉酔醫医釋釈錄録錢銭鑛鉱長長門門险険險険隨随隱隠隸隷雜雑靈霊靑青顏顔顯顕飮飲餘余驗験髓髄鬪闘鷄鶏鷗鴎鹿鹿麥麦麵麺默黙點点黨党齒歯龜亀峯峰崎﨑﨑崎冰氷冈岡岛島东東泷滝温温乡郷长長马馬风風';
const VMAP = {}; { const a = [...VARIANTS]; for (let i = 0; i + 1 < a.length; i += 2) if (a[i] !== a[i + 1] && a[i] !== '崎') VMAP[a[i]] = a[i + 1]; }
const norm = s => { let o = ''; for (const c of String(s ?? '').normalize('NFKC').toLowerCase()) {
  if (/[\s・･.,、。\-ー‐()（）「」『』]/.test(c)) continue;
  const n = c.charCodeAt(0); o += VMAP[c] || (n >= 0x30a1 && n <= 0x30f6 ? String.fromCharCode(n - 0x60) : c); } return o; };

// A data file of this site. A passing fault of the network or the server is tried again twice, after 0.5 and 1.5 seconds.
// The data files carry the version of the page (tools/stamp.py), so that they match its scripts. Map tiles keep their plain address and stay cached.
async function getFile(u) {
  const v = document.documentElement.dataset.v; if (v && u.endsWith('.json')) u += '?v=' + v;
  for (let i = 0; ; i++) {
    const r = await fetch(u).catch(e => { if (i === 2) throw e; });
    if (r?.ok) return r; if (r && (i === 2 || r.status < 500 && r.status !== 429)) throw Error(u + ' ' + r.status);
    await new Promise(f => setTimeout(f, i ? 1500 : 500));
  }
}

const km = (a, b) => { const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r; return Math.hypot(x, y) * 6371; };
const has = p => Number.isFinite(p.lat) && Number.isFinite(p.lng);
const PREFS = '北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(' ');
const prefsOf = p => { const s = p.prefecture || ''; const r = PREFS.filter(x => s.includes(x) || (x !== '北海道' && s.split(/[、,・\/\s]+/).includes(x.slice(0, -1)))); return r.length ? r : s ? [s] : []; };

// CSV. Text that a spreadsheet would run as a formula gets a leading apostrophe, removed again on import.
const csvCell = v => { let s = String(v ?? ''); if (typeof v !== 'number' && /^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const toCSV = (cols, rows) => '\ufeff' + [cols, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
function parseCSV(t) {
  t = t.replace(/^\ufeff/, ''); const head = t.split(/\r?\n/, 1)[0], sep = head.includes('\t') && !head.includes(',') ? '\t' : ',';
  const rows = []; let r = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"' && c === '') q = true;
    else if (ch === sep) { r.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; r.push(c); rows.push(r); r = []; c = ''; }
    else c += ch; }
  if (c || r.length) { r.push(c); rows.push(r); }
  return rows.filter(x => x.some(y => y.trim())).map(x => x.map(y => y.replace(/^'(?=[=+\-@\t])/, '').trim()));
}
const HEADS = { name: ['name', '名稱', '名称', '地點', '地点', 'title'], lat: ['lat', 'latitude', '緯度'], lng: ['lng', 'lon', 'long', 'longitude', '經度', '経度'],
  prefecture: ['prefecture', '都道府県', '都道府縣', '縣市', '縣'], address: ['address', '地址', '住所', '所在地'], description: ['description', '介紹', '說明', '説明', '紹介'],
  list_id: ['list_id'], list_name: ['list_name', '清單'], place_id: ['place_id'], visited_date: ['visited_date', 'date', '日期'], note: ['note', '筆記', '備註'], source_url: ['source_url', 'url', '網址'] };
function csvObjects(t) {
  const rows = parseCSV(t); if (rows.length < 2) return [];
  const keys = rows[0].map(h => { h = h.toLowerCase(); return Object.keys(HEADS).find(k => HEADS[k].includes(h)); });
  return rows.slice(1).map(r => { const o = {}; keys.forEach((k, i) => { if (k) o[k] = r[i] ?? ''; }); return o; });
}
const coord = (v, m) => { if (v === '' || v == null) return null; const n = Number(v); return Number.isFinite(n) && Math.abs(n) <= m ? n : null; };
// Accepts "35.36, 138.72" or a Google Maps address with coordinates in it.
function parseCoords(s) {
  s = String(s || ''); const m = s.match(/!3d(-?\d+\.?\d*)!4d(-?\d+\.?\d*)/) || s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || s.match(/[?&](?:q|query|ll)=(-?\d+\.?\d*)(?:,|%2C)\+?(-?\d+\.?\d*)/i) || s.match(/^\s*(-?\d+\.?\d*)\s*[,，\s]\s*(-?\d+\.?\d*)\s*$/);
  if (!m) return null; const lat = coord(m[1], 90), lng = coord(m[2], 180); return lat == null || lng == null ? null : { lat, lng };
}
