PDF Auto Google Translate — 說明已併入 README.md
=================================================

完整說明（安裝步驟、四種模式、注意事項、常見問題、更新記錄）現在統一喺
同一資料夾嘅 **README.md**（GitHub 會自動渲染）：

  https://github.com/ckwckw02/PDF-Auto-Google-Translate

最重要嗰一點（一定要睇）：

⚠️ 使用前必須先安裝 Google 翻譯官方擴充功能：
   https://chromewebstore.google.com/detail/google-translate/aapbdbdomjkkjkaonfhkkikfgjllcleb

   原因：本擴充功能只係將 Chrome 開 PDF 改成用 PDF.js 閱讀器顯示——Chrome 內置嘅
   原生 PDF Viewer 唔容許任何擴充功能注入，所以冇呢一步，Google 翻譯（或者任何
   翻譯擴充功能）永遠喺 PDF 上面出唔到氣球。翻譯介面本身係 Google 翻譯插件提供，
   本擴充功能自己唔會顯示翻譯。

快速版安裝：

1. 裝 Google 翻譯插件（上面連結）。
2. chrome://extensions/ → 開發人員模式 → 載入未封裝項目 → 揀含 manifest.json 嘅資料夾。
3. Chrome 問『會唔會允許讀取／開啟 PDF』→ 允許（冇批就接管唔到 PDF）。
4. 閂晒所有已經開緊嘅 PDF tab，再重新開一個 PDF（reload 之後舊 tab 唔會復活）。
5. 開 PDF → 雙擊單字／拖曳段落 → Google 翻譯氣球。

如果得一個氣球都冇／出咗兩個：

* 得一個先啱。想淨係用官方嗰個，工具列彈窗揀「用 Google 翻譯插件」（預設）。
* 冇氣球：check Google 翻譯插件有冇停用、Site access 係咪「所有網站」、佢設定入面
  「自動顯示翻譯」有冇剔；再 check 本擴充功能模式係咪「冇動作」。
* 掃描版 PDF 冇文字層 → 揀唔到文字就譯唔到。
* 本地 file:// PDF 要喺 chrome://extensions 詳情入面開啟「允許存取檔案網址」。
* 需要 Chrome 151 或以上；開 PDF 需要網絡（PDF.js 由 Mozilla 官方 GitHub Pages 載入）。

（呢個 .txt 檔案只係快捷提醒，內容唔再獨立更新。）