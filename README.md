# PDF Auto Google Translate

喺 Chrome 開 PDF 嗰陣，用 **Google 翻譯插件原生嘅翻譯氣球**：揀咗文字就即刻出翻譯、字典、音標。

> ## ⚠️ 第一步：先裝 Google 翻譯官方擴充功能
>
> **<https://chromewebstore.google.com/detail/google-translate/aapbdbdomjkkjkaonfhkkikfgjllcleb>**
>
> 呢個擴充功能 **唔係** 翻譯工具，亦唔取代 Google 翻譯 —— 佢只做一件事：
> 將 Chrome 開 PDF 改成用 **PDF.js 閱讀器**顯示。因為 Chrome 內置嘅原生 PDF Viewer
> **唔容許任何擴充功能注入**，所以冇呢一步，Google 翻譯插件（或者任何翻譯擴充功能）
> 都永遠喺 PDF 上面出唔到氣球。裝咗 Google 翻譯插件先會見到翻譯介面。

## 安裝

1. **裝 Google 翻譯插件**（上面個連結），佢會問「新增擴充功能」→ 按『新增擴充功能』。
2. 落載／`git clone` 呢個 repo（Code → Download ZIP 之後解壓）。
3. Chrome 開啟 `chrome://extensions/` → 右上角開啟 **開發人員模式（Developer mode）**。
4. 撳 **載入未封裝項目（Load unpacked）** → 揀含 `manifest.json` 呢個資料夾。
5. Chrome 會問 **『會唔會允許呢個擴充功能讀取／開啟 PDF』→ 允许／Read PDFs**（冇批就永遠接管唔到 PDF）。
6. **閂晒所有已經開緊嘅 PDF tab 再重新開**（`chrome://extensions` 度 ⟳ reload 嘅時候，已經開咗嘅 PDF 頁面唔會復活）。
7. 開一個 PDF → 喺文字上 **雙擊**（單字）或者 **拖曳**（段落）→ Google 翻譯氣球應該會出。

## 使用

* 預設模式：**用 Google 翻譯插件** —— 本擴充功能完全唔介入翻譯，用返官方 Google Translate 喺網頁上面嗰套原生氣球／字典／發音。
* **目標語言** 要喺 **Google 翻譯插件自己嘅設定** 改（工具列 Google 翻譯圖示 → 設定 → 語言），呢度嘅下拉選單唔會管呢個模式。
* 工具列彈窗（click 工具列嘅本擴充功能圖示）可以轉行為：

  | 模式 | 效果 |
  |---|---|
  | 用 Google 翻譯插件（推薦／預設） | 得官方插件原生嗰一個氣球 |
  | 顯示本擴充功能內聯氣球 | 自己做嘅氣球：單字＋音標＋翻譯＋拼音＋詞性＋詞彙＋英文解釋，附『複製』同『開完整 Google 翻譯頁面』。**唔需要裝 Google 翻譯插件都得**，但如果同時開官方插件會彈兩個氣球 |
  | 開獨立 Google 翻譯視窗 | 喺另一個細視窗開完整 `translate.google.com` |
  | 冇動作 | 完全唔理，淨係接管 PDF 顯示 |

* 內聯氣球：`Esc` 或者撳任何其他位置收埋；PDF 內容 scroll 時會自動收。

## 注意事項 / 常見問題

1. **淨係得一個氣球先啱。** 想兩個都開（自己嗰套＋官方嗰套）先會變成兩個；將模式設返「用 Google 翻譯插件」就解決。
2. **揀咗文字乜都冇出現**：
   * Google 翻譯插件有冇停用／Site access 係咪「所有網站」：`chrome://extensions` → Google 翻譯 → 詳情。
   * 官方插件設定入面嘅 **「自動顯示翻譯 / automatically show translation」** 剔咗先會自動彈；冇剔就要撳選文旁邊嘅 Translate 圖示，或者右選取文字 → Translate。
   * 本擴充功能 mode 係咪「冇動作」／唔小心揀咗「用 Google 翻譯插件」但冇裝佢。
   * 改完嘢冇重開 PDF tab → reload 擴充功能之後 **一定要閂咗張 tab 再開**。
3. **掃描版 PDF（Image-only PDF）** 冇文字層：揀唔到文字就譯唔到；要嘛先 OCR，要嘛用其他文檔翻譯工具。
4. **本地檔案（`file://` PDF）**：需要 `chrome://extensions` → 本擴充功能 → 詳情 → **允許存取檔案網址（Allow access to file URLs）**，否則 Chrome 仍用原生 Viewer（而原生 Viewer 冇得注入 → 冇氣球）。
5. **有多過一個 PDF 處理程式**（其他 PDF viewer、翻譯套件、Adobe Acrobat 之類）：Chrome 一般使用最後安裝／啟用嗰個 handler。請停用其他會接管 PDF 嘅擴充功能，或者 deactivate/reactivate 呢個擴充功能之後再測試。
6. **連線需求**：PDF.js 閱讀器由 Mozilla 官方 GitHub Pages 載入，所以開 PDF 需要上網；如果 `https://mozilla.github.io` 被防火牆或公司網域規則擋掉，就會顯示錯誤訊息並自動 fallback 返原生 Viewer。
7. **私隱**：
   * PDF 檔案由本擴充功能喺瀏覽器記憶體讀取再交俾 PDF.js，**冇上傳去任何我哋嘅伺服器**（本擴充功能冇 backend）。
   * 但 PDF.js 程式本身係由遠端頁面提供，高度敏感嘅文件請自行評估接受與否。
   * 你 **選取嘅文字** 會交俾 Google 翻譯（官方插件／`translate.googleapis.com`／`translate.google.com`）——呢一步無可避免。
8. **系統要求**：Chrome **151 或以上**（用咗新增嘅 `mime_types_handler` / MIME handler API）。
9. **除錯**：喺 PDF 頁面按 `F12` → Console；`chrome://extensions` → 本擴充功能 → 『Inspect service worker（檢視服務工作者）』／『錯誤（Errors）』攞實時錯誤訊息。

## 更新記錄

| 版本 | 內容 |
|---|---|
| 2.1.1 | 預設改用 **官方 Google 翻譯插件原生氣球**（唔會再彈第二個）；plugin/off 模式下完全唔注入嘢落頁面；**須先安裝 Google 翻譯插件** |
| 2.1.0 | 加入內聯翻譯氣球（喺 PDF 頁面內渲染）、翻譯 API、工具列模式選單 |
| 2.0.1 | 修正選取文字時嘅 `windows.create(): Unexpected property: 'populate'` 錯誤（翻譯視窗開唔到） |
| 2.0.0 | 用 Chrome 新版 MIME handler 接管 `application/pdf`，改用 PDF.js 閱讀器 |

## 開發

* 冇 build 步驟：改完 JS/CSS 喺 `chrome://extensions` reload，再閂咗張 PDF tab 重新開。
* 技術：Manifest V3、`mime_types_handler`、`chrome.mimeHandler.getStreamInfo()`、`chrome.scripting.executeScript`(MAIN world) + `chrome.scripting.insertCSS`、`chrome.webNavigation.getAllFrames()`、Mozilla PDF.js viewer、`translate.googleapis.com/translate_a/single`（`client=dict-chrome-ex`）。
* 檔案：`viewer.html/js`（PDF 接管頁／extension 頁，翻譯 API 同模式邏輯）、`bubble.js`／`bubble.css`（注入 PDF.js 幀嘅內聯氣球）、`popup.html/js`（工具列設定）。