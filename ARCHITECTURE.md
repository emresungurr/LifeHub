# LifeHub architecture

## Runtime and boundaries

LifeHub is a static, single-page PWA built with HTML, CSS and native JavaScript modules. Use a small hash router with real navigation links so routes survive direct loads and work on static hosts without rewrite rules. Resolve app URLs relative to the app base so the same files work at an origin root or project subpath. Home and Settings are functional from M1, Finance from M2, Study from M3, Vault from M4, and Calendar and Tasks from M5. M6 adds local Search and Reminders routes and source-record links. M8.1 adds a Home view that reuses Finance trend calculations and the shared reminder projection. M8.2 and M8.3 reuse those visual components across modules and run quick search over the existing workspace search over the current in-memory snapshot. The palette and chart range use session state. The desktop sidebar’s optional compact mode uses a local browser preference outside data backups.

The UI calls feature services for validation and business rules. Services call a small persistence layer for queries and transactions. Keep GPA, renewal date rules, budget calculations and locale-neutral validation free of DOM and storage dependencies. Store one source record for each fact and derive totals, due states and future shared views from those records. Use native `Intl` formatting with `en` and `tr` message catalogs. Keep raw dates, codes and amounts locale-neutral.

### Directory structure

```text
LifeHub/
├── .gitignore
├── AGENTS.md
├── README.md
├── PRODUCT.md
├── ROADMAP.md
├── ARCHITECTURE.md
├── DESIGN_SYSTEM.md
├── public/                  # The static document root
│   ├── index.html
│   ├── manifest.webmanifest
│   ├── sw.js
│   ├── assets/icons/
│   ├── styles/              # Tokens, base styles and component styles
│   └── src/
│       ├── app.js
│       ├── ui.js
│       ├── core/            # Routing, storage, backup, localization and settings
│       ├── locales/         # English and Turkish message catalogs
│       └── modules/         # study/, finance/, vault/ as milestones land
└── tests/                   # Dependency-free module, backup and shell checks
```

Serve only `public/`. Run the automated checks with the native Node.js test runner. Use isolated browser storage for interactive tests and mount a disposable copy at a subpath when checking subpath deployment. No build pipeline or package manager is required.

## Offline operation and updates

