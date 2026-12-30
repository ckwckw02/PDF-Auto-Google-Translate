/*
 * bubble.js — runs inside the PDF.js viewer frame (MAIN world), injected with
 * chrome.scripting.executeScript by viewer.js. Reads window.__pdfGtConfig
 * {nonce, source} which viewer.js sets first.
 *
 * Responsibilities:
 *   1. Detect text selected in PDF.js' .textLayer and report it (with the
 *      selection rectangle) to the parent extension page.
 *   2. Render the reply as an inline bubble anchored to the selection, exactly
 *      where the Google Translate extension's own bubble appears.
 *
 * All styling lives in bubble.css (injected through insertCSS, so the remote
 * page's CSP cannot block it). Only left/top are set from JS.
 */
(() => {
  "use strict";
  if (window.__pdfGtBubbleInstalled) return;
  window.__pdfGtBubbleInstalled = true;

  const CONFIG = window.__pdfGtConfig || {};
  const SOURCE = CONFIG.source || "pdf-auto-google-translate-v3";
  const GAP = 8;

  let root = null;
  let currentText = "";
  let currentPayload = null;
  let hideTimer = null;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  };

  const post = message => {
    message.source = SOURCE;
    message.nonce = CONFIG.nonce;
    try {
      window.parent.postMessage(message, "*");
    } catch (error) {
      console.error("[pdf-gt] postMessage failed:", error);
    }
  };

  function ensureRoot() {
    if (root && document.documentElement.contains(root)) return root;
    root = el("div");
    root.id = "pdfgt-root";
    root.classList.add("pdfgt-hidden");
    document.documentElement.appendChild(root);

    root.addEventListener("mousedown", event => {
      event.stopPropagation();
      clearTimeout(hideTimer);
    });
    root.addEventListener("click", event => {
      const button = event.target.closest("[data-pdfgt-action]");
      if (!button) return;
      handleAction(button.dataset.pdfgtAction);
    });
    return root;
  }

  function hideBubble() {
    if (!root) return;
    root.classList.add("pdfgt-hidden");
    root.replaceChildren();
    currentPayload = null;
  }

  // Anchor the bubble under (or above) the selection rect, kept inside viewport.
  function place(rect) {
    const box = root.getBoundingClientRect();
    const viewW = window.innerWidth || document.documentElement.clientWidth;
    const viewH = window.innerHeight || document.documentElement.clientHeight;
    let left = rect.x;
    let top = rect.y + rect.h + GAP;
    if (top + box.height > viewH - GAP) top = Math.max(GAP, rect.y - box.height - GAP);
    if (top < GAP) top = GAP;
    left = Math.min(Math.max(GAP, left), Math.max(GAP, viewW - box.width - GAP));
    root.style.left = `${Math.round(left)}px`;
    root.style.top = `${Math.round(top)}px`;
  }

  function render(payload) {
    const card = el("div", "pdfgt-card");

    if (payload.loading) {
      const loading = el("div", "pdfgt-loading");
      loading.appendChild(el("div", "pdfgt-spinner"));
      loading.appendChild(el("span", null, payload.text || ""));
      card.appendChild(loading);
      return card;
    }

    if (payload.error) {
      card.appendChild(el("div", "pdfgt-error", payload.error));
    } else {
      const head = el("div", "pdfgt-head");
      head.appendChild(el("span", "pdfgt-src", payload.sourceText || payload.text || ""));
      if (payload.sourceRoman) head.appendChild(el("span", "pdfgt-roman", payload.sourceRoman));
      card.appendChild(head);

      const translation = el("div", "pdfgt-tr");
      translation.appendChild(el("span", "pdfgt-tr-text", payload.translated || ""));
      if (payload.targetRoman) translation.appendChild(el("span", "pdfgt-tr-roman", payload.targetRoman));
      card.appendChild(translation);

      if (Array.isArray(payload.dictionary) && payload.dictionary.length) {
        const section = el("div", "pdfgt-section");
        section.appendChild(el("div", "pdfgt-section-title", "dictionary"));
        for (const entry of payload.dictionary.slice(0, 4)) {
          const row = el("div", "pdfgt-row");
          if (entry.pos) row.appendChild(el("span", "pdfgt-pos", entry.pos));
          row.appendChild(el("span", "pdfgt-means", (entry.means || []).join("、")));
          section.appendChild(row);
        }
        card.appendChild(section);
      }

      if (Array.isArray(payload.definitions) && payload.definitions.length) {
        const section = el("div", "pdfgt-section");
        section.appendChild(el("div", "pdfgt-section-title", "definition"));
        for (const entry of payload.definitions.slice(0, 2)) {
          const row = el("div", "pdfgt-row");
          if (entry.pos) row.appendChild(el("span", "pdfgt-pos", entry.pos));
          const defs = el("div", "pdfgt-defs");
          for (const definition of (entry.definitions || []).slice(0, 3)) {
            defs.appendChild(el("span", "pdfgt-def", definition));
          }
          row.appendChild(defs);
          section.appendChild(row);
        }
        card.appendChild(section);
      }
    }

    const foot = el("div", "pdfgt-foot");
    const copy = el("button", "pdfgt-btn", "複製");
    copy.dataset.pdfgtAction = "copy";
    const open = el("button", "pdfgt-btn", "Google 翻譯");
    open.dataset.pdfgtAction = "open";
    foot.appendChild(copy);
    foot.appendChild(open);
    foot.appendChild(el("div", "pdfgt-spacer"));
    const close = el("button", "pdfgt-btn pdfgt-close", "✕");
    close.dataset.pdfgtAction = "close";
    foot.appendChild(close);
    card.appendChild(foot);
    return card;
  }

  function show(rect, payload) {
    const container = ensureRoot();
    container.replaceChildren(render(payload));
    container.classList.remove("pdfgt-hidden");
    currentPayload = payload;
    place(rect || { x: 40, y: 40, w: 0, h: 0 });
  }

  function handleAction(action) {
    if (action === "close") {
      hideBubble();
      return;
    }
    if (!currentPayload) return;
    if (action === "copy") {
      const text = currentPayload.translated || currentPayload.sourceText || "";
      const done = () => {
        const button = root.querySelector('[data-pdfgt-action="copy"]');
        if (button) button.textContent = "已複製";
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => {
          const again = root && root.querySelector('[data-pdfgt-action="copy"]');
          if (again) again.textContent = "複製";
        }, 1500);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
      } else {
        fallbackCopy(text, done);
      }
      return;
    }
    if (action === "open") {
      post({
        type: "pdf-open-external",
        text: currentPayload.sourceText || currentPayload.text || ""
      });
    }
  }

  function fallbackCopy(text, done) {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand("copy");
      done();
    } catch (error) {
      console.error("[pdf-gt] copy failed:", error);
    }
    area.remove();
  }

  /* ---------------- selection pipeline ---------------- */

  let timer = null;
  let lastText = "";

  const selectionInsideBubble = selection => {
    if (!root || !selection || selection.rangeCount === 0) return false;
    let node = selection.anchorNode;
    if (node && node.nodeType !== Node.ELEMENT_NODE) node = node.parentElement;
    return !!(node && root.contains(node));
  };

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
      if (!selection || selection.rangeCount === 0) return;
      if (selectionInsideBubble(selection)) return;
      const text = selection.toString().trim();
      if (!text) {
        lastText = "";
        return;
      }
      if (text === lastText || !selectedTextIsInPdfLayer(selection)) return;
      lastText = text;
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      currentText = text;
      post({
        type: "pdf-text-selected",
        text,
        rect: { x: rect.left, y: rect.top, w: rect.width, h: rect.height }
      });
    }, 260);
  };

  document.addEventListener("selectionchange", scheduleSelectionCheck, true);
  document.addEventListener("mouseup", scheduleSelectionCheck, true);
  document.addEventListener("keyup", scheduleSelectionCheck, true);

  document.addEventListener("mousedown", event => {
    if (root && !root.contains(event.target)) hideBubble();
  }, true);
  window.addEventListener("scroll", () => hideBubble(), true);
  window.addEventListener("keydown", event => {
    if (event.key === "Escape") hideBubble();
  }, true);

  window.addEventListener("message", event => {
    if (event.source !== window.parent) return;
    const data = event.data;
    if (!data || data.source !== SOURCE || data.nonce !== CONFIG.nonce) return;
    if (data.type === "pdf-translate-pending") {
      show(data.rect, { loading: true, text: data.text || currentText });
    } else if (data.type === "pdf-translate-result") {
      show(data.rect, data.payload || {});
    } else if (data.type === "pdf-translate-error") {
      show(data.rect, { error: data.message || "翻譯失敗。", sourceText: data.text, text: data.text });
    }
  });
})();
