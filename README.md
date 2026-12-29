# 漫遊圖集 Roam Atlas

繁體中文旅行探索與行程規劃網站。以首次造訪為主，提供城市搭配理由、周邊順遊建議及不同天數的每日安排。

## 啟動

需要 Node.js 18 以上。

```powershell
npm run dev
```

開啟 http://localhost:5173 。可透過 `PORT` 環境變數更改連接埠。

```powershell
npm test
npm run build
```

建置結果位於 `dist/`。可使用靜態網站伺服器部署，或設定 `SERVE_DIR=dist` 後執行 `node server.mjs`。

## GitHub Pages

推送至 `main` 後，GitHub Actions 會執行測試、建置並發布至
https://willieteii.github.io/roam-atlas-travel/ 。
部署設定位於 `.github/workflows/pages.yml`，網站檔案使用相對路徑以支援專案網址。

## 功能

- 探索 50 個國家與地區、130 個城市及旅遊基地，依區域篩選並搜尋國家、城市及景點。
- 查看城市特色、搭配理由、周邊推薦、建議天數及旅遊資訊來源。
- 選擇精華遊、城市遊、完整遊，或自行調整天數。天數不足時顯示未納入的景點及原因。
- 行程規劃提供推薦順序、順遊站點及反向出發選項，儲存行程時會保留方向。
- 「想去清單」整合目的地收藏與自行新增的地點，可填寫旅遊方式、每人預算、優先度及預計年月，並依優先度與時間排列。舊版收藏會自動併入。
- 「旅遊足跡」記錄已去過的地點、日期、景點和心得，想去的紀錄可標記為已去過。
- 「社群行程」整理 2026 年各社群推薦的行程與每人概算金額，可依社群、目的地、旅遊方式、天數與預算篩選，並加入想去清單。
- 紀錄與行程先保存在瀏覽器的 localStorage，設定雲端同步並登入後可在其他裝置查看，步驟見 [docs/cloud-setup.md](docs/cloud-setup.md)。
- 想去清單與足跡可匯出及匯入 JSON 備份，未設定雲端同步時只保存在使用者的瀏覽器。
- 插畫由本地 SVG 產生，網站可離線執行。

## 資料與程式

- `data/research.json` 與 `data/add-*.json` 為旅遊資料原稿，`data/schema.md` 說明欄位。
- 修改原稿後執行 `node scripts/organize.mjs`，驗證並產生網站使用的 `data/destinations.json`。
- `data/community/*.json` 為社群行程原稿，修改後執行 `node scripts/organize-community.mjs`，驗證並產生 `data/community.json`。
- `src/community.js` 負責社群行程頁面，`src/cloud.js` 負責雲端同步，資料表定義在 `supabase/schema.sql`。
- `src/combos.js` 保存城市組合推薦理由。
- `src/itinerary.js` 依城市停留天數與周邊優先順序產生每日安排。
- `src/main.js`、`src/style.css` 與 `src/art.js` 分別負責介面、樣式與插畫。
- `scripts/browser-smoke.mjs` 可使用本機 Edge 測試篩選、行程與儲存功能。其他瀏覽器可設定 `BROWSER_PATH`。

行程天數為規劃估算，跨城交通、航班、季節及開放時間需依實際日期確認。
