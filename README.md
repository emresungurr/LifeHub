# LifeHub v1.0

LifeHub is a local-first personal organizer for coursework, expenses, bookmarks, notes, and deadlines. It runs in the browser with no account, backend, or runtime dependencies. This source release is intended for local use.

## Screenshots

Captured from the running app with synthetic records.

| Dashboard · Light | Finance · Dark |
| --- | --- |
| ![LifeHub dashboard in light theme, showing spending, reminders, and module summaries](docs/screenshots/dashboard-light.png) | ![LifeHub Finance in dark theme, showing cash flow and spending charts](docs/screenshots/finance-dark.png) |

## Features

- **Study** tracks courses, exams, weighted GPA, and study sessions.
- **Finance** tracks subscriptions, payments, expenses, and monthly budgets.
- **Vault** organizes bookmarks and plain-text notes with collections and tags.
- **Calendar and Tasks** bring together recurring events, exam dates, renewals, and deadlines.
- **Search and Reminders** work with local records. Open quick search with **Ctrl+K / ⌘K**.
- English and Turkish, system/light/dark themes, and layouts for desktop and mobile.

## Run locally

Download or clone the source and run this command from the repository root with Python 3 installed.

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory public
```

Open [LifeHub at 127.0.0.1:8080](http://127.0.0.1:8080/). Keep the same address, port, and browser profile for everyday use because records are stored per origin and profile. Press **Ctrl+C** to stop the server.

## Technology and architecture

LifeHub uses HTML, CSS, JavaScript ES modules, IndexedDB, and browser PWA APIs. The static shell and local assets live in `public/`. Feature modules manage their own workflows and share storage, backup, navigation, and localization code. A service worker caches the versioned app files. There is no build step or package installation. [Architecture and backup format](ARCHITECTURE.md)

## Privacy, offline use, and recovery

- Records stay in your browser. Bookmark destinations are opened only when selected. LifeHub sends no analytics and uses no external runtime APIs.
- Wait for **Ready for offline use** before disconnecting. The first visit needs the app files. Supported browsers may also offer installation from their menu or from Settings.
- **Settings → Backup & restore** exports plain-text JSON. Store copies privately and export before changing profiles or devices. After validation and confirmation, a restore replaces the workspace in one transaction.
- The UTF-8 backup limit is **64 MiB**. LifeHub warns at **80%** and rejects writes that would push a workspace over the limit. If an older workspace is already oversized, shorten or delete records until it fits, or restore a smaller backup.

## Testing

Run the dependency-free regression suite with Node.js 24.

```sh
node --test tests/*.test.mjs
```

For the browser recovery regression, serve the app on `127.0.0.1:8092`, start a disposable Chromium profile with remote debugging on port `9231`, and run `node tests/backup.browser.mjs`. It uses synthetic records in isolated browser contexts and checks large-file recovery, rollback, and the capacity safeguard.

For a manual check, export a synthetic workspace above 10 MiB, restore it in a clean browser profile, and confirm the records and preferences match. Try a malformed JSON file and verify the recovered data stays in place.

## Known limitations

- Browser storage can be evicted or cleared. Use periodic backups. JSON exports are unencrypted.
- Native reminders are opt-in and run only while LifeHub is open and visible. Browser and OS policies control display. **Send test notification** in Settings checks whether the browser accepts a notification request.
- Browser verification covers Opera on macOS and desktop mobile emulation. Safari, Firefox, physical mobile devices, and OS notification banners remain unverified. [v1.0 release notes and test matrix](RELEASE_NOTES.md)

[Product scope](PRODUCT.md) · [Design system](DESIGN_SYSTEM.md) · [Roadmap and verification history](ROADMAP.md)
