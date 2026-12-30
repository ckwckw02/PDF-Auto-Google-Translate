const PDFJS_VIEWER_URL = "https://mozilla.github.io/pdf.js/web/viewer.html?file=";
const PDFJS_VIEWER_PREFIX = "https://mozilla.github.io/pdf.js/web/viewer.html";
const PDF_FRAME_ORIGIN = "https://mozilla.github.io";
const MESSAGE_SOURCE = "pdf-auto-google-translate-v3";
const GT_API_URL = "https://translate.googleapis.com/translate_a/single";
const GT_PAGE_URL = "https://translate.google.com/";
// dict-chrome-ex is the endpoint used by the Google Translate extension itself;
// gtx is the classic web endpoint, kept as a fallback.
const GT_CLIENTS = ["dict-chrome-ex", "gtx"];

const frame = document.getElementById("pdfjs");
const statusBox = document.getElementById("status");

let translateWindowId = null;
let translateTabId = null;
let lastWindowedText = "";
let lastWindowedAt = 0;
let lastRequestedText = "";
let lastRequestedAt = 0;
let streamInfo = null;
let channelNonce = "";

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

async function getSettings() {
  const stored = await chrome.storage.sync.get({
    mode: "plugin",
    targetLanguage: "zh-TW",
    autoEnabled: true
  });
  return { ...stored, mode: normalizeMode(stored) };
}

// Default is "plugin": the Google Translate extension's own bubble already runs
// inside the embedded PDF.js frame, so this extension stays out of the way and
// the user does not end up with two bubbles on one selection. Older builds only
// had the "autoEnabled" checkbox; that legacy value no longer picks a mode,
// otherwise upgrading would re-enable a second bubble on its own.
function normalizeMode(stored) {
  const modes = ["bubble", "plugin", "window", "off"];
  if (modes.includes(stored.mode)) return stored.mode;
  return "plugin";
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

// Open the PDF inside the (already loaded) remote PDF.js viewer. The selection
// listener and bubble live in bubble.js, injected separately.
async function injectPdf(tabId, frameId, bytes, filename) {
  const base64 = encodeBase64(new Uint8Array(bytes));

  const results = await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    world: "MAIN",
    func: async (encodedPdf, documentName) => {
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
      return { ok: true, pages: app.pagesCount || null };
    },
    args: [base64, filename]
  });

  if (!results || !results[0] || !results[0].result || !results[0].result.ok) {
    throw new Error("PDF.js 未能開啟文件。");
  }
}

async function installBubble(tabId, frameId) {
  // Hand the injection channel config to the page first, then the bubble code.
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    world: "MAIN",
    func: (nonce, messageSource) => {
      window.__pdfGtConfig = { nonce, source: messageSource };
    },
    args: [channelNonce, MESSAGE_SOURCE]
  });
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [frameId] },
    world: "MAIN",
    files: ["bubble.js"]
  });
  // Author style via the CSS agent: not subject to the viewer page's CSP.
  await chrome.scripting.insertCSS({
    target: { tabId, frameIds: [frameId] },
    files: ["bubble.css"]
  });
}

function postToFrame(message) {
  if (!frame.contentWindow) return;
  frame.contentWindow.postMessage(
    { ...message, source: MESSAGE_SOURCE, nonce: channelNonce },
    PDF_FRAME_ORIGIN
  );
}

/* ------------------------- Google Translate API ------------------------- */

