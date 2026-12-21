/* Auto Login — options page. */
(() => {
  "use strict";

  const entriesEl = document.getElementById("entries");
  const emptyHintEl = document.getElementById("emptyHint");
  const enabledEl = document.getElementById("enabled");
  const delayEl = document.getElementById("delaySeconds");
  const showPasswordsEl = document.getElementById("showPasswords");
  const statusEl = document.getElementById("status");

  const makeInput = (className, type, value, placeholder) => {
    const input = document.createElement("input");
    input.className = className;
    input.type = type;
    input.value = value || "";
    if (placeholder) input.placeholder = placeholder;
    input.spellcheck = false;
    input.setAttribute("autocomplete", "off");
    return input;
  };

  const makeField = (labelText, input) => {
    const field = document.createElement("div");
    field.className = "field";
    const label = document.createElement("label");
    label.textContent = labelText;
    field.append(label, input);
    return field;
  };

  const createRow = (entry = { urlPattern: "", username: "", password: "" }) => {
    const row = document.createElement("div");
    row.className = "entry";

    const url = makeInput("entry-url", "text", entry.urlPattern, "https://example.com/login*");
    const user = makeInput("entry-user", "text", entry.username, "username or email");
    const pass = makeInput(
      "entry-pass",
      showPasswordsEl.checked ? "text" : "password",
      entry.password,
      "password"
    );
    pass.setAttribute("autocomplete", "new-password");

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn danger";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => {
      row.remove();
      refreshEmptyHint();
    });

    const actions = document.createElement("div");
    actions.className = "entry-actions";
    actions.append(removeBtn);

    row.append(
      makeField("Site URL pattern", url),
      makeField("Username / email", user),
      makeField("Password", pass),
      actions
    );
    return row;
  };

  const refreshEmptyHint = () => {
    emptyHintEl.hidden = entriesEl.children.length > 0;
  };

  const addRow = (entry) => {
    entriesEl.append(createRow(entry));
    refreshEmptyHint();
  };

  const flash = (message) => {
    statusEl.textContent = message;
    clearTimeout(flash.timerId);
    flash.timerId = setTimeout(() => (statusEl.textContent = ""), 2500);
  };

  const save = async () => {
    const entries = Array.from(entriesEl.querySelectorAll(".entry"))
      .map((row) => ({
        urlPattern: row.querySelector(".entry-url").value.trim(),
        username: row.querySelector(".entry-user").value,
        password: row.querySelector(".entry-pass").value,
      }))
      .filter((entry) => entry.urlPattern); // rows without a pattern are dropped

    const parsedDelay = delayEl.valueAsNumber;
    const delaySeconds = Number.isFinite(parsedDelay)
      ? Math.max(0, Math.min(120, Math.floor(parsedDelay)))
      : 5;
    delayEl.value = String(delaySeconds);

    await chrome.storage.local.set({ enabled: enabledEl.checked, delaySeconds, entries });
    flash("Saved ✓");
  };

  const load = async () => {
    const { enabled, delaySeconds, entries } = await chrome.storage.local.get({
      enabled: true,
      delaySeconds: 5,
      entries: [],
    });
    enabledEl.checked = enabled !== false;
    delayEl.value = String(delaySeconds);
    entries.forEach(addRow);
    if (entries.length === 0) addRow(); // start with one empty row
    refreshEmptyHint();
  };

  document.getElementById("addEntry").addEventListener("click", () => {
    addRow();
    entriesEl.lastElementChild.querySelector(".entry-url").focus();
  });
  document.getElementById("save").addEventListener("click", () => void save());
  showPasswordsEl.addEventListener("change", () => {
    const type = showPasswordsEl.checked ? "text" : "password";
    entriesEl.querySelectorAll(".entry-pass").forEach((input) => (input.type = type));
  });
  delayEl.addEventListener("keydown", (event) => {
    if (event.key === "Enter") void save();
  });

  void load();
})();
