PDF Auto Google Translate 2.1
============================

功能
----
* Chrome 打開 PDF 時，自動使用 PDF.js 閱讀器顯示（呢一步係為咗俾 Google 翻譯插件
  有得喺 PDF 上面運作——原生 PDF Viewer 唔俾擴充功能注入）。
* 預設（v2.1.1 起）：本擴充功能完全唔介入翻譯，用返官方 Google Translate 擴充
  功能喺網頁入面嗰套原生氣球／視窗；選文字之後得一個氣球，唔會再彈第二個。
* 工具列彈窗可以揀另外三種行為：
    - 顯示本擴充功能內聯氣球（自己做嗰套：單字＋音標＋翻譯＋詞性＋詞彙＋英文解釋；
      若同時用官方插件會變成兩個氣球，所以淨係想用自己嗰套先揀呢個）
    - 開獨立 Google 翻譯視窗（v2.0 嘅做法）
    - 冇動作
* 翻譯目標可揀繁體中文／简体中文／English／日本語（淨係「內聯氣球／獨立視窗」模式
  用得到；「用 Google 翻譯插件」嘅目標語言要喺 Google 翻譯插件自己嘅設定改）。
* 唔需要 Python、Node.js、localhost 或者其他本機 backend。

技術要點（v2.1）
----------------
* 氣球係由 extension 注入 PDF.js 幀（frame）內渲染，唔再開多一個視窗：
    - viewer.js 用 chrome.scripting.executeScript(world:"MAIN") 注入 bubble.js
      + 用 chrome.scripting.insertCSS 注入 bubble.css（作者樣式，唔會俾遠端頁面
        嘅 Content-Security-Policy 阻擋）。
    - bubble.js 只負責渲染同偵測選取；翻譯 API 由 extension 頁面（viewer.js）
      呼叫，避開頁面目源嘅 CORS 限制。
* 翻譯 API：translate.googleapis.com/translate_a/single（client=dict-chrome-ex，
  即 Google 翻譯官方擴充功能用了同一個 endpoint；失敗會落返 client=gtx）。
  host_permissions 已加 https://translate.googleapis.com/*。
* 舊版（2.0.x）「自動彈窗」選項會自動對應返：剔咗＝內聯氣球，冇剔＝用插件模式。

系統要求
--------
* Chrome 151 或以上版本（此擴充功能使用 Chrome 新增的 MIME handler API）。
* 可連接 https://mozilla.github.io/ 及 https://translate.google.com/。

安裝
----
1. 解壓 ZIP 檔。
2. 在 Chrome 開啟 chrome://extensions/。
3. 開啟右上角「Developer mode／開發人員模式」。
4. 按「Load unpacked／載入未封裝項目」。
5. 選擇包含 manifest.json 的 pdf_auto_translate_extension 資料夾。
6. 關閉已開啟的 PDF，再重新打開 PDF 測試。

注意
----
1. 此版本以 Chrome 151+ 的 mime_types_handler 接管 application/pdf。若有多個 PDF handler，Chrome 會使用最近安裝的 handler；如有其他 PDF Viewer 擴充功能，請確保本擴充功能較後安裝/啟用。
2. PDF.js viewer 由 Mozilla 官方 GitHub Pages 提供，因此第一次及每次開啟 PDF 時都需要網絡連線下載 viewer 程式。PDF 檔案由本擴充功能在瀏覽器內讀取，再交給 PDF.js 在瀏覽器記憶體中處理；本擴充功能沒有將 PDF 上傳到伺服器的程式碼。由於 PDF.js 執行環境由遠端頁面提供，對高度敏感文件請先評估是否接受這種方式。
3. 如無法載入 PDF.js，擴充功能會嘗試交回 Chrome 原生 PDF Viewer。
4. 如要停用，前往 chrome://extensions/ 暫時關閉本擴充功能；Chrome 會改用下一個已註冊的 PDF handler。
5. v2.0.1 修正：選取文字時出現嘅錯誤
   "Error in invocation of windows.create(...): Unexpected property: 'populate'"。
   chrome.windows.create() 由 Chrome 76 起已唔受理 populate（populate 只適用於
   windows.get()/getAll()/getCurrent()），所以之前成個 create() -call 會被 Chrome
   直接拒絕，翻譯彈窗永遠都唔會開。而家 create() 只傳 valid 嘅 key，再用
   chrome.tabs.query({windowId}) 攞返新開嘅分頁 ID；翻譯視窗被使用者關閉之後亦會
   自動忘記舊視窗，下次選字會開新視窗，唔會靜靜噉失敗。


技術
----
* Chrome Manifest V3
* chrome.mimeHandler.getStreamInfo()
* chrome.webNavigation.getAllFrames()
* chrome.scripting.executeScript() (MAIN world) + chrome.scripting.insertCSS()
* chrome.windows.create() + chrome.tabs.query({windowId})（只用喺「獨立視窗」模式）
* Mozilla PDF.js viewer
* translate.googleapis.com translate_a/single（client=dict-chrome-ex）
* 內聯翻譯氣球（bubble.js / bubble.css）／ Google Translate popup window
