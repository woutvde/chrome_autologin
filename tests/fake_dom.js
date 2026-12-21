class FakeEvent {
  constructor(type, options = {}) {
    this.type = type;
    this.bubbles = Boolean(options.bubbles);
    this.key = options.key;
    this.target = null;
  }
}

class FakeEventTarget {
  constructor() {
    this.listeners = new Map();
  }

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
  }

  removeEventListener(type, listener) {
    if (this.listeners.has(type)) this.listeners.get(type).delete(listener);
  }

  dispatchEvent(event) {
    if (!event.target) event.target = this;
    const listeners = this.listeners.get(event.type);
    if (listeners) {
      for (const listener of Array.from(listeners)) listener.call(this, event);
    }
    return true;
  }

  listenerCount(type) {
    return this.listeners.has(type) ? this.listeners.get(type).size : 0;
  }
}

class FakeElement extends FakeEventTarget {
  constructor(tagName = "div") {
    super();
    this.tagName = tagName.toLowerCase();
    this.children = [];
    this.parentNode = null;
    this.className = "";
    this.id = "";
    this.type = "";
    this.value = "";
    this.textContent = "";
    this.placeholder = "";
    this.checked = false;
    this.disabled = false;
    this.readOnly = false;
    this.hidden = false;
    this.isConnected = true;
    this.style = {};
    this.attributes = {};
    this.selectorResults = {};
    this.clickCount = 0;
    this.computedStyle = { display: "block", visibility: "visible", opacity: "1" };
  }

  append(...children) {
    for (const child of children) this.appendChild(child);
  }

  appendChild(child) {
    child.parentNode = this;
    child.isConnected = true;
    this.children.push(child);
    return child;
  }

  remove() {
    if (!this.parentNode) return;
    const index = this.parentNode.children.indexOf(this);
    if (index >= 0) this.parentNode.children.splice(index, 1);
    this.parentNode = null;
    this.isConnected = false;
  }

  get lastElementChild() {
    return this.children[this.children.length - 1] || null;
  }

  get valueAsNumber() {
    return this.value === "" ? Number.NaN : Number(this.value);
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  getBoundingClientRect() {
    return { width: 100, height: 20 };
  }

  matches(selector) {
    return selector.startsWith(".") && this.className.split(/\s+/).includes(selector.slice(1));
  }

  querySelectorAll(selector) {
    if (Object.prototype.hasOwnProperty.call(this.selectorResults, selector)) {
      return this.selectorResults[selector];
    }
    const matches = [];
    for (const child of this.children) {
      if (child.matches(selector)) matches.push(child);
      matches.push(...child.querySelectorAll(selector));
    }
    return matches;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  attachShadow() {
    this.shadowRoot = new FakeElement("shadow-root");
    return this.shadowRoot;
  }

  click() {
    if (this.disabled) return;
    this.clickCount += 1;
    this.dispatchEvent(new FakeEvent("click"));
  }

  focus() {
    this.focused = true;
  }
}

class FakeInput extends FakeElement {
  constructor() {
    super("input");
  }
}

class FakeDocument extends FakeElement {
  constructor() {
    super("document");
    this.documentElement = new FakeElement("html");
    this.body = new FakeElement("body");
    this.documentElement.appendChild(this.body);
    this.appendChild(this.documentElement);
    this.elements = {};
  }

  createElement(tagName) {
    return tagName.toLowerCase() === "input" ? new FakeInput() : new FakeElement(tagName);
  }

  getElementById(id) {
    return this.elements[id] || null;
  }

  registerElement(id, element = new FakeElement()) {
    element.id = id;
    this.elements[id] = element;
    return element;
  }
}

module.exports = { FakeEvent, FakeElement, FakeInput, FakeDocument };