- The manifest uses a stable app-relative ID, scope, start URL and local icons. Settings offers a native install prompt when the browser exposes one, and shows Safari’s manual installation steps. Standalone mode uses the browser display mode or the Safari standalone flag. Safari web apps can have separate storage, so a backup may be needed when moving records from a browser tab to an installed app. [Apple Support for macOS web apps](https://support.apple.com/en-gb/104996) · [Apple Support for iPhone web apps](https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26) · [WebKit on local storage in installed apps](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/)
- The worker precaches an exact release. The checked-in SHA-256 list pins each public app file, and `Cache.addAll` commits the complete batch. Run `python3 scripts/update-offline-assets.py VERSION` with the next version when distributing changed assets, and serve the complete generated release together. The version and content fingerprint identify the cache. No build or release server is needed for local use. [Fetch integrity metadata](https://fetch.spec.whatwg.org/#dom-request-integrity) · [Service Worker cache operations](https://www.w3.org/TR/service-workers/)
- Serve the root or scoped project navigation from the release shell and intercept only allowlisted same-origin assets. A missing asset triggers a matching-release repair. If the server is unavailable or returns different bytes, keep existing cached files and show a recovery page when the shell cannot open. The recovery page uses browser language and asks users to reconnect and reopen. Settings offers a manual repair if the app is already open. Repair does not touch IndexedDB.
- A new worker waits until old clients close. Checking for updates never forces a reload or publishes changes. Users save their edits and close all LifeHub tabs and installed windows before reopening. The activated worker removes earlier caches in its own scope. A newer or unrelated cache is outside that cleanup.
- Offline readiness means the page is controlled and all release assets are present. Initial caching needs HTTPS or a browser-trusted loopback origin. Browser storage eviction can also remove IndexedDB. In that case app files can be recovered online and user records can be restored from a separate backup. App cache releases remain independent of the v5 database and backup schemas. [Service Workers specification](https://www.w3.org/TR/service-workers/) · [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/)

## IndexedDB and versioning

Use a single IndexedDB database named `lifehub` per dedicated deployment origin. The browser isolates records by origin and profile. A different scheme, hostname, port, browser or profile needs an explicit export and restore. Paths on the same origin share IndexedDB and its security boundary, so a dedicated origin is preferred for personal data. A separate installed app may have its own storage behavior depending on browser and platform. [IndexedDB specification](https://www.w3.org/TR/IndexedDB/) · [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/)

Each milestone adds its stores in an ordered `upgradeneeded` migration. Fresh databases run all steps through the current version. Upgrade work runs in the version-change transaction. On `versionchange`, stop accepting writes, close the stale connection and show a reload action. On a blocked upgrade, tell the user to close other LifeHub tabs or windows. Surface quota, unavailable storage and failed upgrades with a recovery path. Keep user data after failed migrations and never reset the database automatically. Report writes as saved only after the transaction completes.

Use one read/write transaction for each operation that spans records. Enforce references and conditional writes inside the transaction. Check both the record revision and the database's restore generation when saving or deleting from an open form. The generation changes on every restore, so old forms remain stale even when imported records have the same IDs and revisions. Increment a database-wide revision in `meta` during every user-data or preferences write. Other tabs can use `BroadcastChannel` for invalidation when available and reread on focus. For an open stale form, show a conflict and let the user reload the saved record. Focus refresh supplements transaction checks.

### Initial data model

All stores have primary key `id`. User records use UUID strings, UTC `createdAt` and `updatedAt` timestamps, and a positive integer `revision`. Singleton IDs are fixed strings. Required strings are trimmed and nonempty unless explicitly optional. Optional fields may be omitted. The following indexes include unique indexes that enforce product rules.

| Version | Store | Domain fields | Initial indexes |
| --- | --- | --- | --- |
| v1 | `settings` | `id: "preferences"`, `locale` (`en`, `tr`), `theme` (`system`, `light`, `dark`) | — |
| v1 | `meta` | `id: "state"`, `dataRevision`, `restoreGeneration` | — |
| v2 | `financePreferences` | `id: "finance"`, `currency` | — |
| v2 | `subscriptions` | `name`, `category`, `amountMinor`, `cadence` (`monthly`, `quarterly`, `yearly`), `anchorDate`, `nextDueDate`, nullable `trialEndDate`, `active`, `notes` | `nextDueDate` |
| v2 | `transactions` | `kind` (`income`, `expense`), `title`, `amountMinor`, `date`, `category`, `notes`, optional `subscriptionId` and `scheduledDueDate` as a pair on payment expenses | `date`, unique `[subscriptionId, scheduledDueDate]` |
| v2 | `budgets` | `month`, `category` (an expense category or `all`), `limitMinor` | unique `[month, category]` |
| v3 | `studyPreferences` | `id: "study"`, `gradeScaleId` | — |
| v3 | `gradeScales` | Fixed built-in IDs, `name`, `grades` (grade code to points) | — |
| v3 | `terms` | `name`, nullable `startDate`, `endDate` | `startDate` |
| v3 | `courses` | `termId`, `name`, `code`, `credits`, nullable `gradeCode` | `termId` |
| v3 | `exams` | `courseId`, `title`, `date`, nullable local `time`, `location` | `courseId`, `date` |
| v3 | `studySessions` | `courseId`, `date`, `minutes`, `note` | `courseId`, `date` |
| v4 | `collections` | `name`, `description` | — |
| v4 | `bookmarks` | `url`, `title`, nullable `collectionId`, `description`, `tags` | `collectionId` |
| v4 | `notes` | `title`, `body` (plain text), nullable `collectionId`, `tags` | `collectionId` |
| v5 | `calendarEvents` | `title`, `description`, `date`, nullable local `time`, `recurrence` (`none`, `weekly`, `monthly`, `yearly`) | `date` |
| v5 | `tasks` | `title`, `description`, nullable `dueDate`, nullable UTC `completedAt` | `dueDate` |

Singletons use the fields shown and do not require user-record timestamps or revisions. Persist `settings` from v1 with initial values of the supported browser locale where available, English otherwise, and system theme. The v2 migration adds the Finance stores and a TRY ledger preference without rewriting existing preferences. The v3 migration adds the Study stores and seeds two built-in grade scales with letter grades selected by default. The v4 migration creates empty Vault stores. The v5 migration adds empty Calendar and Tasks stores. Both migrations leave prior stores and preferences unchanged. `meta` is internal and excluded from backups.

- **Dates.** Calendar dates use validated `YYYY-MM-DD`, months use `YYYY-MM`, and optional exam times use local wall-clock `HH:mm`. These represent calendar values and are carried unchanged in backups. Compare them with the device's current local civil date. Audit timestamps are UTC ISO 8601 instants.
- **Study.** A course belongs to a term. Exams and study sessions belong to a course. Block deleting parents with children until related records are explicitly moved or removed. Credits are positive finite decimals and points are nonnegative finite decimals. The GPA is the sum of graded-course credits multiplied by their respective grade points, divided by all included credits. Round for display only. One read-only, built-in scale is active for all courses. The scale change dialog explains that the change recalculates historical GPA. The same transaction rejects incompatible saved grade codes. Optional text is stored as an empty string and absent dates, times and grades are stored as null. A manual study log records 1–1,440 whole minutes.
- **Finance.** Store amounts as safe integers in minor units and aggregate using big integers. Parse decimal input directly into minor units. TRY is the default. USD, EUR and GBP are available while the ledger is empty. All supported currencies use two minor-unit digits. A populated ledger keeps one currency across subscriptions, transactions and budgets. Use localized labels for stable income and expense categories. Monthly budget limits may be zero, and the total limit and per-category limits are evaluated independently against recorded expense dates.
- **Renewal.** A scheduled charge uses the original anchor day, clamps in short months and returns to that day when it exists. Quarterly and yearly renewals advance by three and twelve months, respectively. Editing the due date or cadence starts a new anchor. A free trial ends on the first charge date. Past dates produce an overdue state based on the device's local date. The user records each payment explicitly on its actual payment date. The transaction adds the expense, checks uniqueness by subscription and scheduled due date, and advances one cycle from that due date. It rejects changes to an already-paid occurrence. Archiving suppresses reminders. Deleting a subscription retains payment expenses, whose IDs serve as historical associations. Payment expenses are read-only.
- **Vault.** Canonicalize absolute HTTP and HTTPS bookmark URLs and reject embedded credentials. Open destinations only on user action with opener and referrer protection. Vault does not retrieve page content, previews or favicons. Render note bodies and descriptions as plain text. Collection deletion moves its bookmarks and notes to Unfiled in the same transaction. Stale item edits fail if a collection deletion changed the item revision. Search matches every query term against local titles, text, URLs and tags using the current locale’s case rules. Vault keeps no separate search index.

- **Calendar.** The month grid and agenda derive visible occurrences from personal events, Study exams, incomplete and completed task deadlines, and active Finance subscriptions. Each occurrence has a stable identity based on source type, source ID and date. Projections are computed on demand and never written to storage or backups. Finance renewals are forecasts starting at the next unpaid date. Recording a payment advances that starting date. Personal weekly events preserve their weekday. Monthly and yearly events clamp to the last day of short months and return to the original day when it exists. Series have no end-date or per-occurrence override in M5. Edits and deletions apply to all occurrences of a personal series.
- **Tasks.** A null completion timestamp means open. Completing a task records a UTC timestamp, and reopening clears it. Edits preserve the current completion value. Record revision and restore generation checks reject stale writes and duplicate completion requests. Classify an incomplete task as overdue only when its civil date is before the device’s local date. Refresh date-dependent views when the app regains focus and while visible. M5 delivers no background notifications.

- **Workspace.** Home, reminders and search derive their results from the current IndexedDB snapshot. The app stores neither a search index nor separate reminder records. Search matches all terms using the interface locale’s case rules, ranks title matches first, and links to the current source record by module, store, and ID. A deleted target shows an unavailable message. Personal event links may include an occurrence date and fall back to the source event date if the occurrence moves. Calendar entries link back to their exact sources.
- **Shared reminders.** Use the device’s civil date. Show overdue incomplete tasks and active unpaid subscriptions, today’s scheduled items, and the next seven civil days. Completed tasks and archived subscriptions are excluded. Include the next unpaid renewal for each active subscription and exclude later forecasts. Personal recurring events have one reminder per occurrence. Reconcile on local writes, cross-tab invalidation, window focus, foreground visibility, and date rollover while visible. In-app reminders work without notification permission. M8.6 offers native display when the app is visible, the user enables reminders, and the browser grants permission.

### Native reminder delivery

Browser notification settings stay in the local browser profile. A separate record in the existing IndexedDB metadata store reserves each occurrence and lead day across tabs before delivery. Browser acceptance records a durable delivery key. A rejected or skipped attempt releases the reservation, and a two-minute lease recovers attempts interrupted by a closed tab. Checks requested during delivery run again with the latest context. Old claim keys age out, and expired or irrelevant notifications close when the visible app reconciles. Preferences and delivery history are device-specific and excluded from backup exports.

The page reads current records while visible and requests native display through the service worker when supported, with the desktop notification constructor as a fallback. Notifications show the record type and due date without the saved title. The service worker handles notification clicks and opens Reminders. There is no scheduler or push subscription. A reminder is eligible on its selected local day, so a day missed while the app is closed is skipped. Browser and operating system settings control presentation.

## Backup and restore

The user exports a dated UTF-8 JSON file, `lifehub-backup-YYYY-MM-DD.json`, using browser download and file input APIs. Read all exportable stores in one read-only transaction for a consistent snapshot. Export preferences and all currently supported user stores, including empty ones. Never include cache entries, internal revision metadata, device permissions or secrets. Backups are plain text containing private information. Keep them outside Git and in a private location. LifeHub cannot confirm that a downloaded file was retained.

M6 keeps schema version 5 and the existing backup format. Exports contain authored Calendar, Tasks, Vault, Study, Finance and settings records. Derived summaries, search results and reminders are excluded. It accepts versions 1–4, including the following v1 settings-only shape:

```json
{
  "format": "lifehub-backup",
  "formatVersion": 1,
  "schemaVersion": 1,
  "exportedAt": "2026-12-01T09:00:00.000Z",
  "stores": {
    "settings": [
      { "id": "preferences", "locale": "en", "theme": "system" }
    ]
  }
}
```

`formatVersion` governs the envelope. `schemaVersion` governs store contents and matches the database schema revision at export. Accept supported older schemas using deterministic, tested transformations into the current schema. Introduce empty stores and required defaults when an older backup predates a module. Reject unsupported future versions with an upgrade message. Use independent fixtures for database upgrades and backup transformations.

1. Check file size before parsing. Apply the same 64 MiB UTF-8 limit to import and export. Reject an oversized import before reading it. Encode exports a record at a time and stop when the byte count exceeds the limit. This keeps the existing JSON envelope and avoids building an oversized JSON string.
2. Parse locally, check the envelope and schema, validate allowed fields, value types, IDs, uniqueness and cross-record references, and transform supported older schemas before final validation. Build fresh records from allowed properties.
3. Show record counts and the full-replacement effect, including newer stores that will be cleared by an older backup. Offer to export the current data before the user confirms. Capture the current database revision with the preview.
4. After confirmation, check the captured revision in a single read/write transaction across all participating stores and `meta`. If it changed, refresh the preview and request confirmation again. Clear and replace all user stores, increment the live revision and restore generation, and signal success only after commit. Abort on any failed write and preserve the existing snapshot. Re-read current data after commit.
5. Test a round trip into another browser profile and exercise invalid files, size limits, stale previews, request failures and an aborted restore. Recommend periodic exports and an export before moving domains, profiles or devices. Restore uses whole-app replacement. A v4 backup clears Calendar and Tasks. A v3 backup also clears Vault. A v2 backup additionally clears Study and reseeds its grade scales. A v1 backup also clears Finance and resets the ledger to TRY. The restore preview explains which records the older file replaces. Record merging is deferred.

### Workspace capacity

The app measures the UTF-8 size of its current JSON export, including formatting. Existing workspaces are measured on read. Subsequent writes apply record-level byte deltas and commit the count in the same IndexedDB transaction as the records. The database revision ties capacity metadata to the records, so a missing or stale estimate is recalculated. Backup restore recomputes the size of the workspace it would create before starting replacement.

At 80% of the 64 MiB limit, the app displays a warning. A write that grows the workspace past the limit is rejected atomically. Deletions and size-reducing edits remain available for older oversized workspaces. Restoring a smaller backup is also available. Capacity metadata is excluded from exports.

## Privacy and platform risks

| Risk | Behavior and mitigation |
| --- | --- |
| Storage eviction, quotas and private browsing | Request persistent storage only when available, report the result, and offer export regardless. Browsers can evict best-effort storage, cap its size or clear private-session data. Clearing site data, deleting a profile or losing a device can remove persisted storage too. An empty database alone cannot reveal whether it is a first run or a loss. [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/) · [Storage Standard](https://storage.spec.whatwg.org/) |
| Shared profiles, devices and untrusted content | The MVP relies on device and browser-profile security and has no app-layer encryption. Use DOM text APIs for user content, validate imported values and restrict URL protocols. Keep scripts, styles and assets first-party and define a restrictive content security policy where the delivery path supports it. No analytics, telemetry, remote previews or automatic uploads. |
| Background reminders | Recompute upcoming and overdue status as the app opens, resumes or stays active. Background timers and service workers cannot provide an exact closed-app schedule. Web Push depends on external push infrastructure and user permission. On iOS and iPadOS, Apple documents support for eligible Home Screen web apps. M8.6 optionally shows native notifications for exact selected lead days while LifeHub is visible. [Service Workers specification](https://www.w3.org/TR/2022/CRD-service-workers-20220712/) · [WebKit Web Push guidance](https://webkit.org/blog/12945/meet-web-push/) |
| Compatibility | Installation prompts, standalone display and storage persistence vary across browsers. Feature-detect capabilities and retain the tab experience. Verify localized formatting, install guidance, offline startup and backup download/import on the browsers tested for release. |
| Hosting trust | A static host can see requests for app files, and code served by the origin can access local records. Keep releases reviewable and favor a dedicated origin. An origin change requires a user-controlled backup transfer. |

## Zero-cost distribution options

| Option | Fit and constraints |
| --- | --- |
| Local static serving | Default for development and personal use. Bind a server already available on the device to loopback and keep the URL stable. Plain HTTP on another device's LAN address does not provide the secure context required for the service worker. |
| GitHub Pages on GitHub Free | Optional free static HTTPS distribution for a public repository, subject to usage and policy limits. A default project URL may share its origin with other Pages projects under the same owner. Assess origin isolation before using it for real records. [GitHub Pages overview](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) · [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) |
| Cloudflare Pages Free | Optional static HTTPS distribution on a provider subdomain. Serve only the static app files and stay within the free plan limits. A dedicated project hostname can isolate storage from other projects. [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [Static asset pricing](https://developers.cloudflare.com/pages/functions/pricing/#static-asset-requests) |

Recheck hosting terms and limits at release. Deployment is optional and requires authorization before publishing. Hosts distribute the app files. IndexedDB, backup and restore operate in the browser.
