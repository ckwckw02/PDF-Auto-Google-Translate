const enabled = document.getElementById("enabled");
const language = document.getElementById("language");

async function loadSettings() {
  const settings = await chrome.storage.sync.get({
    autoEnabled: true,
    targetLanguage: "zh-TW"
  });
  enabled.checked = settings.autoEnabled;
  language.value = settings.targetLanguage;
}

enabled.addEventListener("change", () => {
  chrome.storage.sync.set({ autoEnabled: enabled.checked });
});

language.addEventListener("change", () => {
  chrome.storage.sync.set({ targetLanguage: language.value });
});

loadSettings();
