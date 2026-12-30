const PDFJS_VIEWER_URL = "https://mozilla.github.io/pdf.js/web/viewer.html?file=";
const PDFJS_VIEWER_PREFIX = "https://mozilla.github.io/pdf.js/web/viewer.html";
const MESSAGE_SOURCE = "pdf-auto-google-translate-v2";

const frame = document.getElementById("pdfjs");
const statusBox = document.getElementById("status");
let translateWindowId = null;
let translateTabId = null;
let lastOpenedText = "";
let lastOpenedAt = 0;
let streamInfo = null;

function setStatus(title, detail, isError = false) {
  statusBox.classList.toggle("error", isError);
  statusBox.innerHTML = `<div class="spinner"></div><div><strong></strong><p></p></div>`;
  statusBox.querySelector("strong").textContent = title;
  statusBox.querySelector("p").textContent = detail;
}

function encodeBase64(bytes) {
  // Keep each conversion chunk aligned to 3 bytes so its Base64 output can
  // safely be concatenated without intermediate padding characters.
  const chunkSize = 0x6000;
  let result = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    let binary = "";
    for (let i = 0; i < chunk.length; i += 1) binary += String.fromCharCode(chunk[i]);
    result += btoa(binary);
  }
  return result;
}

function getDisplayName(url) {
  try {
    const parsed = new URL(url);
    const last = parsed.pathname.split("/").filter(Boolean).pop();
    return decodeURIComponent(last || "document.pdf");
  } catch {
    return "document.pdf";
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function findPdfJsFrame(tabId) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const frames = await chrome.webNavigation.getAllFrames({ tabId });
    const match = (frames || []).find(item => item.url && item.url.startsWith(PDFJS_VIEWER_PREFIX));
    if (match) return match.frameId;
    await sleep(250);
  }
  throw new Error("無法連接 PDF.js 閱讀器。請確認可連接 mozilla.github.io。");
}

async function injectPdfAndSelectionListener(tabId, frameId, bytes, filename, nonce) {
  const base64 = encodeBase64(new Uint8Array(bytes));

  const results = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    world: "MAIN",
    func: async (encodedPdf, documentName, channelNonce, messageSource) => {
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const start = Date.now();
      while ((!window.PDFViewerApplication || !window.PDFViewerApplication.initializedPromise) && Date.now() - start < 30000) {
        await wait(100);
      }
      const app = window.PDFViewerApplication;
      if (!app || !app.initializedPromise || typeof app.open !== "function") {
        throw new Error("PDF.js viewer application is not ready.");
      }

      await app.initializedPromise;

      const binary = atob(encodedPdf);
      const pdfData = new Uint8Array(binary.length);
      const block = 0x8000;
      for (let offset = 0; offset < binary.length; offset += block) {
        const end = Math.min(offset + block, binary.length);
        for (let i = offset; i < end; i += 1) pdfData[i] = binary.charCodeAt(i);
      }

      await app.open({ data: pdfData, originalUrl: documentName });

      if (!window.__pdfAutoTranslateSelectionInstalled) {
        window.__pdfAutoTranslateSelectionInstalled = true;
        let timer = null;
        let lastText = "";

        const selectedTextIsInPdfLayer = selection => {
          if (!selection || selection.rangeCount === 0) return false;
          const range = selection.getRangeAt(0);
          let node = range.startContainer;
          if (node && node.nodeType !== Node.ELEMENT_NODE) node = node.parentElement;
          return !!(node && node.closest && node.closest(".textLayer"));
        };

        const scheduleSelectionCheck = () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            const selection = window.getSelection();
            const text = selection ? selection.toString().trim() : "";
            if (!text) {
              lastText = "";
              return;
            }
            if (text === lastText || !selectedTextIsInPdfLayer(selection)) return;
            lastText = text;
            window.parent.postMessage({
              source: messageSource,
              nonce: channelNonce,
              type: "pdf-text-selected",
              text
            }, "*");
          }, 380);
        };

        document.addEventListener("selectionchange", scheduleSelectionCheck, true);
        document.addEventListener("mouseup", scheduleSelectionCheck, true);
        document.addEventListener("keyup", scheduleSelectionCheck, true);
      }

      return { ok: true, pages: app.pagesCount || null };
    },
    args: [base64, filename, nonce, MESSAGE_SOURCE]
  });

  if (!results || !results[0] || !results[0].result || !results[0].result.ok) {
    throw new Error("PDF.js 未能開啟文件。");
  }
}

function makeTranslateUrl(text, language) {
  const url = new URL("https://translate.google.com/");
  url.searchParams.set("sl", "auto");
  url.searchParams.set("tl", language || "zh-TW");
  url.searchParams.set("text", text.slice(0, 5000));
  url.searchParams.set("op", "translate");
  return url.toString();
}

