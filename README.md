# Nexus TOTP

A local-first browser extension that generates [RFC 6238](https://datatracker.ietf.org/doc/html/rfc6238) TOTP (Time-based One-Time Password) codes and fills them into a login form with a single click — no account, no cloud sync, no telemetry, no network requests. Works in Brave, Chrome, Edge, and Firefox.

It's a from-scratch, standards-based implementation — the same open algorithm used by Microsoft Authenticator, Google Authenticator, Authy, and virtually every 2FA setup that shows you a QR code or a 6-digit refreshing number.

## Why this exists

Picking up your phone every time a site asks for a 2FA code gets old fast — especially for organizations using **Microsoft Entra ID (Azure AD)** with Microsoft Authenticator enforced daily, which was the original motivating case for this project. Microsoft Authenticator's "verification code" method (the 6-digit code that refreshes every 30 seconds) is just standard TOTP under the hood, not something exclusive to Microsoft's own app. That means you can register a **second, independent TOTP credential** for the same account — one your phone's Authenticator app never needs to know about — and generate codes right where you're logging in, with no phone involved.

The same mechanism works for any other TOTP-based service (GitHub, AWS, Google, etc.) — Microsoft/Entra ID is just the primary example this README walks through, since it's the least obvious one (its setup flow nudges you toward the Microsoft Authenticator app specifically, even though a generic TOTP credential works just as well).

## Features

- **Any TOTP-compatible service** — not tied to any one provider. Add as many accounts as you want, each scoped to its own domain.
- **Floating fill button** — click into any input field on a site you've registered and a small button appears next to it; one click fills in a fresh code. (The button only ever appears on domains you've explicitly added — see [How it works](#how-it-works).)
- **Edit and remove accounts** — click ✎ on any saved account to update its label, domain match, or secret in place; click ✕ to remove it, which asks for confirmation first so a stray click can't silently wipe out a saved account.
- **Three ways to add a secret**:
  - Paste a raw base32 secret key
  - Paste a full `otpauth://totp/...` URI (what most QR codes actually encode)
  - Scan a QR code image directly (file picker or `Ctrl+V` paste of a screenshot) — works reliably across Brave, Chrome, Edge, and Firefox (see [QR scanning](#qr-scanning-implementation) below)
- **Per-account settings** — custom digit count, refresh period, and hash algorithm (SHA-1/256/512) are read from the otpauth URI automatically, for services that don't use the 6-digit/30-second/SHA-1 default.
- **Live countdown ring** in the popup, click-to-copy with visual confirmation.
- **Fully local** — codes are generated in-browser via the Web Crypto API. No network requests are made by this extension at all (check `manifest.json`: there isn't even a permission that would allow one).
- **Minimal, auditable dependencies** — the only third-party code is one vendored QR-decoding library (see below); everything else in this repo is what runs, with nothing fetched from a CDN at runtime.

## Installation

There's no build step and nothing to compile — the source is plain HTML/CSS/JS, loaded directly into Chromium browsers as an unpacked extension. Firefox instead uses a prebuilt, Mozilla-signed `.xpi` included in this repo, so it installs permanently in one step with no developer-mode flags needed.

### Brave / Chrome / Edge (unpacked source)
1. Clone this repository or download it as a ZIP and extract it. All extension files — `manifest.json`, `popup.html`, and the rest — live directly at the **repository root**, with no subfolder to navigate into:
   ```
   git clone https://github.com/<your-username>/nexus-totp.git
   ```
2. Go to `brave://extensions` (`chrome://extensions` on Chrome, `edge://extensions` on Edge).
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the repository folder itself — the one directly containing `manifest.json`. Don't navigate into a subfolder; there isn't one.
5. The Nexus TOTP icon should appear in your toolbar — pin it for quick access.

Since this loads the raw source, updating later just means pulling the latest commit and clicking the reload icon on the extension's card — no repackaging needed.

### Firefox (signed `.xpi`)
1. Download [`nexus-totp.xpi`](nexus-totp.xpi) from this repository.
2. Open it directly in Firefox — either drag the file into a Firefox window, or go to `about:addons`, click the gear icon, and choose **Install Add-on From File**.
3. Firefox will show the extension's requested permissions; approve them to finish installing.

Because this build is signed through Mozilla's unlisted self-distribution process, it installs like any normal extension and **persists across restarts** — no developer-mode flags, no reloading it every session. For a new version, a fresh signed `.xpi` needs to replace this one (see [Contributing](#contributing) if you're building from source and want to sign your own).

### Confirm it's working
Click the toolbar icon — you should see the "Nexus TOTP" popup with an empty account list and an "Add account" form. If you see that, installation is complete and you're ready to register your first account (below).

## Adding an account: Microsoft Entra ID / Azure AD (primary example)

Most organizations using Microsoft Authenticator for MFA (schools, workplaces) are actually running standard TOTP behind the scenes, alongside push notifications. Here's how to register a second, independent credential for it — this does not remove or affect your phone's existing Authenticator app registration.

1. Sign in and go to `https://mysignins.microsoft.com/security-info` with the account that requires MFA.
2. Click **Add sign-in method** → choose **Authenticator app**.
3. Microsoft's wizard will try to walk you toward installing the Microsoft Authenticator app on your phone. Look for a smaller link on that screen worded **"I want to use a different authenticator app"** and click it.
4. It now shows a QR code, plus a link like **"Can't scan the image?"** — click that to reveal the **secret key as plain text**. Keep this page open.
5. Open the Nexus TOTP popup and fill in the form:
   - **Label** — something memorable, e.g. `University Portal` or `Work Account`
   - **Domain match** — a substring of the login page's hostname. For most Microsoft sign-in flows this is `login.microsoftonline.com`
   - **Secret key** — paste the plain-text key from step 4
6. Click **Add account**. The popup now shows a live, refreshing 6-digit code.
7. Back on the Microsoft registration page, enter that code where it asks you to verify, and finish the wizard.

From now on, whenever you hit a Microsoft "Verify your identity" screen and choose **"Use a verification code"** instead of the push-notification option, click into the code field — a small gradient **N** button appears next to it — and click it to fill in a fresh code instantly, no phone required.

> If step 4's page only shows a QR code with no plain-text key option, use the QR-scanning method described below instead of typing anything by hand.

## Adding an account: any other TOTP service

Every service that supports "authenticator app" 2FA gives you a secret one of these ways:

**A. A plain-text / manual entry key** (as in the Microsoft steps above) — paste it directly into the secret field.

**B. A QR code with a copyable link underneath** — paste the `otpauth://totp/...` link into the secret field instead of a raw key; label, digit count, period, and algorithm are parsed out automatically.

**C. Only a QR code image, nothing else**
1. Click the 📷 button next to the secret field and pick the QR image, or copy the QR image and paste it directly into the popup with `Ctrl+V`.
2. The extension decodes it entirely in-browser and fills in the secret/label automatically.
3. Fill in the domain match and click **Add account**.

### QR scanning implementation

QR decoding tries the browser's native [`BarcodeDetector`](https://developer.mozilla.org/en-US/docs/Web/API/BarcodeDetector) API first (fast, zero extra code, available in some Chromium browsers), then falls back to a bundled decoder if that's unavailable or non-functional. This fallback matters in practice: `BarcodeDetector` depends on an on-device ML model that Chrome ships via Google's Component Updater — Brave strips that plumbing for privacy reasons, so the API is effectively absent there even though Brave is Chromium-based, and Firefox doesn't implement the API at all. Without a fallback, QR scanning simply wouldn't work in either of those browsers.

The fallback is [jsQR](https://github.com/cozmo/jsQR), vendored locally as [`vendor-jsQR.js`](vendor-jsQR.js) (v1.4.0, MIT licensed, no transitive dependencies of its own). It's loaded as a plain local script — not fetched from a CDN at runtime — so it's fully inspectable and works offline like the rest of the extension. This is the one piece of code in this repo not written from scratch for this project.

## Using it

At any login screen offering a "verification code" / "authenticator app code" option:
1. Click into the code input field.
2. A small gradient **N** button appears next to it (only on domains you've registered).
3. Click it — the current code is generated and filled in immediately.

Or open the toolbar popup directly and click a code to copy it.

### Managing accounts

- **Edit** — click ✎ on an account to load its label, domain match, and secret back into the form. Change anything (including pasting a new `otpauth://` URI to swap the secret/digit count/period/algorithm at once) and click **Save changes**, or **Cancel** to back out without changes.
- **Remove** — click ✕ and confirm the prompt. Nothing is deleted until you confirm.

## How it works

- **[`totp.js`](totp.js)** — implements RFC 6238 from scratch: base32 decoding, HMAC-SHA1/256/512 via the Web Crypto API, dynamic truncation, and `otpauth://` URI parsing. Verified against the [official RFC 6238 Appendix B test vectors](https://datatracker.ietf.org/doc/html/rfc6238#appendix-B).
- **[`browser-api.js`](browser-api.js)** — a one-line shim (`browser || chrome`) so the same code runs unmodified on Firefox's promise-based `browser.*` API and Chromium's `chrome.*` API.
- **[`content.js`](content.js)** — runs on every page, but only activates when the current hostname matches a saved account's domain. The domain check is the real safety boundary; once a page matches, the floating button appears on any focused text-like input (not gated by field name/id keywords) — real-world MFA forms (Microsoft Entra ID's included) often use non-descriptive field attributes that a keyword heuristic would miss, so scoping by domain alone is both simpler and more reliable. Fills the field using the native input value setter plus dispatched `input`/`change` events, so frameworks like React pick up the change correctly.
- **[`popup.html`](popup.html)** / **[`popup.js`](popup.js)** — the account management UI: add, edit, and remove accounts (removal requires confirmation), live code + countdown display, QR image decoding (native `BarcodeDetector` first, vendored `jsQR` fallback).
- **[`vendor-jsQR.js`](vendor-jsQR.js)** — third-party QR decoder, used only as a fallback when the native API is unavailable. See [QR scanning implementation](#qr-scanning-implementation) above.
- **[`manifest.json`](manifest.json)** — Manifest V3. Requests only the `storage` permission and `<all_urls>` host access (needed for the content script's domain check) — no `background` service worker, no network-capable permissions. Declares `data_collection_permissions: { required: ["none"] }` under Firefox's `browser_specific_settings.gecko`, consistent with the extension making no network requests at all. Also sets `logo.png` as both the toolbar action icon and the extensions-page icon.
- **[`nexus-totp.xpi`](nexus-totp.xpi)** — a prebuilt, Mozilla-signed package of this same source, built for permanent installation in Firefox (see [Installation](#installation)). It's produced by zipping the repository contents and submitting through AMO's unlisted self-distribution flow — nothing in it differs from the source files sitting alongside it in this repo.

## Security notes

- Secrets are stored in the browser's local extension storage (`storage.local`), scoped to your browser profile. This is **not encrypted at rest** — treat it like a password manager without a master password. Don't use this on a shared/untrusted machine, and don't sync your browser profile to devices you don't trust.
- No network requests are made by this extension — everything happens locally via the Web Crypto API.
- The floating fill button only ever appears on domains you've explicitly registered; it does nothing on any other site.
- This registers a *second, independent* TOTP credential alongside any existing one (e.g. your phone's authenticator app) — it does not read, export, or interfere with secrets already stored in another app.

## Known limitations

- No import/export or backup mechanism yet — clearing browser data / extension storage will remove saved accounts. Back up secrets yourself when you register them (e.g. keep the QR/key from step-one registration somewhere safe) so you can re-add them if needed.
- No encryption-at-rest for stored secrets (see Security notes above).
- Multiple accounts matching the same domain fall back to a plain `prompt()` picker — functional but not polished.
- The Firefox `.xpi` has no auto-update mechanism configured — new versions require manually downloading and reinstalling the latest signed `nexus-totp.xpi`. Brave/Chrome/Edge users on the unpacked source just need to pull the latest commit and reload the extension.

## Contributing

Issues and PRs welcome. The codebase is intentionally small and, aside from the one vendored QR fallback library (see above), dependency-free — please keep it that way; if a feature seems to need another external library, it's worth discussing whether it belongs in this project at all.

If you fork this and want your own signed `.xpi` (rather than reusing `nexus-totp.xpi`, which is tied to this repo's extension ID), zip the repository contents with `manifest.json` at the zip root, submit it through [addons.mozilla.org](https://addons.mozilla.org/developers/) under **Submit a New Add-on → On your own** (unlisted distribution), and download the signed result once AMO's validation and signing finish. Give your fork its own `browser_specific_settings.gecko.id` (a fresh UUID in `{...}` form works well) rather than reusing this repo's — Firefox extension IDs must be globally unique across all of AMO, not just per-account.
