/* Auto Login — toolbar popup. */
(() => {
  "use strict";

  const patternToRegex = (pattern) => {
    const escaped = String(pattern)
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*");
    return new RegExp(`^${escaped}$`, "i");
  };

  const findMatchingEntry = (entries, url) =>
    (Array.isArray(entries) ? entries : []).find(
      (entry) => entry && entry.urlPattern && patternToRegex(entry.urlPattern).test(url)
    );

  const statusEl = document.getElementById("status");
  const enabledEl = document.getElementById("enabled");

  const render = (enabled, entries, url) => {
    if (!/^https?:/i.test(url || "")) {
      statusEl.textContent = "This page is not a website.";
      return;
    }
    if (!enabled) {
      statusEl.textContent = "Auto-login is currently off.";
      return;
    }
    const match = findMatchingEntry(entries, url);
    statusEl.textContent = match
      ? `Rule matches this page: ${match.urlPattern}`
      : "No rule matches this page.";
  };

  const init = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const { enabled, entries } = await chrome.storage.local.get({
      enabled: true,
      entries: [],
    });

    enabledEl.checked = enabled !== false;
    render(enabledEl.checked, entries, tab && tab.url);

    enabledEl.addEventListener("change", async () => {
      await chrome.storage.local.set({ enabled: enabledEl.checked });
      render(enabledEl.checked, entries, tab && tab.url);
    });
  };

  document.getElementById("openOptions").addEventListener("click", () =>
    chrome.runtime.openOptionsPage()
  );

  void init();
})();
