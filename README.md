# Auto Login — Chrome extension

A Chrome (Manifest V3) extension that automatically signs you in to websites you
configure. When a login page is detected on a configured URL, it fills in the
saved credentials and submits the form after a short (default: 5 second)
countdown that you can cancel.

## Features

- **Per-site rules** — add any number of sites in the settings page, each with
  its own URL pattern, username and password.
- **Login page detection** — a page counts as a login page when it shows a
  visible `<input type="password">`. Also works for login forms inside iframes
  and for single-page apps that render the form after load.
- **Cancelable countdown** — a small overlay counts down (default 5s) before
  submitting, with **Log in now** and **Cancel** buttons. Pressing `Esc` or
  clicking/typing into the form cancels the automatic login.
- **Toolbar popup** — shows whether the current page matches a rule and lets
  you toggle auto-login on/off.
- **Loop protection** — at most 3 automatic attempts per tab session per site,
  so a failed login can't cause an endless reload/submit loop. Past the cap the
  fields are still filled, but submitting is left to you (open a new tab to
  reset the counter).

## Install (Load unpacked)

1. Open `chrome://extensions` in Chrome (or Edge/Brave: `edge://extensions`, etc.).
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select this folder.
4. Click the extension's puzzle-piece icon and pin **Auto Login** to the toolbar.

## Configure

1. Right-click the toolbar icon → **Options** (or open the popup → **Open settings**).
2. Add a site:
   - **Site URL pattern** — where the rule applies, `*` is a wildcard:
     - `https://example.com/login*` — the login page and anything below it
     - `*://example.com/*` — any page on example.com (http and https)
     - `https://*.example.com/login` — login pages on subdomains
   - **Username / email** — filled into the username/email/text field
   - **Password** — filled into the password field
3. Click **Save settings**.
4. Open the site's login page — the credentials are filled in and the form is
   submitted after the countdown.

The delay is adjustable in the settings (0–120 seconds, default 5).

## How it works

- The content script runs on every http(s) page (including iframes) but does
  nothing unless the current URL matches one of your patterns **and** a visible
  password field is present.
- Fields are located heuristically: the password field by its type, the
  username field by type/name/id/placeholder (`email`, `user`, `login`, …).
  Values are set through the native value setter with `input`/`change` events
  so React/Vue/Angular forms pick them up.
- Submission clicks the form's submit button when found (matching `type=submit`
  or common label text), falling back to `form.requestSubmit()` / `form.submit()`.
  On sites that build their login UI without a `<form>` element (plain inputs
  plus a JS-driven button), a login-style button on the page is clicked instead.

## Permissions

- `storage` — saves your settings and credentials locally in the browser profile.
- `tabs` — lets the popup show whether the current tab matches a rule.
- Content scripts on all http(s) pages — the extension can't know your login
  URLs in advance, so it injects a small script everywhere and checks your
  configured patterns before doing anything. Nothing is sent anywhere; there
  are no remote calls.

## Security notes

- Credentials are stored **in plain text** in `chrome.storage.local`, scoped to
  this browser profile. Anyone with access to your OS user account can read
  them via the options page or DevTools. Use a dedicated browser profile if
  that is a concern.
- The extension never transmits your credentials anywhere; they are only placed
  into the login form of the matching site.

## Project structure

```
manifest.json        Extension manifest (MV3)
content.js           Login detection, credential fill, countdown + submit
options.html/js      Settings page (rules, credentials, delay, on/off)
popup.html/js        Toolbar popup (status + master toggle)
styles.css           Shared styles for options page and popup
tools/make_icons.py  Regenerates icons/ (pure stdlib Python)
icons/               Generated PNG icons
tests/               Dependency-free JavaScript and Python regression tests
```

## Tests

Run the JavaScript behavior tests and the markup/asset tests with:

```sh
node --test tests/*.test.js
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test_*.py'
```

There is no build step. To try the extension, load this directory as an unpacked
extension as described above.

## Limitations

- Two-step logins (email page → password page) work only if the second step
  shows a password field; the username field is then left untouched.
- Pages with neither a password input nor a login-style button (e.g. fully
  custom widgets) are not detected.
- Captchas or 2FA prompts still require manual action — the countdown can be
  cancelled while you complete them.
