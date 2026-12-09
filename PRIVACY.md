# Privacy Policy — Advanced Plan for YNAB

*Last Updated: December 8, 2026*

**Advanced Plan for YNAB** is an unofficial, community-developed Chrome extension that enhances your budgeting experience directly inside the YNAB web application (`https://app.ynab.com/*`).

This Privacy Policy explains what data the extension accesses, how that data is handled and stored, and how you can delete it.

---

## 1. Purpose & Scope

Advanced Plan for YNAB operates 100% locally inside your browser on `https://app.ynab.com/*` solely to provide:

- A multi-month budget planning spreadsheet view with instant rollover calculations and target progress tracking;
- Optional scheduled transaction projections across future months; and
- Account reconciliation indicators and a guided bulk-reconcile walkthrough.

Your data is used strictly to render these in-browser features and synchronize your own budget edits directly through YNAB's in-page application session.

---

## 2. Data Accessed, Stored & Secured

- **Budget & Account Data (`IndexedDB`):** Budget categories, category groups, monthly assigned/activity/balance figures, scheduled transactions, and account reconciliation metadata are read from your active YNAB web session in your browser and cached locally in your browser's `IndexedDB` (via `Dexie.js`) under the `https://app.ynab.com` origin.
- **Extension Preferences (`chrome.storage.local`):** UI preferences (such as companion view toggle, Ready to Assign display mode, projection horizon, and reconciliation indicator toggles) are stored locally in `chrome.storage.local`.
- **Optional Developer Diagnostics (Off by Default):** If you explicitly opt in to **Developer Diagnostics (Local Only)** in Settings, the extension buffers sanitized runtime errors and performance metrics (with UUIDs, URLs, and extension origins scrubbed, and without category names, payees, or dollar amounts) in `chrome.storage.local` for up to 14 days (maximum 2,500 events). Buffered diagnostics are only sent to a local loopback collector (`http://127.0.0.1` / `localhost`) if you run one on your own machine, or exported locally as JSON when you click **Export JSON**.
- **No Credentials or Tokens:** Advanced Plan for YNAB never requests, handles, or stores YNAB account passwords, financial institution login credentials, or OAuth/API access tokens.

---

## 3. Third-Party Sharing Guarantee

**We guarantee that your YNAB user data is never transmitted to external servers, never sold, never sent to third-party AI models, and will never knowingly or unknowingly be passed to any third party.** All budget processing occurs entirely on your own device.

---

## 4. Data Retention & Deletion

Because all data is stored locally in your browser, you remain in full control of retention and deletion at all times:

- **Clear Diagnostics Buffer:** Open **Advanced Plan Settings** inside YNAB and click **Clear** under *Diagnostics & Telemetry* to immediately erase any buffered diagnostic events.
- **Clear Cached Budget Data:** Clear site data / IndexedDB storage for `https://app.ynab.com` in your browser settings to remove the local `Dexie.js` cache.
- **Remove Extension Storage:** Uninstall **Advanced Plan for YNAB** from `chrome://extensions/` to permanently delete all extension preferences and `chrome.storage.local` data.

If you have privacy questions or would like assistance with data deletion, please open an issue on GitHub at [github.com/josh-gits-it/Advanced-Plan-for-YNAB/issues](https://github.com/josh-gits-it/Advanced-Plan-for-YNAB/issues).

---

## 5. Changes to This Policy

If we ever change how Advanced Plan for YNAB accesses, uses, or stores data, we will update this Privacy Policy and its **Last Updated** date before those changes take effect.

---

## Disclaimer & Trademarks

We are not affiliated, associated, or in any way officially connected with YNAB or any of its subsidiaries or affiliates. The official YNAB website can be found at [https://www.ynab.com](https://www.ynab.com).

The names YNAB and You Need A Budget, as well as related names, tradenames, marks, trademarks, emblems, and images are registered trademarks of YNAB.
