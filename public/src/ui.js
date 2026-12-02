const sprite = new URL("../assets/icons/ui.svg", import.meta.url);
const logo = new URL("../assets/icons/lifehub.svg", import.meta.url);
const svgNS = "http://www.w3.org/2000/svg";

export const modules = ["finance", "study", "vault", "calendar", "tasks"];

export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value !== null && value !== false && value !== undefined) {
      node.setAttribute(key, value === true ? "" : value);
    }
  }
  node.append(...children.flat().filter(child => child !== null && child !== undefined));
  return node;
}

export function icon(name, className = "icon") {
  const node = document.createElementNS(svgNS, "svg");
  node.setAttribute("class", className);
  node.setAttribute("aria-hidden", "true");
  node.setAttribute("focusable", "false");
  node.setAttribute("fill", "none");
  node.setAttribute("stroke", "currentColor");
  node.setAttribute("stroke-width", "1.65");
  node.setAttribute("stroke-linecap", "round");
  node.setAttribute("stroke-linejoin", "round");
  const use = document.createElementNS(svgNS, "use");
  use.setAttribute("href", `${sprite.href}#${name}`);
  node.append(use);
  return node;
}

function button(text, action, { kind = "secondary", glyph, disabled = false } = {}) {
  return el("button", {
    type: "button", class: `button ${kind}`, "data-action": action, "data-focus": action, disabled,
  }, glyph ? icon(glyph) : null, text);
}

function navLink(name, route, text) {
  const selected = name === route;
  const search = name === "search";
  return el("a", {
    class: "nav-link", href: `#/${name}`, "aria-current": selected ? "page" : null, "data-focus": `nav-${name}`, title: text[name],
    "data-action": search ? "quick-search" : null, "aria-haspopup": search ? "dialog" : null, "aria-keyshortcuts": search ? "Control+K Meta+K" : null,
  }, icon(name), el("span", { class: "nav-copy" }, text[name]),
    search ? el("kbd", { class: "shortcut-hint nav-shortcut", "aria-hidden": "true" }, text.experience.shortcut) : null);
}

export function shell({ route, text, body, menuOpen, rail }) {
  return [
    el("a", { href: "#main", class: "skip", "data-action": "skip" }, text.skip),
    el("aside", { class: "sidebar" },
      el("div", { class: "sidebar-top" },
        el("a", { href: "#/home", class: "brand", "data-focus": "brand", title: "LifeHub" },
          el("img", { src: logo.href, width: 36, height: 36, alt: "" }), el("span", { class: "brand-copy" }, "LifeHub")),
        route === "home" ? null : el("button", { type: "button", class: "mobile-search button secondary",
          "data-action": "quick-search", "data-focus": "mobile-search",
          "aria-haspopup": "dialog", "aria-keyshortcuts": "Control+K Meta+K", "aria-label": text.search }, icon("search")),
        el("button", {
          type: "button", class: "menu-toggle", "aria-controls": "main-nav",
          "aria-expanded": String(menuOpen), "data-action": "menu", "data-focus": "menu",
        }, icon(menuOpen ? "close" : "menu"), text.menu),
      ),
      el("nav", { id: "main-nav", "aria-label": text.navigation, class: menuOpen ? "is-open" : "" },
        el("div", { class: "nav-group" },
          navLink("home", route, text), navLink("search", route, text), navLink("reminders", route, text)),
        el("div", { class: "nav-group" },
          el("div", { class: "nav-label" }, text.workspace),
          modules.map(name => navLink(name, route, text))),
        el("div", { class: "nav-bottom" }, navLink("settings", route, text),
          el("button", { type: "button", class: "nav-link rail-toggle", "aria-controls": "main-nav",
            "data-action": "rail", "data-focus": "rail", title: rail ? text.dashboard.expandNav : text.dashboard.collapseNav },
            icon(rail ? "expand" : "collapse"),
            el("span", { class: "nav-copy" }, rail ? text.dashboard.expandNav : text.dashboard.collapseNav))),
      ),
    ),
    el("div", { class: "content" }, body),
  ];
}

export function pageHeader(title, description, extra = null) {
  return el("header", { class: "page-heading" },
    el("div", {},
      el("h1", { id: "page-title", tabindex: "-1" }, title),
      el("p", { class: "intro" }, description)),
    extra);
}

export function page(...content) {
  return el("main", { id: "main", tabindex: "-1", "aria-labelledby": "page-title" }, ...content);
}

export function status(value, positive = false) {
  return el("span", { class: positive ? "status positive" : "status" },
    el("span", { class: "status-dot", "aria-hidden": "true" }), value);
}

