# LifeHub v1.0

LifeHub is a zero-cost, local-first personal organizer. It runs in the browser and works offline after the app files are cached.

- Study tracks courses, GPA, exams and study time. Finance tracks expenses, subscriptions and budgets. Vault stores bookmarks and plain-text notes. Calendar, Tasks and search bring these together.
- The interface supports English and Turkish, light and dark themes, and desktop and mobile layouts.
- Settings exports and restores plain-text JSON backups. This release raises the shared export and import limit to **64 MiB** and reads backup schemas 1 through 5. LifeHub warns at 80% and rejects writes that would exceed the limit. Confirmed restore replaces existing records atomically. Keep backups in a private location.

## Browser verification

| Environment | Verified coverage |
| --- | --- |
| Chromium-based Opera on macOS | Core workflows; v1-to-v5 database migration; large backup download, restoration and rollback; offline reload and persistence; native notification registration |
| Opera mobile emulation | Responsive layouts down to 320 CSS pixels, both themes and languages |
| macOS WebKit test view | Earlier smoke test of routes, IndexedDB restore/export and preference writes |
| Safari browser, Firefox and physical iOS/Android | Pending verification |

Browser reminders are opt-in and run while LifeHub is open and visible. Closed-app delivery is unavailable. Opera verified native registration. Operating-system banner display and mobile notification delivery remain unverified.

This release distributes source code for local use. See the [README](README.md) for launch and recovery instructions.
