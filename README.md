# 108 課綱 × YouTube

小五到國三的課程影片整理與瀏覽器學習紀錄。正式網站：<https://gogojeff0611-bit.github.io/curriculum-youtube/>。

純靜態 HTML、CSS、JavaScript，直接由 GitHub Pages 的 `main` 分支根目錄發布；正式網站無需安裝套件、登入或 API 金鑰。

## 檔案

- `curriculum-data.js`：原始 44 組課程、221 個單元、1,199 筆影片對照（1,190 支不重複影片）、頻道與影片資訊。
- `app.js`：課程選擇、展開／收合、已看勾選與實際進度。
- `styles.css`：橘白色系與手機、平板、桌面響應式版面。
- `edition-data.js`：已查證的 115 學年度康軒課程、對應小節、直接觀看影片及來源。
- `catalog-core.js`：出版社／學年度課程轉換與獨立進度鍵值。

## 出版社與 115 學年度資料

小五、小六提供「原有資料／115 學年度」切換，115 再依康軒、翰林、南一選擇出版社。首次保留原有資料入口，既有勾選不會被移入新版本。翰林、南一目前顯示「資料建置中」，不借用舊課程或康軒課程。

本批康軒上、下學期數學、自然、社會共 12 類，64 個已核對單元架構，其中 38 個單元有 75 支經核對的直接 YouTube 影片；26 個單元的影片仍在建置。影片依小節對應，並不表示已涵蓋單元所有小節。多數單元目前只有一個教學頻道，後續仍需補齊不同老師與缺少小節。

課程以公開 115 學年度學校課程計畫為依據，數學另與均一 115 康軒對照交叉核對。均一的小節順序與學校計畫不同時，依學校計畫順序顯示，影片按內容對應。較早錄製的教學影片保留原上傳日期；影片拍攝學年不會被改標成 115。

查證紀錄見 `research/verification-report.json`、單元對照見 `research/published-catalog-115.csv`、YouTube 官方資訊回應見 `research/youtube-oembed-audit.json`。候選資料 `research/video-candidates.json` 僅供研究，不載入正式介面；其中兩支遊戲操作示範未上架。查證報告列有尚缺小節與頻道。另一個對話的六份 Library 研究檔案目前無法存取，未宣稱已讀取或沿用其內容。

## 學習紀錄相容性

沿用 `yt108-progress-v1`，影片鍵值為 `v:<YouTube ID>`，單元鍵值為 `u:<課程鍵值>:<從 0 開始的單元索引>`。目前選擇沿用 `yt108-progress-v1-view` 的 `{ g, m, s }`。不遷移、不清除原紀錄，儲存時保留未知鍵值。

「已看影片」與「完成單元」分別依使用者勾選計算。觀看進度按目前課程的影片對照筆數計算；全部課程累計按不重複 YouTube ID 計算。單元完成不會將影片自動標為已看。紀錄僅儲存在目前瀏覽器，換裝置、清除瀏覽資料或瀏覽器禁止儲存時不會同步或永久保留。

115 學年度各出版社分別使用 `yt108-progress-v2:115:kangxuan`、`yt108-progress-v2:115:hanlin`、`yt108-progress-v2:115:nanyi`。單元進度以穩定單元 ID 儲存，調整顯示順序不會讓已完成狀態移到其他單元。學年度與出版社選擇另存於 `yt108-progress-v1-edition-view`，原本的年級、科目、學期格式保持不變。這些新紀錄不會覆寫 `yt108-progress-v1`。

## 本機開發與驗證

需要 Node.js 20 以上。測試套件僅供開發使用。

```sh
npm ci
npx playwright install chromium
npm run dev
```

開啟 <http://localhost:3000/>。在另一個終端執行：

```sh
npm test
npm run test:browser
```

以 `BASE_URL` 指定測試網址，`BROWSER_PATH` 指定 Chromium 路徑，`REPORT_DIR` 指定截圖與結果目錄。瀏覽器測試使用全新、隔離的測試資料，不影響使用者紀錄。

GitHub Actions 在功能分支、Pull Request 與 `main` 執行相同測試，並上傳 `browser-results` 截圖與結果。涵蓋所有課程的標題／頻道／時長／連結、舊紀錄保留、重新整理、多分頁同步、儲存錯誤處理、實際進度、鍵盤操作，以及 320、375、390、430、768、820、1024、1440px 寬度。這些為 Chromium 的裝置尺寸測試，不代表已在實體 iPhone／iPad 或 Safari 上測試。

部署完成後，可在 Actions 的「Run workflow」將 `target` 選為 `production`，以正式 GitHub Pages 網址執行同一套測試，並下載該次正式網站截圖。測試使用隔離的瀏覽器資料，不會修改任何真實使用者的學習紀錄。

## 原始版本與資料核對

原始 Commit：`e74297dc074332bda1d02529e4dab107c2c556cd`。原始版本保留在 `backup/pre-ui-redesign-20261202` 分支。

`tests/original-data-manifest.json` 記錄原始資料的 SHA-256；測試比對完整課程、頻道、年級、科目與影片類型資料。原本缺少的時長仍保留空白，不補造資料。原有來源說明與查證日期保留在網站頁尾；本次 UI 改版不重新宣稱所有 YouTube 影片仍可播放。
