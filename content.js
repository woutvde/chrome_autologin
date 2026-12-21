/**
 * Auto Login — content script.
 *
 * On pages whose URL matches a configured pattern, waits for a visible login
 * form (heuristic: a visible <input type="password">), fills in the saved
 * credentials, shows a cancelable countdown, then submits the form.
 *
 * Runs in all frames so login forms embedded in iframes are handled too.
 */
(() => {
  "use strict";

  if (window.__autoLoginContentLoaded) return;
  window.__autoLoginContentLoaded = true;

  const POLL_INTERVAL_MS = 500;
  const POLL_TIMEOUT_MS = 10000; // keep watching for late-rendered (SPA) forms
  const OVERLAY_HOST_ID = "auto-login-overlay-host";
  const MAX_ATTEMPTS_PER_TAB = 3; // auto-submit cap per tab session, per origin

  /* ------------------------------------------------------------------ */
  /* Settings helpers                                                    */
  /* ------------------------------------------------------------------ */

  /** "https://example.com/login*" -> anchored regex where * matches anything. */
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

  /* ------------------------------------------------------------------ */
  /* DOM helpers                                                         */
  /* ------------------------------------------------------------------ */

  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
  };

  const findVisiblePasswordInput = () =>
    Array.from(document.querySelectorAll('input[type="password"]')).find(isVisible) || null;

  const findUsernameInput = (passwordInput) => {
    const scope = passwordInput.form || document;
    const selectors = [
      'input[type="email"]',
      'input[name*="user" i]',
      'input[name*="email" i]',
      'input[name*="login" i]',
      'input[name*="account" i]',
      'input[id*="user" i]',
      'input[id*="email" i]',
      'input[id*="login" i]',
      'input[placeholder*="user" i]',
      'input[placeholder*="email" i]',
      'input[type="text"]',
      "input:not([type])",
    ];
    for (const selector of selectors) {
      for (const input of scope.querySelectorAll(selector)) {
        if (input !== passwordInput && isVisible(input) && !input.disabled && !input.readOnly) {
          return input;
        }
      }
    }
    return null;
  };

  /** Set a value in a way that React/Vue/Angular bindings pick up. */
  const setInputValue = (input, value) => {
    const proto =
      input instanceof HTMLInputElement ? HTMLInputElement.prototype : Object.getPrototypeOf(input);
    const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    if (descriptor && descriptor.set) descriptor.set.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };

  const findSubmitControl = (form) => {
    const controls = Array.from(
      form.querySelectorAll('button, input[type="submit"], input[type="button"]')
    ).filter((el) => !el.disabled);
    const submit = controls.find((el) => (el.type || "").toLowerCase() === "submit");
    if (submit) return submit;
    return (
      controls.find((el) =>
        /log\s?in|sign\s?in|submit|continue|anmelden|connexion|inloggen/i.test(
          (el.textContent || el.value || "").trim()
        )
      ) || null
    );
  };

  /**
   * Submit via the form when there is one; otherwise click a login-style
   * button (some sites build their login UI from plain divs + a JS-driven
   * button, with no <form> element at all).
   */
  const submitLoginForm = (form, fallbackControl) => {
    const control = form ? findSubmitControl(form) : fallbackControl;
    try {
      if (control && typeof control.click === "function") {
        control.click();
        return;
      }
      if (form && typeof form.requestSubmit === "function") {
        form.requestSubmit();
        return;
      }
    } catch {
      /* fall through to the plainest option */
    }
    if (form) form.submit();
  };

  /** Login-style button anywhere on the page, for sites without a <form>. */
  const findGlobalSubmitControl = () => {
    const controls = Array.from(
      document.querySelectorAll(
        'button, input[type="submit"], input[type="button"], a[role="button"]'
      )
    ).filter((el) => !el.disabled);
    const label = (el) => (el.textContent || el.value || "").trim();
    return (
      controls.find(
        (el) =>
          isVisible(el) &&
          /log\s?in|sign\s?in|submit|continue|anmelden|connexion|inloggen/i.test(label(el))
      ) ||
      controls.find((el) => isVisible(el) && (el.type || "").toLowerCase() === "submit") ||
      null
    );
  };

  const getAttemptCount = () => {
    try {
      return parseInt(sessionStorage.getItem(`auto-login:attempts:${location.origin}`), 10) || 0;
    } catch {
      return 0;
    }
  };

  const recordAttempt = () => {
    try {
      sessionStorage.setItem(
        `auto-login:attempts:${location.origin}`,
        String(getAttemptCount() + 1)
      );
    } catch {
      /* storage may be unavailable; loop protection is then simply off */
    }
  };

  /* ------------------------------------------------------------------ */
  /* Countdown overlay (shadow DOM so page CSS cannot break it)          */
  /* ------------------------------------------------------------------ */

  const showOverlay = ({ hostname, totalSeconds, onLoginNow, onCancel }) => {
    const hostEl = document.createElement("div");
    hostEl.id = OVERLAY_HOST_ID;
    const shadow = hostEl.attachShadow({ mode: "open" });

    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        .card {
          position: fixed;
          right: 16px;
          bottom: 16px;
          z-index: 2147483647;
          width: 300px;
          padding: 14px 16px 16px;
          border-radius: 12px;
          background: #1f2430;
          color: #e8eaf0;
          border: 1px solid rgba(255, 255, 255, 0.08);
          box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35);
          font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
          font-size: 13px;
          line-height: 1.45;
        }
        .title { font-weight: 600; color: #fff; margin-bottom: 4px; }
        .host { color: #aab6d4; word-break: break-all; }
        .count { color: #7aa2ff; font-variant-numeric: tabular-nums; }
        .bar {
          height: 4px;
          border-radius: 2px;
          background: rgba(255, 255, 255, 0.12);
          margin-top: 10px;
          overflow: hidden;
        }
        .fill { width: 100%; height: 100%; background: #4c6fff; border-radius: 2px; }
        .actions { display: flex; gap: 8px; margin-top: 12px; }
        button {
          cursor: pointer;
          flex: 1;
          border-radius: 8px;
          border: 1px solid rgba(255, 255, 255, 0.14);
          padding: 6px 10px;
          font-size: 12.5px;
          font-family: inherit;
          background: rgba(255, 255, 255, 0.06);
          color: #e8eaf0;
        }
        button.now { background: #4c6fff; border-color: #4c6fff; color: #fff; }
        button:hover { filter: brightness(1.12); }
      </style>
      <div class="card" role="dialog" aria-live="polite">
        <div class="title">Auto Login</div>
        <div class="message">
          Signing in to <span class="host"></span> in <b class="count"></b>s…
        </div>
        <div class="bar"><div class="fill"></div></div>
        <div class="actions">
          <button class="now" type="button">Log in now</button>
          <button class="cancel" type="button">Cancel</button>
        </div>
      </div>
    `;

    shadow.querySelector(".host").textContent = hostname;
    const countEl = shadow.querySelector(".count");
    const fillEl = shadow.querySelector(".fill");
    countEl.textContent = String(totalSeconds);

    (document.documentElement || document.body).appendChild(hostEl);

    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      hostEl.remove();
    };

    shadow.querySelector(".now").addEventListener("click", () => !closed && onLoginNow());
    shadow.querySelector(".cancel").addEventListener("click", () => !closed && onCancel());

    requestAnimationFrame(() => {
      fillEl.style.transition = `width ${totalSeconds}s linear`;
      fillEl.style.width = "0%";
    });

    return { close, setSecondsLeft: (s) => (countEl.textContent = String(s)) };
  };

  /* ------------------------------------------------------------------ */
  /* Auto-login sequence                                                 */
  /* ------------------------------------------------------------------ */

  const runAutoLogin = (entry, passwordInput, delaySeconds) => {
    console.info("[Auto Login] Matched rule:", entry.urlPattern);

    const usernameInput = findUsernameInput(passwordInput);
    if (usernameInput && entry.username) setInputValue(usernameInput, entry.username);
    if (entry.password) setInputValue(passwordInput, entry.password);

    // Cap auto-submits per tab session so a failed login can't put us into an
    // infinite reload/submit loop. Past the cap we still fill the fields, but
    // leave submitting to the user.
    if (getAttemptCount() >= MAX_ATTEMPTS_PER_TAB) {
      console.info(
        "[Auto Login] Auto-submit limit reached for this tab — filled the fields only. Open a new tab to re-enable auto-submit."
      );
      return true;
    }

    const form = passwordInput.form || null;
    const fallbackControl = form ? null : findGlobalSubmitControl();
    if (!form && !fallbackControl) {
      console.warn(
        "[Auto Login] Login page detected, but neither a <form> nor a submit button was found; cannot submit."
      );
      return true;
    }

    let finished = false;
    let timerId = null;
    const requested = Number(delaySeconds);
    const totalSeconds = Number.isFinite(requested)
      ? Math.max(0, Math.min(120, Math.floor(requested)))
      : 5;

    const submitNow = () => {
      recordAttempt();
      console.info("[Auto Login] Submitting login form");
      submitLoginForm(form, fallbackControl);
    };

    if (totalSeconds === 0) {
      submitNow();
      return true;
    }

    let remaining = totalSeconds;
    const overlay = showOverlay({
      hostname: location.hostname,
      totalSeconds,
      onLoginNow: () => finish(true),
      onCancel: () => finish(false),
    });

    const finish = (submit) => {
      if (finished) return;
      finished = true;
      clearInterval(timerId);
      stopGuardListeners();
      overlay.close();
      if (submit) submitNow();
    };

    const tick = () => {
      if (finished) return;
      remaining -= 1;
      if (remaining <= 0) finish(true);
      else overlay.setSecondsLeft(remaining);
    };
    timerId = setInterval(tick, 1000);

    // If the user starts interacting with the form themselves, stand down.
    const guardEls = [form, usernameInput, passwordInput, fallbackControl].filter(Boolean);
    const cancelOnInteraction = () => finish(false);
    const onEscape = (event) => {
      if (event.key === "Escape") finish(false);
    };
    guardEls.forEach((el) => {
      el.addEventListener("pointerdown", cancelOnInteraction, true);
      el.addEventListener("keydown", cancelOnInteraction, true);
    });
    document.addEventListener("keydown", onEscape, true);

    const stopGuardListeners = () => {
      guardEls.forEach((el) => {
        el.removeEventListener("pointerdown", cancelOnInteraction, true);
        el.removeEventListener("keydown", cancelOnInteraction, true);
      });
      document.removeEventListener("keydown", onEscape, true);
    };

    return true;
  };

  /* ------------------------------------------------------------------ */
  /* Poll for a login form (handles SPA pages that render late)          */
  /* ------------------------------------------------------------------ */

  const pollForLoginForm = async () => {
    const startedAt = Date.now();
    for (;;) {
      let settings;
      try {
        settings = await chrome.storage.local.get({
          enabled: true,
          delaySeconds: 5,
          entries: [],
        });
      } catch {
        return; // storage unavailable — give up quietly
      }

      if (settings.enabled === false) return;

      const entry = findMatchingEntry(settings.entries, location.href);
      if (entry && entry.password) {
        const passwordInput = findVisiblePasswordInput();
        if (passwordInput) {
          runAutoLogin(entry, passwordInput, settings.delaySeconds);
          return;
        }
      }

      if (Date.now() - startedAt > POLL_TIMEOUT_MS) return;
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }
  };

  pollForLoginForm();
})();
