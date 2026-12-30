const MODES = ["bubble", "plugin", "window", "off"];
const DEFAULT_MODE = "plugin"; // let the Google Translate extension's own bubble do its job
const language = document.getElementById("language");
const modeInputs = Array.from(document.querySelectorAll('input[name="mode"]'));
const pluginHint = document.getElementById("plugin-hint");

function resolveMode(stored) {
  // An explicit choice always wins; legacy builds only had "autoEnabled" and
  // must not silently re-enable a second bubble after upgrading.
  return MODES.includes(stored.mode) ? stored.mode : DEFAULT_MODE;
}

async function loadSettings() {
  const settings = await chrome.storage.sync.get({
    mode: DEFAULT_MODE,
    targetLanguage: "zh-TW",
    autoEnabled: true
  });
  const mode = resolveMode(settings);
  for (const input of modeInputs) input.checked = input.value === mode;
  language.value = settings.targetLanguage;
  if (pluginHint) pluginHint.hidden = mode !== "plugin";
}

function saveMode(mode) {
  // autoEnabled is kept in sync so old stored values stay meaningful.
  chrome.storage.sync.set({ mode, autoEnabled: mode !== "off" });
  if (pluginHint) pluginHint.hidden = mode !== "plugin";
}

for (const input of modeInputs) {
  input.addEventListener("change", () => {
    if (input.checked) saveMode(input.value);
  });
}

// Extension popups cannot open links themselves; hand the URL to a new tab.
const installLink = document.getElementById("install-gt");
if (installLink) {
  installLink.addEventListener("click", event => {
    event.preventDefault();
    chrome.tabs.create({ url: installLink.href });
  });
}

language.addEventListener("change", () => {
  chrome.storage.sync.set({ targetLanguage: language.value });
});

loadSettings();
