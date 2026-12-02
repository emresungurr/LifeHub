# LifeHub development roadmap

M0 through M7 are complete. M8.1 through M8.6 are implemented. M9.3 preparation for the v1.0 source release is complete. Publication requires explicit approval. The browser matrix still has gaps. At every gate, report the deliverables, checks actually performed, and open risks, then pause. M9 is the public release gate.

| Milestone | Deliverables | Acceptance gate |
| --- | --- | --- |
| M0 · Product Foundation | Project instructions, product scope, roadmap, architecture, data and recovery contract, design system, README and Git exclusions | Documentation agrees on scope, privacy, cost, deployment options and the M1 boundary. |
| M1 · Core Application | Home and Settings, responsive navigation and placeholders, EN/TR and theming, IndexedDB v1, JSON export and restore, storage state, basic manifest and offline shell | Serve on a fixed loopback origin. Verify cache warm-up and offline startup, settings persistence, restore in separate browser storage, rejected imports, interrupted writes, update coordination and keyboard/mobile basics. Report untested targets. |
| M2 · Finance | Subscriptions and trials, upcoming and overdue views, income and expenses, monthly and category budgets, spending charts, and Home summaries. Add v2 storage and backward-compatible Finance backups. | Verify due dates across short months and leap years, single-currency rules, duplicate-payment protection and payment rollback. Check migrations and restore. |
| M3 · Study | Terms, courses, one locally selected grade scale, GPA, exams and manual study logs. Add v3 storage and include Study in backup. | Verify fresh creation and sequential upgrades from v1/v2, weighted GPA edge cases, exam dates, deletion rules and cross-profile restore while preserving preferences and Finance data. |
| M4 · Vault | Collections, bookmarks, plain-text notes, tags and module search. Add v4 storage and include Vault in backup. | Verify valid and rejected URLs, safe text rendering, search in both locales, offline access to saved text and full export/restore. |
| M5 · Calendar & Tasks | A unified month grid and agenda, personal recurring events, standalone tasks, and v5 storage and backups. | Calendar occurrences follow source edits without duplicate copies. Verify month-end and leap-year recurrence, task completion and overdue states, localization, offline operation, and migration and restore. |
| M6 · Module Integration | Home summaries, local search across modules, shared in-app reminders and links to source records. | Search stays local, source edits are reflected without creating copies, and reminders reconcile when the app becomes active. Verify v5 backups remain compatible. |
| M7 · PWA & Offline Support | Offer browser installation when supported, document Safari installation, pin offline cache assets by release, and provide update checks and cache recovery. | Verify install and standalone where supported, offline core workflows, update coordination, static subpath operation, and recovery when caches or storage are unavailable. |
| M8 · Testing & Polish | Harden accessibility, localization, browser compatibility, storage recovery and release documentation. | Complete product release criteria on desktop and mobile, test offline updates and keyboard flows, run a full restore drill, and make documented limitations visible in the app. |
| M8.1 · Premium Design System & Home Redesign | Refine shared theme tokens, shell and navigation. Rebuild Home around stored metrics, an expense trend and a reminder agenda. | Verify desktop and mobile screenshots in both themes, chart interactions, navigation, localization, reduced motion and offline reload. |
| M8.2 · Module Redesign | Apply the M8.1 design system to Finance, Study, Vault, Calendar, Tasks and Settings. | Verify module workflows and responsive layouts with stored records in both themes. |
| M8.3 · Interactive Experience | Add local quick search, interactive trends and progress visuals, keyboard date navigation and completion feedback. | Verify keyboard use, locale changes, reduced motion, offline record access and persistence. |
| M8.4 · Premium Visual Design Refinement | Refine focal surfaces, dashboard proportions, Calendar date previews and the Tasks layout. | Inspect desktop and mobile captures in both themes and run module regressions. |
| M8.5 · Final Testing & Release Readiness | Run the complete regression suite, verify recovery and local operation, and record compatibility gaps. | Document tested workflows, confirmed issues and remaining release risks before requesting M9 approval. |
| M8.6 · User Feedback & Final Improvements | Add opt-in visible-app browser reminders and refine Finance, Study, Tasks and Calendar. | Verify permissions, reminder eligibility and deduplication, visualizations using saved records, accessibility and offline operation. |
| M9 · Public Release | Prepare and publish approved source code for local use. | Verify backup recovery, review the exact publication contents and publish only with authorization. |
| M9.3 · Final GitHub Preparation | Guard backup capacity and prepare the public README and screenshots. | Verify the warning, concurrent writes, recovery, and publication candidates. |
| M9.2 · Final Release Fixes | Raise the backup size limit, verify failed-write rollback, remove unused CSS and prepare v1.0 release notes. | Verify large recovery in a clean browser context and document the tested browser matrix. |

## Completed foundations

M1 established Home, Settings, local preferences, backup and restore, and the basic offline shell. M2 added the Finance route and calculated Finance cards on Home. M3 added the Study route. M4 added the Vault route. M5 added Calendar and Tasks. M6 connected the modules on Home, Search and Reminders. M7 added installation guidance, pinned offline releases, update checks, and cache recovery.

## Browser verification targets

Check Chromium and Firefox on desktop, Safari on macOS and iOS, and Chromium on Android where available. Record the browsers and devices actually exercised at each gate. The M8.5 results below record the remaining gaps in the release browser matrix.

## M2 acceptance evidence

The test ledger covered the v1 preference migration, currency locking, month-end and leap-day rules, expense and income totals, budget limits, backup validation, offline writes and reloads, duplicate payment prevention, and rollback after a forced payment write failure. See the README for local verification. Browser coverage used desktop Chromium with emulated small viewports.

## M3 acceptance evidence