function storageHint(text, storage) {
  if (storage === "blocked") return text.storageBlockedHint;
  if (storage === "reload") return text.storageReloadHint;
  if (storage === "unavailable") return text.storageUnavailableHint;
  return text.storageHint;
}

function offlineHint(text, offline) {
  if (offline === "ready") return text.offlineReadyHint;
  if (offline === "update") return text.offlineUpdateHint;
  if (offline === "preparing") return text.offlinePreparingHint;
  if (offline === "incomplete") return text.offlineIncompleteHint;
  return text.offlineUnavailableHint;
}

export function feedback(text, message) {
  return message ? el("p", {
    class: `feedback ${message.error ? "error" : ""}`,
    role: message.error ? "alert" : null,
    tabindex: "-1",
  }, text[message.key]) : null;
}

function settingsSection(title, glyph, className, ...content) {
  return el("section", { class: `panel settings-section ${className}` },
    el("h2", { class: "settings-title" }, el("span", { class: "module-icon" }, icon(glyph)), title), ...content);
}

function pwaSection(text, offline, installation, pwaBusy, pwaNotice) {
  return el("section", { class: "panel settings-section settings-pwa", id: "pwa-settings", tabindex: "-1", "data-focus": "pwa-panel", "aria-labelledby": "pwa-heading" },
    el("h2", { id: "pwa-heading", class: "settings-title" }, el("span", { class: "module-icon" }, icon("download")), text.pwaTitle),
    el("div", { class: "setting-details pwa-details" },
      el("div", {}, el("h3", {}, text.offlineLabel),
        el("div", { tabindex: "-1", "data-focus": "pwa-status" }, status(text.offline[offline], offline === "ready")),
        el("p", { class: "muted" }, offlineHint(text, offline)),
        el("div", { class: "button-group" },
          offline !== "unsupported" ? button(text.checkUpdate, "pwa-check", { disabled: pwaBusy }) : null,
          offline === "incomplete" ? button(text.repairOffline, "pwa-repair", { disabled: pwaBusy }) : null),
        pwaNotice?.error ? feedback(text, pwaNotice)
          : pwaNotice ? el("p", { class: "feedback", role: "status" }, text[pwaNotice.key]) : null),
      el("div", {}, el("h3", {}, text.installTitle),
        installation === "standalone" ? el("p", { class: "muted" }, text.standaloneHint)
          : installation === "installed" ? el("p", { class: "muted" }, text.installedHint)
            : el("div", {},
              installation === "offer" ? button(text.installAction, "pwa-install", { kind: "primary", disabled: pwaBusy })
                : el("p", { class: "muted" }, text.installTip),
              el("details", { class: "install-guide" }, el("summary", {}, text.installGuide),
                el("ul", {}, el("li", {}, text.installIOS), el("li", {}, text.installMac)))),
        el("p", { class: "muted" }, text.installStorage)),
    ));
}

function notificationSection(text, state, error, pending, testPending, testResult) {
  const words = text.notifications;
  return settingsSection(words.title, "reminders", "settings-notifications",
    el("p", { class: "muted" }, words.description),
    el("p", { class: "small", role: "status" }, words[state.permission]),
    state.permission === "default" ? button(words.allow, "notification-permission", { disabled: pending }) : null,
    state.permission === "granted" ? el("button", { type: "button", class: "button secondary",
      "data-action": "notification-test", "data-focus": "notification-test", "aria-disabled": String(testPending) }, words.test) : null,
    el("p", { class: "small", role: "status" }, testPending ? words.testSending : words[testResult]),
    el("label", { class: "notification-option" },
      el("input", { type: "checkbox", name: "notification-enabled", checked: state.enabled, "data-focus": "notification-enabled" }),
      words.enable),
    el("fieldset", { class: "notification-options" }, el("legend", {}, words.when),
      [0, 1, 3, 7].map(offset => el("label", { class: "notification-option" },
        el("input", { type: "checkbox", name: "notification-offset", value: offset, checked: state.offsets.includes(offset),
          "data-focus": `notification-offset-${offset}` }), words.offsets[offset]))),
    error ? el("p", { class: "feedback error", role: "alert" }, words.error) : null);
}

