# LifeHub product definition

LifeHub gives one person a private place to plan their studies, manage recurring costs, and organize resources. It opens from a browser or supported installed PWA and works offline once the app files are cached. Personal records live in the user's browser storage. A portable backup lets the user move or recover their records.

## Target users

| User | Primary job |
| --- | --- |
| University student | Track courses and exam dates, estimate a weighted GPA against a selected scale, and log time spent studying. |
| Student or individual managing expenses | See upcoming bills, enter spending manually, and compare monthly spending with a budget. |
| Individual collecting reference material | Capture bookmarks and notes, organize them into collections, and retrieve them later. |

The MVP assumes a single user per browser profile, manual data entry, and either English or Turkish. A shared computer or browser profile can expose local records to other people with access to it.

## MVP scope

| Module | Included | First usable milestone |
| --- | --- | --- |
| Study | Terms, courses, credits, grade scale selection, weighted term and cumulative GPA, dated exams, manual study session logs | M3 |
| Finance | Subscriptions with trials and payment history, manual income and expenses, monthly and category budgets, upcoming and overdue views, and local spending charts | M2 |
| Vault | Bookmark URLs and plain-text notes, optional collections and tags, local title/content search | M4 |
| Calendar & Tasks | Unified month grid and agenda, personal events with basic recurrence, and standalone tasks with optional due dates and completion tracking | M5 |
| Workspace integration | Home summaries from saved records, local search across modules, and shared in-app reminders with source links | M6 |
| Foundation | Responsive navigation, local preferences, English/Turkish, system/light/dark theme, offline app shell, storage status and whole-app JSON backup and restore | M1, extended as modules ship |

## Core behavior

- **Study.** Show GPA on the selected scale alongside the credits included. Exclude ungraded courses from the GPA denominator and show an empty state when no eligible courses exist. Accept manual grades using one of two built-in 4.0 scales and identify GPA as an estimate because institution policies differ.
- **Finance.** Use one ledger currency for all financial amounts, starting with TRY. Income, expenses and cash flow follow the reporting month. Count recorded expenses in budget actuals. A trial is scheduled to end on the first charge date. Recording an actual payment creates an expense and advances the next due date together. Overdue status is based on the current date.
- **Vault.** Saving a bookmark stores its address and the user's text. Opening the destination is a deliberate action and may require a connection. Search runs against local records and can be narrowed by item type and collection. Untagged and unfiled items are supported. Deleting a collection keeps its items. Notes and bookmark metadata remain available offline.
- **Calendar & Tasks.** Show Study exams, projected Finance renewals, task deadlines, and personal events on the same calendar. Edit each linked record in its source module. Personal events can recur weekly, monthly or yearly. Tasks can be completed and reopened. An incomplete task becomes overdue after its local due date.
- **Data ownership.** Provide a user-triggered, human-readable backup and a validated restore with a preview and explicit confirmation. Explain the local storage scope before users rely on it.

- **Workspace.** Home shows summaries from the existing modules. Search finds saved records by title and relevant details. Shared reminders show overdue tasks and subscriptions, today’s items, and scheduled items over the following seven days. Open a result or reminder to reach the corresponding source record.

M8.6 adds optional native notifications for upcoming renewals, free-trial expirations, exams, task deadlines and personal events while LifeHub is visible. In-app reminders remain available independently of browser permission.

## Later scope

LifeHub can be installed through supported browsers. The app caches its first-party files for offline use and keeps data in browser storage. The Settings screen explains installation, offline readiness, updates and repair.

Cloud accounts and sync, collaboration, bank feeds, currency conversion, automatic imports from school systems, link fetching or archival, attachments, institution-specific GPA policies, and closed-app notification delivery are outside the MVP. Additional integrations must fit the zero-cost and privacy constraints before being proposed for implementation.

## MVP release criteria

- A user can complete each core module workflow and recover data from an exported backup in a second test profile.
- After the app has cached successfully, the three core workflows operate offline and survive a reload.
- Data entry and recovery work on supported desktop and mobile browsers with a keyboard where available, in English and Turkish, and in both themes.
- No workflow requires an account, remote API call, recurring fee, or external asset fetch.