Desktop Chromium verified fresh v3 creation, upgrades from v1 and v2, term and cumulative GPA, leap-day exams, deletion guards, offline study logs, and whole-app restore into independent browser storage. The migration preserved Finance and preferences. A forced restore failure left all saved data intact.

## M4 acceptance evidence

Desktop Chromium verified v3-to-v4 migration with Finance, Study and preferences intact, accepted and rejected URLs, plain-text rendering, local search in English and Turkish, offline reads and writes, and v4 restore into independent browser storage. A forced collection deletion failure left the collection and both items intact. A v3 restore preserved Finance and Study and cleared Vault after showing the preview warning.

## M5 acceptance evidence

Desktop Chromium verified the v4-to-v5 migration with prior module data intact, source-linked calendar edits without duplicate occurrences, recurrence across month and timezone boundaries, task state transitions, offline task persistence, and v5 backup restore into independent browser storage. A concurrent completion attempt produced one saved transition. A forced restore failure rolled back, and the v4 restore preview warned that Calendar and Tasks would be emptied before replacing data.

## M6 acceptance evidence

Desktop Chromium verified Home summaries from saved records, local search with exact source links, foreground reconciliation, cross-tab task reminders without duplicates, safe handling of deleted targets, and search and source navigation after an offline reload. The v4 and v5 backup flows still worked with schema v5.

## M7 acceptance evidence

All 48 automated tests passed. Desktop Chromium verified manifest parsing, simulated install and standalone states, offline navigation and writes across all modules, persistence after reload, SVG icons offline, and cache recovery without replacing IndexedDB data. A disposable subpath verified the two-tab M6-to-M7 update, rejection of mismatched release files, cache retirement, and behavior with unavailable IndexedDB. Native installation and standalone behavior on macOS and iOS Safari remain unverified.

## M8.1 acceptance evidence

The dependency-free suite passed all 50 tests. Chromium-based Opera verified the chart by mouse, keyboard and emulated touch, reminder links to saved records, the navigation routes, both locales, theme persistence, System theme changes and reduced motion. Desktop and emulated mobile screenshots were reviewed in Light and Dark. A restored test backup remained available offline, and a task saved offline was retained on reload. Safari and physical mobile devices were outside this verification run.

## M8.2 and M8.3 acceptance evidence

All 53 dependency-free tests passed. Chromium-based Opera verified Finance reporting and chart tooltips, Study links and progress, Vault collection filters, Calendar keyboard navigation across a year boundary, task completion and reopen, quick search and focus recovery, and Turkish reflow at 320 CSS pixels. Offline reload retained a test task completion and resolved a saved note through quick search. Desktop and emulated mobile screenshots were reviewed in Light and Dark. Safari, Firefox and physical mobile devices remain unverified.

## M8.5 release-readiness evidence

- All 53 automated tests passed. They cover Finance calculations, GPA, calendar recurrence, task states, search and reminders, both language catalogs, backup validation and migration compatibility, and service worker cache integrity and recovery.
- Chromium-based Opera verified the module views and interactions, keyboard navigation and focus recovery, light and dark themes at desktop and emulated mobile sizes, Turkish reflow at 320 CSS pixels, reduced motion, and offline search and task persistence. The run recorded no application console errors.
- A backup drill rejected a broken course-to-term reference and preserved all current records. An exported backup restored into a clean browser context with equivalent records in all 16 exported stores.
- The macOS WebKit smoke test rendered every app route and verified IndexedDB backup restore, preference writes and export in an isolated view. Safari itself remains unverified because its WebDriver setting was disabled. Firefox, physical iOS and Android devices, and native Safari installation remain unverified.
- Privacy checks observed only first-party requests during recovery. Cache Storage held 39 app assets. The release files total about 319 kB uncompressed. A local Node smoke check of quick search over 10,000 synthetic notes took 7–16 ms per warmed query. Mobile and slow-device performance still need coverage.
- The release review found no confirmed application defects requiring changes. Plain-text backups, browser storage eviction, the first-load connection requirement and browser-dependent installation remain documented in the README. The verified Chromium workflows are ready for release review. Full cross-browser readiness remains open.

## M8.6 acceptance evidence

All 55 automated tests passed. Opera verified explicit notification permission handling with a test double, selected reminder intervals, generic notification content, and dismissal on disable. Its native service worker also registered notifications, retained one set across reload, and removed them on disable. Browser regressions covered both themes, English and Turkish, 320 CSS pixel reflow, and offline persistence. Targeted visual review covered budget warnings, chart axes, Study trends, Calendar title disclosure and compact Turkish task progress. OS banners, system permission prompts, Safari, Firefox and physical mobile devices remain unverified.

The M8.6 notification follow-up fixed dropped overlapping checks and replaced premature delivery marks with retryable reservations. All 56 automated tests passed. Opera registered a notification for a newly created due-today task, retried a simulated rejection, resumed delivery when the page became visible and kept accepted reminders deduplicated across reload. The Settings test verified service-worker acceptance and rejection. macOS banner presentation remains unverified.


## M9.2 release verification

The shared export and import limit is 64 MiB. Opera exported an 11,224,364-byte backup through Settings and restored all 16 stores in a clean browser context. A malformed file left existing data intact. An injected IndexedDB duplicate-key write aborted the restore and preserved the full destination snapshot. Retrying the restore succeeded.

## M9.3 release verification

All 60 automated tests passed. Opera displayed the warning for a workspace near 64 MiB, admitted only one of two concurrent writes at the boundary, and accepted another write after a deletion freed space. Large backup round trip, failed-write rollback, migration, offline persistence and responsive checks passed. The README screenshots come from the local app with synthetic data. Publication remains pending approval.