export function settingsPage({ text, preferences, storage, offline, installation, pwaBusy, pwaNotice, canWrite, canPersist, busy, notice, notifications, notificationError, permissionPending, notificationTestPending, notificationTestResult }) {
  const disabled = !canWrite || busy;
  return page(
    pageHeader(text.settings, text.settingsIntro),
    el("div", { class: "settings-grid" },
      settingsSection(text.appearance, "sun", "settings-appearance",
        el("p", { class: "muted" }, text.appearanceSummary),
        el("fieldset", { class: "theme-picker", disabled },
          el("legend", { class: "sr-only" }, text.theme),
          ["system", "light", "dark"].map((name, index) =>
            el("label", { class: "theme-option" },
              el("input", {
                type: "radio", name: "theme", value: name, checked: preferences.theme === name,
                "data-focus": `theme-${name}`,
              }),
              el("span", { class: `theme-preview theme-preview-${name}` },
                el("i", { class: "theme-swatch", "aria-hidden": "true" }),
                el("span", { class: "theme-caption" }, icon(["monitor", "sun", "moon"][index]), text.themes[name])),
            ))),
      ),
      settingsSection(text.language, "note", "settings-language",
        el("label", { class: "muted language-label", for: "language" }, text.languageSummary),
        el("select", { id: "language", name: "locale", "aria-label": text.language, "data-focus": "locale", disabled },
          el("option", { value: "en", lang: "en", selected: preferences.locale === "en" }, "English"),
          el("option", { value: "tr", lang: "tr", selected: preferences.locale === "tr" }, "Türkçe"),
        ),
      ),
      settingsSection(text.localTitle, "shield", "settings-localTitle",
        el("div", { class: "setting-details" },
          el("div", {}, el("h3", {}, text.storageLabel), status(text.storage[storage], storage === "persistent"),
            el("p", { class: "muted" }, storageHint(text, storage)),
            storage === "standard" && canPersist ? button(text.persistentAction, "persist", { disabled }) : null,
            ["reload", "unavailable"].includes(storage) ? button(text.reload, "reload") : null,
          ),
        ),
      ),
      pwaSection(text, offline, installation, pwaBusy, pwaNotice),
      notificationSection(text, notifications, notificationError, permissionPending, notificationTestPending, notificationTestResult),
      settingsSection(text.backups, "upload", "settings-backups",
        el("p", { class: "muted" }, text.backupSummary),
        el("p", { class: "backup-warning" }, icon("shield"), text.unencrypted),
        el("div", { class: "button-group" },
          button(text.export, "export", { kind: "primary", glyph: "download", disabled }),
          button(text.import, "import", { glyph: "upload", disabled })),
        el("p", { class: "muted small" }, text.importHint),
      ),
      feedback(text, notice),
    ),
  );
}

export function restoreContent(text, locale, backup, notice, busy) {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" })
    .format(new Date(backup.exportedAt));
  const financeCount = ["subscriptions", "transactions", "budgets"]
    .reduce((count, name) => count + (backup.stores[name]?.length ?? 0), 0);
  const studyCount = ["terms", "courses", "exams", "studySessions"]
    .reduce((count, name) => count + (backup.stores[name]?.length ?? 0), 0);
  const vaultCount = ["collections", "bookmarks", "notes"]
    .reduce((count, name) => count + (backup.stores[name]?.length ?? 0), 0);
  const plannerCount = ["calendarEvents", "tasks"]
    .reduce((count, name) => count + (backup.stores[name]?.length ?? 0), 0);
  const warning = {
    1: text.legacyBackup, 2: text.legacyStudyBackup, 3: text.legacyVaultBackup, 4: text.legacyPlannerBackup,
  }[backup.schemaVersion];
  return [
    el("h2", { id: "restore-title" }, text.confirmTitle),
    el("p", { id: "restore-summary", class: "muted" }, text.confirmSummary),
    warning ? el("p", { class: "backup-warning" }, warning) : null,
    el("dl", { class: "preview" },
      el("div", {}, el("dt", {}, text.backupTime), el("dd", {}, date)),
      el("div", {}, el("dt", {}, text.preferenceCount),
        el("dd", {}, new Intl.NumberFormat(locale).format(backup.stores.settings.length))),
      el("div", {}, el("dt", {}, text.financeCount), el("dd", {}, new Intl.NumberFormat(locale).format(financeCount))),
      el("div", {}, el("dt", {}, text.studyCount), el("dd", {}, new Intl.NumberFormat(locale).format(studyCount))),
      el("div", {}, el("dt", {}, text.vaultCount), el("dd", {}, new Intl.NumberFormat(locale).format(vaultCount))),
      el("div", {}, el("dt", {}, text.plannerCount), el("dd", {}, new Intl.NumberFormat(locale).format(plannerCount))),
    ),
    feedback(text, notice),
    el("div", { class: "button-group" },
      button(text.export, "export", { glyph: "download", disabled: busy }),
      button(text.cancel, "cancel", { disabled: busy }),
      button(text.confirmRestore, "restore", { kind: "danger", disabled: busy }),
    ),
  ].filter(child => child !== null);
}
