const MODES = ["bubble", "plugin", "window", "off"];
const language = document.getElementById("language");
const modeInputs = Array.from(document.querySelectorAll('input[name="mode"]'));

function resolveMode(stored) {
  if (MODES.includes(stored.mode)) return stored.mode;
  // Legacy build: unticked "auto popup" meant "leave the page alone".
  return stored.autoEnabled === false ? "plugin" : "bubble";
}

async function loadSettings() {
  const settings = await chrome.storage.sync.get({
    mode: "bubble",
    targetLanguage: "zh-TW",
    autoEnabled: true
  });
  const mode = resolveMode(settings);
  for (const input of modeInputs) input.checked = input.value === mode;
  language.value = settings.targetLanguage;
}

function saveMode(mode) {
  // autoEnabled is kept in sync so old stored values stay meaningful.
  chrome.storage.sync.set({ mode, autoEnabled: mode !== "off" });
}

for (const input of modeInputs) {
  input.addEventListener("change", () => {
    if (input.checked) saveMode(input.value);
  });
}

language.addEventListener("change", () => {
  chrome.storage.sync.set({ targetLanguage: language.value });
});

loadSettings();