function stringOr(value, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function parseTranslatePayload(raw, requestedText) {
  if (!Array.isArray(raw)) throw new Error("翻譯 API 回應格式異常。");

  // translate_a/single layout (verified against live responses):
  //   raw[0]  per-chunk entries: [translated, original, ...], plus separate
  //           romanisation entries shaped [null, null, targetRoman, sourceRoman?]
  //   raw[1]  dictionary: [pos, [means…], [[mean, [src]]], original, count]
  //   raw[2]  detected source language
  //   raw[12] monolingual definitions: [pos, [[text, id], …], original, count]
  const translatedParts = [];
  const sourceParts = [];
  const targetRomans = [];
  const sourceRomans = [];

  for (const entry of Array.isArray(raw[0]) ? raw[0] : []) {
    if (!Array.isArray(entry)) continue;
    if (typeof entry[0] === "string" && entry[0]) translatedParts.push(entry[0]);
    if (typeof entry[1] === "string" && entry[1]) sourceParts.push(entry[1]);
    if (typeof entry[2] === "string" && entry[2]) targetRomans.push(entry[2]);
    if (typeof entry[3] === "string" && entry[3]) sourceRomans.push(entry[3]);
  }

  const translated = translatedParts.join("").trim();
  const sourceText = sourceParts.join("").trim() || requestedText;
  const targetRoman = targetRomans.join(" ").trim();
  const sourceRoman = sourceRomans.join(" ").trim();

  const dictionary = (Array.isArray(raw[1]) ? raw[1] : [])
    .map(entry => (Array.isArray(entry)
      ? { pos: stringOr(entry[0]), means: (Array.isArray(entry[1]) ? entry[1] : []).filter(mean => typeof mean === "string") }
      : null))
    .filter(Boolean)
    .filter(entry => entry.means.length);

  const definitions = (Array.isArray(raw[12]) ? raw[12] : [])
    .map(entry => (Array.isArray(entry)
      ? {
          pos: stringOr(entry[0]),
          definitions: (Array.isArray(entry[1]) ? entry[1] : [])
            .map(item => (Array.isArray(item) ? stringOr(item[0]) : ""))
            .filter(Boolean)
        }
      : null))
    .filter(Boolean)
    .filter(entry => entry.definitions.length);

  if (!translated && !dictionary.length) throw new Error("Google 翻譯沒有回應內容。");

  return {
    text: requestedText,
    sourceText: sourceText || requestedText,
    translated: translated || dictionary.map(entry => entry.means.join("、")).join("；"),
    sourceLang: stringOr(raw[2]),
    sourceRoman,
    targetRoman,
    dictionary,
    definitions
  };
}

async function requestTranslate(text, targetLanguage, client) {
  const params = new URLSearchParams([
    ["client", client],
    ["sl", "auto"],
    ["tl", targetLanguage],
    ["dt", "t"],
    ["dt", "bd"],
    ["dt", "md"],
    ["dt", "rm"],
    ["ie", "UTF-8"],
    ["oe", "UTF-8"],
    ["q", text.slice(0, 5000)]
  ]);
  const response = await fetch(`${GT_API_URL}?${params.toString()}`, { credentials: "omit", cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("json")) {
    throw new Error("Google 暫時限制咗翻譯請求（回應唔係 JSON）。");
  }
  return parseTranslatePayload(await response.json(), text);
}

async function translateText(text, targetLanguage) {
  let lastError = null;
  for (const client of GT_CLIENTS) {
    try {
      return await requestTranslate(text, targetLanguage, client);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("翻譯請求失敗。");
}

/* ------------------------------ bubble mode ----------------------------- */

async function handleSelection(text, rect) {
  const settings = await getSettings();
  const cleanText = String(text || "").trim();
  if (!cleanText) return;

  if (settings.mode === "bubble") {
    const now = Date.now();
    if (cleanText === lastRequestedText && now - lastRequestedAt < 400) return;
    lastRequestedText = cleanText;
    lastRequestedAt = now;
    postToFrame({ type: "pdf-translate-pending", text: cleanText, rect });
    try {
      const payload = await translateText(cleanText, settings.targetLanguage);
      postToFrame({ type: "pdf-translate-result", text: cleanText, rect, payload });
    } catch (error) {
      postToFrame({
        type: "pdf-translate-error",
        text: cleanText,
        rect,
        message: `翻譯失敗：${error && error.message ? error.message : error}（可選「Google 翻譯」開完整頁面）`
      });
    }
    return;
  }

  if (settings.mode === "window") {
    await openTranslateWindow(cleanText, settings.targetLanguage);
  }
  // mode "plugin": do nothing and let the Google Translate extension's own
  // bubble handle the selection. mode "off": ignore completely.
}

function makeTranslateUrl(text, language) {
  const url = new URL(GT_PAGE_URL);
  url.searchParams.set("sl", "auto");
  url.searchParams.set("tl", language || "zh-TW");
  url.searchParams.set("text", text.slice(0, 5000));
  url.searchParams.set("op", "translate");
  return url.toString();
}

async function openTranslateWindow(text, language) {
  const cleanText = String(text || "").trim();
  if (!cleanText) return;

  const now = Date.now();
  if (cleanText === lastWindowedText && now - lastWindowedAt < 1200) return;
  lastWindowedText = cleanText;
  lastWindowedAt = now;

  const url = makeTranslateUrl(cleanText, language);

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

/* ------------------------------ messaging ------------------------------- */

// The selection listener lives inside the frame (bubble.js). Only install it for
// modes that need it, so "use the Google Translate extension" really leaves the
// page alone and cannot leave a second bubble behind.
const MODES_NEEDING_INJECTION = new Set(["bubble", "window"]);
let bubbleTarget = null;
let bubbleInstalled = false;

async function ensureBubbleInstalled(mode) {
  if (bubbleInstalled || !bubbleTarget || !MODES_NEEDING_INJECTION.has(mode)) return;
  try {
    await installBubble(bubbleTarget.tabId, bubbleTarget.frameId);
    bubbleInstalled = true;
  } catch (error) {
    console.error("Injecting the translate bubble failed:", error);
  }
}

if (chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    const mode = changes.mode && changes.mode.newValue;
    if (mode) ensureBubbleInstalled(mode).catch(() => {});
  });
}

window.addEventListener("message", event => {
  if (event.source !== frame.contentWindow || event.origin !== PDF_FRAME_ORIGIN) return;
  const data = event.data;
  if (!data || data.source !== MESSAGE_SOURCE || data.nonce !== channelNonce) return;

  if (data.type === "pdf-text-selected" && typeof data.text === "string") {
    handleSelection(data.text, data.rect).catch(error => console.error("Translate bubble error:", error));
    return;
  }
  if (data.type === "pdf-open-external" && typeof data.text === "string" && data.text.trim()) {
    getSettings()
      .then(settings => chrome.tabs.create({ url: makeTranslateUrl(data.text.trim(), settings.targetLanguage), active: true }))
      .catch(error => console.error("Open Google Translate page failed:", error));
  }
});

/* -------------------------------- start --------------------------------- */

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
    channelNonce = crypto.randomUUID();

    const frameLoaded = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("PDF.js 載入逾時。")), 30000);
      frame.addEventListener("load", () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });
    });
    frame.src = PDFJS_VIEWER_URL;
    await frameLoaded;

    setStatus("正在準備 PDF 翻譯…", "請稍候；完成後喺 PDF 文字上雙擊或拖曳選取。");
    const frameId = await findPdfJsFrame(streamInfo.tabId);
    await injectPdf(streamInfo.tabId, frameId, pdfBytes, getDisplayName(streamInfo.originalUrl));
    bubbleTarget = { tabId: streamInfo.tabId, frameId };
    const settings = await getSettings();
    await ensureBubbleInstalled(settings.mode);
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
