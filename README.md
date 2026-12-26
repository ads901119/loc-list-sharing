# 足跡

用地圖和列表看「地點清單」，記錄去過的地方，也能建立、分享自己的清單。內建 78 份日本百選。
介面有繁體中文、簡體中文、英文、日文。

網站是純靜態檔案，全部在 `public/`，不需要編譯。

## 兩種模式

| | 純靜態（預設） | 加上 Firebase |
|---|---|---|
| 地圖、列表、搜尋、去過紀錄、自建清單、匯出匯入 | 有 | 有 |
| 地圖上的目前位置、依距離排序的附近地點 | 有 | 有 |
| 點一下地圖，把那個地方加入自己的清單 | 有 | 有 |
| 紀錄存在哪裡 | 使用者自己的瀏覽器 | 登入後存在你的 Google Cloud 專案，跨裝置同步 |
| 公開分享清單、使用別人的清單 | 沒有 | 有 |

首頁和首頁的地圖只顯示使用者自己建立和追蹤的清單。「瀏覽全部清單」列出所有內建清單和使用者公開分享的清單，可以搜尋，也可以按「追蹤」加到首頁。

先用純靜態上線，之後再加 Firebase 也可以：使用者登入時，瀏覽器裡原有的紀錄會自動帶進帳號（要在同一個網址）。

目前位置只在使用者的頁面裡使用，不會儲存或上傳。瀏覽器只在 HTTPS 或 `localhost` 的網頁提供位置。

## 在自己電腦上看

```sh
node tests/serve.js 8000     # 打開 http://localhost:8000
```

不能直接點開 `index.html`，瀏覽器會擋住資料檔。

## 部署到 GitHub Pages

1. repo 的 **Settings → Pages → Build and deployment → Source** 選 **GitHub Actions**。
2. 推到 `main`，或在 **Actions** 頁面手動執行「Deploy to GitHub Pages」。

部署時，`tools/stamp.py` 會在網頁載入的程式、樣式和資料檔網址加上這次提交的版本號，瀏覽器就不會把新網頁和暫存的舊檔案混用。底圖圖磚（`public/map/` 裡的 `.bin` 和 `.webp`）不加版本號，會一直用暫存；如果重新製作底圖，圖磚要換新檔名。

GitHub Free 帳號的 Pages 只支援公開的 repo；私人 repo 需要 GitHub Pro 以上。

## 開啟登入和分享（Firebase）

1. 在 [Firebase 主控台](https://console.firebase.google.com/) 建立專案，或把 Firebase 加到現有的 Google Cloud 專案。
2. **Authentication → Sign-in method** 開啟 **Google**。
3. **Authentication → Settings → Authorized domains** 加入網站的網域，例如 `你的帳號.github.io`。
4. **Firestore Database** 建立資料庫（Standard，正式版模式）。地區選定後不能改，`asia-northeast1` 是東京。
5. **專案設定 → 你的應用程式** 新增網頁應用程式，把設定貼到 `public/config.js`。這些值本來就會公開，不是密碼。
6. 部署存取規則。**沒有這一步，登入後無法讀寫資料**。最簡單的做法是在 Firebase 主控台打開 **Firestore Database → 規則（Rules）**，把 `firestore.rules` 的全部內容貼上去取代原本的內容，再按 **發布（Publish）**。也可以在終端機執行下面的指令，效果相同：

```sh
npm install
npx firebase login
npx firebase deploy --only firestore:rules --project 你的專案ID
```

免費方案（Spark）每天有 5 萬次讀取、2 萬次寫入的額度，最新數字見 [Firebase 定價](https://firebase.google.com/pricing)。

**管理員：** 想下架別人分享的不當清單，在 Firestore 主控台建立 `admins` 集合，新增一份文件，文件 ID 填自己的使用者 UID（在 Authentication 頁面看得到），內容可以空白。之後打開該清單就會出現「移除這份分享」。

## 改用 Google Cloud 放網站

用同一個 Firebase 專案的 Hosting：

```sh
npx firebase deploy --only hosting,firestore:rules --project 你的專案ID
```

免費方案的 Hosting 每天傳輸量是 360 MB。底圖有縮放才會載入，但人多時仍可能超過；GitHub Pages 的上限較寬（每月 100 GB 的軟性限制）。

## 修改內容

- **清單資料：** 改 `data/lists/*.json`，再執行 `python3 tools/build_lists.py`。已上線的清單 `id` 和地點 `id` 不能改，去過紀錄是用它們對應的。新增清單時，也要在 `data/groups.json` 放進一個類別，這個檔案同時決定顯示順序。
  產生的 `public/lists/all.json` 只有名稱和位置，網站一開始就載入；地點介紹在 `text-語言.json`，之後才載入正在用的語言。
- **介面文字：** 改 `tools/texts.txt`（每行是 `繁中|英文|日文`），再執行 `python3 tools/build_i18n.py`。簡中由 OpenCC 轉換，需要 `pip install opencc-python-reimplemented`。
- **底圖：** 見 `tools/map/README.md`。
- **放大後的街道細節：** 縮放到約 11 級以上時，由 [OpenFreeMap](https://openfreemap.org/) 即時提供。這是免費、不用金鑰的服務，但不保證一直可用；連不上時會繼續顯示網站自己的底圖。要換來源，改 `public/map.js` 開頭的 `STREETS`，任何 OpenMapTiles 格式的 TileJSON 網址都可以。

清單檔格式：

```json
{"id":"taki","name":"日本の滝百選","description":"…","source_urls":["https://…"],
 "i18n":{"en":{"name":"…","description":"…"}},
 "places":[{"id":"taki-001","name":"…","prefecture":"北海道","address":"…","lat":43.1,"lng":141.2,
   "description":"…","source_url":"https://…","coord_precision":"exact","coord_level":"site","i18n":{}}]}
```

`coord_level`：`site` 地點本身、`district` 大字、`municipality` 只知道市町村、`segment` 路段中點。後三種在地圖上是空心圓。

## 測試

```sh
npm install && npx playwright install chromium
npm test              # 純靜態模式
npm run test:cloud    # 登入、同步、分享、存取規則（Firebase 模擬器，需要 Java 25 以上）
```

## 資料來源與授權

- 地點資料：[Wikipedia](https://ja.wikipedia.org/)（[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed)）、[Wikidata](https://www.wikidata.org/)（CC0）、[j100s.com](https://j100s.com/)
- 地點座標：© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors（[ODbL](https://opendatacommons.org/licenses/odbl/1-0/)）、[Overture Maps Foundation](https://docs.overturemaps.org/attribution/)（地點資料來自 Meta 和 Microsoft（CDLA-Permissive 2.0）、Foursquare（Apache 2.0））、「大字・町丁目位置参照情報 国土交通省」、「国土数値情報（国有林野データ）国土交通省」（CC BY 4.0）、国土地理院、Wikidata
- `data/lists/` 和 `public/lists/` 裡的地點座標依 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供；重新發布或改作座標資料時，請沿用同樣的授權並標示來源。
- 底圖：© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors（ODbL）、[Overture Maps Foundation](https://overturemaps.org/)；地形 [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/)
- 街道細節：[OpenFreeMap](https://openfreemap.org/)、© [OpenMapTiles](https://www.openmaptiles.org/)、© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors
- 地理院地圖：[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)
- [MapLibre GL JS](https://maplibre.org/)（BSD-3-Clause，見 `public/lib/maplibre-LICENSE.txt`）

請保留網站上的來源標示。