async function resolveCreatedTabId(popup) {
  // Chrome's windows.create() returns the window with its tabs already filled
  // in; `populate: true` is NOT a valid createData key (only windows.get() /
  // getAll() / getCurrent() accept it) and Chrome rejects the whole call with
  // "Unexpected property: 'populate'". Keep a query-based fallback anyway so a
  // missing tabs array can never lead to a fresh popup window on every select.
  const firstTab = popup && popup.tabs ? popup.tabs[0] : null;
  if (firstTab && typeof firstTab.id === "number") return firstTab.id;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const tabs = await chrome.tabs.query({ windowId: popup.id });
    if (tabs && tabs.length) return tabs[0].id;
    await sleep(50);
  }
  return null;
}

async function openTranslatePopup(text) {
  const settings = await chrome.storage.sync.get({
    autoEnabled: true,
    targetLanguage: "zh-TW"
  });
  if (!settings.autoEnabled) return;

  const cleanText = String(text || "").trim();
  if (!cleanText) return;

  const now = Date.now();
  if (cleanText === lastOpenedText && now - lastOpenedAt < 1200) return;
  lastOpenedText = cleanText;
  lastOpenedAt = now;

  const url = makeTranslateUrl(cleanText, settings.targetLanguage);

  if (translateWindowId !== null && translateTabId !== null) {
    try {
      await chrome.tabs.update(translateTabId, { url, active: true });
      await chrome.windows.update(translateWindowId, { focused: true });
      return;
    } catch {
      translateWindowId = null;
      translateTabId = null;
    }
  }

  const popup = await chrome.windows.create({
    url,
    type: "popup",
    width: 560,
    height: 690,
    focused: true
  });
  if (!popup || typeof popup.id !== "number") {
    throw new Error("Chrome 無法開啟翻譯彈出視窗。");
  }
  translateWindowId = popup.id;
  translateTabId = await resolveCreatedTabId(popup);
  if (translateTabId === null) {
    // No usable tab id means the window can never be reused safely; forget it
    // so the next selection opens a fresh window instead of targeting nothing.
    translateWindowId = null;
  }
}

// If the user closes the translate window (or its tab), forget about it so the
// next selection creates a new one instead of updating a dead tab.
if (chrome.windows.onRemoved) {
  chrome.windows.onRemoved.addListener(closedWindowId => {
    if (closedWindowId === translateWindowId) {
      translateWindowId = null;
      translateTabId = null;
    }
  });
}
if (chrome.tabs.onRemoved) {
  chrome.tabs.onRemoved.addListener(removedTabId => {
    if (removedTabId === translateTabId) translateTabId = null;
  });
}

window.addEventListener("message", event => {
  if (event.source !== frame.contentWindow || event.origin !== "https://mozilla.github.io") return;
  const data = event.data;
  if (!data || data.source !== MESSAGE_SOURCE || data.type !== "pdf-text-selected") return;
  if (typeof data.text !== "string") return;
  openTranslatePopup(data.text).catch(error => console.error("Translate popup error:", error));
});

async function start() {
  try {
    if (!chrome.mimeHandler || typeof chrome.mimeHandler.getStreamInfo !== "function") {
      throw new Error("此功能需要 Chrome 151 或以上版本。");
    }

    streamInfo = await chrome.mimeHandler.getStreamInfo();
    const response = await fetch(streamInfo.streamUrl);
    if (!response.ok) throw new Error(`PDF stream fetch failed: HTTP ${response.status}`);

    // Chrome's MIME handler stream URL is single-use: read it completely once.
    const pdfBytes = await response.arrayBuffer();
    if (!pdfBytes.byteLength) throw new Error("PDF 檔案是空的。");

    document.title = getDisplayName(streamInfo.originalUrl);
    const nonce = crypto.randomUUID();

    const frameLoaded = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("PDF.js 載入逾時。")), 30000);
      frame.addEventListener("load", () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });
    });
    frame.src = PDFJS_VIEWER_URL;
    await frameLoaded;

    setStatus("正在準備 PDF 文字層…", "請稍候，完成後即可雙擊或拖曳選取文字。 ");
    const frameId = await findPdfJsFrame(streamInfo.tabId);
    await injectPdfAndSelectionListener(
      streamInfo.tabId,
      frameId,
      pdfBytes,
      getDisplayName(streamInfo.originalUrl),
      nonce
    );
    document.body.classList.add("ready");
  } catch (error) {
    console.error(error);
    setStatus("自動 PDF 閱讀器無法啟動", error && error.message ? error.message : "未知錯誤", true);
    // The stream has already been fully read, so Chrome can fall back to its
    // native PDF viewer without requesting the document again.
    try {
      if (chrome.mimeHandler && chrome.mimeHandler.abortAndFallbackToNativeHandler) {
        await chrome.mimeHandler.abortAndFallbackToNativeHandler();
      }
    } catch (fallbackError) {
      console.error("Native PDF fallback failed:", fallbackError);
    }
  }
}

start();
