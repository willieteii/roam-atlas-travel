# 旅遊目的地資料

`research.json` 與 `add-*.json` 保存蒐集原稿，執行 `node scripts/organize.mjs` 後產生 `destinations.json`，供網站與行程邏輯使用。國家層級可用 `combination` 說明城市搭配理由。

每筆國家資料包含 `id`（唯一英文字母代碼）、`name`（繁體中文國名）、`region`（區域）、`cities`（城市陣列）。

城市包含 `id`（國內唯一代碼）、`name`、`reason`（推薦理由）、`days`（建議停留整數天數）、`highlights`（景點或體驗字串陣列）、`nearby`（周邊目的地陣列）、`sources`（參考網址陣列）。可用 `travelDays` 設定從前一城市前往此城市時預留的整數交通天數。周邊目的地包含 `name`、`reason`（適合一起安排的理由）、`days`（額外建議整數天數），並可用 `priority` 設定順遊優先順序，數字越小越優先。

天數為規劃估算，未計國際航程。實際跨城交通與開放時間需另行確認。資料來源保留於城市層級。
