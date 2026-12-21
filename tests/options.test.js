const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { FakeDocument } = require("./fake_dom");

const source = fs.readFileSync(path.join(__dirname, "..", "options.js"), "utf8");
const bootstrap = "  void load();\n})();";
const exposure = "  globalThis.__test = { createRow, save };\n})();";

function loadOptions() {
  const document = new FakeDocument();
  const elements = {};
  for (const id of [
    "entries",
    "emptyHint",
    "enabled",
    "delaySeconds",
    "showPasswords",
    "status",
    "addEntry",
    "save",
  ]) {
    elements[id] = document.registerElement(id);
  }
  elements.enabled.checked = true;
  elements.delaySeconds.value = "5";
  const writes = [];
  const context = {
    document,
    chrome: {
      storage: {
        local: {
          set: async (value) => writes.push(value),
          get: async () => ({}),
        },
      },
    },
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
  const instrumented = source.replace(bootstrap, exposure);
  assert.notEqual(instrumented, source);
  vm.createContext(context);
  vm.runInContext(instrumented, context);
  return { api: context.__test, elements, writes };
}

async function saveWithDelay(value) {
  const { api, elements, writes } = loadOptions();
  elements.entries.append(
    api.createRow({
      urlPattern: "https://example.com/login*",
      username: "user",
      password: "secret",
    })
  );
  elements.delaySeconds.value = value;
  await api.save();
  return writes[0];
}

test("saving preserves a zero-second delay", async () => {
  const saved = await saveWithDelay("0");
  assert.equal(saved.delaySeconds, 0);
});

test("saving respects number input exponential notation", async () => {
  const saved = await saveWithDelay("1e2");
  assert.equal(saved.delaySeconds, 100);
});

test("new credential rows respect the show-passwords toggle", () => {
  const { api, elements } = loadOptions();
  elements.showPasswords.checked = true;

  const row = api.createRow({ urlPattern: "", username: "", password: "secret" });

  assert.equal(row.querySelector(".entry-pass").type, "text");
});
