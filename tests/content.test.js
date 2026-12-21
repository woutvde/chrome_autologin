const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { FakeEvent, FakeElement, FakeInput, FakeDocument } = require("./fake_dom");

const source = fs.readFileSync(path.join(__dirname, "..", "content.js"), "utf8");
const bootstrap = "  pollForLoginForm();\n})();";
const exposure =
  "  globalThis.__test = { findSubmitControl, runAutoLogin };\n})();";

function loadContent(document = new FakeDocument()) {
  const intervals = new Map();
  let nextIntervalId = 1;
  const storage = new Map();
  const window = {
    getComputedStyle: (element) => element.computedStyle,
  };
  const context = {
    window,
    document,
    location: {
      origin: "https://example.com",
      hostname: "example.com",
      href: "https://example.com/login",
    },
    sessionStorage: {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => storage.set(key, value),
    },
    chrome: { storage: { local: { get: async () => ({}) } } },
    HTMLInputElement: FakeInput,
    Event: FakeEvent,
    requestAnimationFrame: () => {},
    setInterval: (callback) => {
      const id = nextIntervalId++;
      intervals.set(id, callback);
      return id;
    },
    clearInterval: (id) => intervals.delete(id),
    setTimeout: () => 1,
    clearTimeout: () => {},
    console: { info: () => {}, warn: () => {} },
  };

  document.createElement = (tagName) => {
    const host = new FakeElement(tagName);
    host.attachShadow = () => {
      const shadow = new FakeElement("shadow-root");
      for (const className of ["host", "count", "fill", "now", "cancel"]) {
        const element = new FakeElement(
          className === "now" || className === "cancel" ? "button" : "div"
        );
        element.className = className;
        shadow.appendChild(element);
      }
      host.shadowRoot = shadow;
      return shadow;
    };
    return host;
  };

  const instrumented = source.replace(bootstrap, exposure);
  assert.notEqual(instrumented, source);
  vm.createContext(context);
  vm.runInContext(instrumented, context);
  return { api: context.__test, intervals, storage };
}

for (const label of ["Log in", "Sign in"]) {
  test(`zero-delay login clicks a no-form ${label} button`, () => {
    const document = new FakeDocument();
    const button = new FakeElement("button");
    button.type = "button";
    button.textContent = label;
    document.selectorResults[
      'button, input[type="submit"], input[type="button"], a[role="button"]'
    ] = [button];
    const password = new FakeInput();
    password.type = "password";
    const { api } = loadContent(document);

    api.runAutoLogin(
      { urlPattern: "https://example.com/*", username: "", password: "secret" },
      password,
      0
    );

    assert.equal(button.clickCount, 1);
    assert.equal(password.value, "secret");
  });
}

test("zero-delay login skips disabled no-form controls", () => {
  const document = new FakeDocument();
  const disabled = new FakeElement("button");
  disabled.type = "button";
  disabled.textContent = "Log in";
  disabled.disabled = true;
  const enabled = new FakeElement("button");
  enabled.type = "button";
  enabled.textContent = "Sign in";
  document.selectorResults[
    'button, input[type="submit"], input[type="button"], a[role="button"]'
  ] = [disabled, enabled];
  const password = new FakeInput();
  password.type = "password";
  const { api } = loadContent(document);

  api.runAutoLogin(
    { urlPattern: "https://example.com/*", username: "", password: "secret" },
    password,
    0
  );

  assert.equal(disabled.clickCount, 0);
  assert.equal(enabled.clickCount, 1);
});

test("disabled submit controls do not hide an enabled fallback", () => {
  const form = new FakeElement("form");
  const disabled = new FakeElement("button");
  disabled.type = "submit";
  disabled.disabled = true;
  const fallback = new FakeElement("button");
  fallback.type = "button";
  fallback.textContent = "Log in";
  form.selectorResults['button, input[type="submit"], input[type="button"]'] = [
    disabled,
    fallback,
  ];
  const { api } = loadContent();

  assert.equal(api.findSubmitControl(form), fallback);
});

test("interacting with the form cancels the pending automatic submission", () => {
  const document = new FakeDocument();
  const form = new FakeElement("form");
  let submissions = 0;
  form.requestSubmit = () => {
    submissions += 1;
  };
  const password = new FakeInput();
  password.type = "password";
  password.form = form;
  const { api, intervals } = loadContent(document);

  api.runAutoLogin(
    { urlPattern: "https://example.com/*", username: "", password: "secret" },
    password,
    2
  );
  form.dispatchEvent(new FakeEvent("pointerdown"));
  for (let tick = 0; tick < 2; tick += 1) {
    for (const callback of Array.from(intervals.values())) callback();
  }

  assert.equal(submissions, 0);
  assert.equal(intervals.size, 0);
});

test("interacting with an external form-associated input cancels submission", () => {
  const document = new FakeDocument();
  const form = new FakeElement("form");
  let submissions = 0;
  form.requestSubmit = () => {
    submissions += 1;
  };
  const password = new FakeInput();
  password.type = "password";
  password.form = form;
  const { api, intervals } = loadContent(document);

  api.runAutoLogin(
    { urlPattern: "https://example.com/*", username: "", password: "secret" },
    password,
    2
  );
  password.dispatchEvent(new FakeEvent("pointerdown"));
  for (let tick = 0; tick < 2; tick += 1) {
    for (const callback of Array.from(intervals.values())) callback();
  }

  assert.equal(submissions, 0);
  assert.equal(intervals.size, 0);
});
