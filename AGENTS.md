# LifeHub project instructions

LifeHub is an offline-first, local-first personal organizer for Study, Finance, and Vault. [PRODUCT.md](PRODUCT.md) defines product scope, [ROADMAP.md](ROADMAP.md) defines approval gates, [ARCHITECTURE.md](ARCHITECTURE.md) owns technical and data contracts, and [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) owns the interface conventions.

## Cost and dependencies

- Use native HTML, CSS, JavaScript ES modules, IndexedDB, and browser PWA APIs. Serve first-party static files directly. Use system fonts and original or locally stored project assets.
- Keep the app free to build and use. Paid APIs, services, hosting and databases are outside the approved baseline, as are additional AI credits, external runtime APIs and CDN assets. Explicit user approval is required before introducing any paid feature or third-party package or framework. Optional free static hosting must remain replaceable and outside the data path.
- Use tools already available on the development machine where practical. Keep the app runnable without a build step, service account, secrets, or package installation.

## Milestone rules

- Work within the approved milestone and stop at its acceptance gate. Obtain explicit approval before beginning the next milestone. Keep current status and scope in the roadmap.
- Ship only usable controls and truthful status. When a feature is pending, use neutral text or leave the entry point out. Use synthetic data in examples and tests.
- Keep source, documentation, and test fixtures in Git. Keep personal records, exports, local environment files, and credentials out of Git.

## Data and quality

- Keep records in IndexedDB and app assets in Cache Storage. Never transmit personal content by default. Treat imported records and user content as untrusted and render text safely.
- Version database migrations and backup formats separately. Use transactions for related writes, upgrades, and restore. Preserve data through upgrades and surface storage failures clearly.
- Preserve keyboard operation, visible focus, semantic markup, mobile reflow, and light/dark themes. Put user-facing strings in English and Turkish catalogs and use locale-aware formatting while storing locale-neutral values.
- Verify rules and migrations with dependency-free tests where practical. Check real-browser offline startup, persistence, restore, and keyboard flow for relevant changes. Report the browsers and checks actually exercised.
