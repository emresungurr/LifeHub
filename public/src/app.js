import { checkNotifications, notificationSettings, saveNotificationSettings, sendTestNotification } from "./modules/workspace/notifications.js";
import en from "./locales/en.js";
import tr from "./locales/tr.js";
import { BACKUP_LIMIT, backupFile, initialPreferences, readBackup } from "./core/backup.js";
import { exportSnapshot, getState, openStorage, restoreSnapshot, savePreference } from "./core/storage.js";
import { watchOffline } from "./core/offline.js";
import { watchInstallation } from "./core/install.js";
import { localDate, validDate } from "./modules/finance/model.js";
import { changeFinance } from "./modules/finance/repository.js";
import { categoryOptions, financeForm, financePage, financeViews } from "./modules/finance/view.js";
import { mountStudy } from "./modules/study/controller.js";
import { mountVault } from "./modules/vault/controller.js";
import { mountPlanner } from "./modules/planner/controller.js";
import { findSource, readRoute, searchModules } from "./modules/workspace/model.js";
import { remindersPage, searchPage, workspaceResults } from "./modules/workspace/view.js";
import { el, restoreContent, settingsPage, shell } from "./ui.js";

import { mountPalette } from "./modules/workspace/palette.js";
import { homePage } from "./modules/workspace/home.js";

const catalogs = { en, tr };
const root = document.querySelector("#app");
const announcement = document.querySelector("#announcement");
const dialog = el("dialog", { "aria-labelledby": "restore-title", "aria-describedby": "restore-summary" });
const financeDialog = el("dialog", { "aria-labelledby": "finance-dialog-title", class: "finance-dialog" });
const backupInput = el("input", { id: "backup-file", type: "file", accept: ".json,application/json", hidden: true });
const themeColor = document.querySelector('meta[name="theme-color"]');
const systemDark = matchMedia("(prefers-color-scheme: dark)");
document.body.append(dialog, financeDialog, backupInput);

const defaultPreferences = initialPreferences(navigator.languages);
let stored = { preferences: defaultPreferences, dataRevision: -1 };
let database;
let storage = "loading";
let offline = "preparing";
let installation = "guide";
let pwaBusy = false;
let pwaNotice;
let pwaDestination = location.hash === "#/settings/pwa";
let { route, target } = readRoute(location.hash);
let revealPending = Boolean(target);
const searchOptions = { query: "", module: "all" };
let menuOpen = false;
let rail = false;
try { rail = localStorage.getItem("lifehub.nav.compact") === "true"; } catch { /* Optional presentation preference. */ }
let chartRange = 6;
let busy = false;
let notice;
let preview;
let channel;
let financeView = "overview";
let financeMonth = localDate().slice(0, 7);
let financeDraft;
let financeMessage;
let renderedDate;
const study = mountStudy(root, () => ({
  active: route === "study", database, study: database ? stored.study : undefined,
  generation: stored.restoreGeneration, locale: stored.preferences.locale, text: catalogs[stored.preferences.locale],
  today: renderedDate, loading: storage === "loading",
}), render, async () => {
  channel?.postMessage("changed");
  await refreshState();
}, message => { announcement.textContent = message; });

const vault = mountVault(root, () => ({
  active: route === "vault", database, vault: database ? stored.vault : undefined,
  generation: stored.restoreGeneration, locale: stored.preferences.locale, text: catalogs[stored.preferences.locale],
  loading: storage === "loading",
}), render, async () => {
  channel?.postMessage("changed");
  await refreshState();
}, message => { announcement.textContent = message; });

const planner = mountPlanner(root, () => ({
  route, database, planner: database ? stored.planner : undefined, study: stored.study, finance: stored.finance,
  generation: stored.restoreGeneration, locale: stored.preferences.locale, text: catalogs[stored.preferences.locale],
  today: renderedDate, loading: storage === "loading",
}), render, async () => {
  channel?.postMessage("changed");
  await refreshState();
}, message => { announcement.textContent = message; });

const palette = mountPalette(workspaceContext, (href, query) => {
  if (query !== undefined) Object.assign(searchOptions, { query, module: "all" });
  if (location.hash === href) changedRoute();
  else location.hash = href;
}, focusKey => {
  if (focusKey) focusControl(root, focusKey);
  else if (!root.contains(document.activeElement)) root.querySelector("#page-title")?.focus({ preventScroll: true });
});

function workspaceContext() {
  const { locale } = stored.preferences;
  return {
    snapshot: database && stored.dataRevision >= 0 ? stored : undefined,
    options: searchOptions, text: catalogs[locale], locale, today: renderedDate, loading: storage === "loading",
  };
}

function prepareSource(record) {
  if (!record) return;
  const { store, date } = target;
  if (route === "finance") {
    financeView = store;
    if (store === "transactions") financeMonth = record.date.slice(0, 7);
    else if (store === "budgets") financeMonth = record.month;
  } else if (route === "study") study.reveal(store);
  else if (route === "vault") vault.reveal(store);
  else planner.reveal(store, record, date);
}

function updateThemeColor() {
  const { theme } = stored.preferences;
  themeColor.content = theme === "dark" || (theme === "system" && systemDark.matches) ? "#161719" : "#F7F4EE";
}

let notificationError = false;
let permissionPending = false;
let notificationTestPending = false;
let notificationTestResult;
function reconcileNotifications() {
  const { locale } = stored.preferences;
  void checkNotifications(database, localDate(), catalogs[locale], locale);
}

function render(focusKey) {
  const preferences = stored.preferences;
  const text = catalogs[preferences.locale];
  const active = focusKey ?? document.activeElement?.dataset.focus;
  const activeSource = focusKey ? undefined : document.activeElement?.dataset.source;
  document.documentElement.lang = preferences.locale;
  document.documentElement.dataset.theme = preferences.theme;
  updateThemeColor();
  document.title = `${text[route]} · LifeHub`;
  renderedDate = localDate();
  const workspace = workspaceContext();
  reconcileNotifications();
  const record = workspace.snapshot && findSource(stored, target);
  const revealNow = revealPending && Boolean(workspace.snapshot);
  if (revealNow) {
    revealPending = false;
    prepareSource(record);
  }

  const body = route === "home" ? homePage(workspace, storage, offline, chartRange)
    : route === "settings" ? settingsPage({
      text, preferences, storage, offline, installation, pwaBusy, pwaNotice, notice, busy,
      notifications: notificationSettings(), notificationError, permissionPending, notificationTestPending, notificationTestResult,
      canWrite: Boolean(database),
      canPersist: typeof navigator.storage?.persist === "function",
    }) : route === "finance" ? financePage({
      finance: stored.finance, text, locale: preferences.locale, view: financeView, month: financeMonth,
      today: renderedDate, canWrite: Boolean(database), loading: storage === "loading", notice: financeMessage,
    }) : route === "study" ? study.page()
      : route === "vault" ? vault.page()
        : route === "search" ? searchPage(workspace)
          : route === "reminders" ? remindersPage(workspace) : planner.page();
  if (target && workspace.snapshot && !record) {
    body.firstElementChild.after(el("p", { class: "feedback error workspace-missing", role: "status" }, text.integration.recordMissing));
  }
  const capacity = workspace.snapshot?.backupCapacity;
  if (capacity && capacity.bytes >= BACKUP_LIMIT * 0.8) {
    const usage = new Intl.NumberFormat(preferences.locale, { maximumFractionDigits: 1 })
      .format(capacity.bytes / 1024 ** 2);
    const message = capacity.bytes > BACKUP_LIMIT ? text.backupCapacityOver : text.backupCapacityWarning;
    body.firstElementChild.after(el("p", { class: "backup-warning backup-capacity-warning", role: "status" },
      message.replace("{used}", usage), route !== "settings" ? el("a", { href: "#/settings" }, text.backups) : null));
  }
  body.dataset.view = route;
  root.dataset.rail = String(rail);
  root.replaceChildren(...shell({ route, text, body, menuOpen, rail }));

  palette.refresh();
  const destination = pwaDestination ? root.querySelector("#pwa-settings")
    : record && revealNow ? root.querySelector(`[data-source="${target.store}:${target.id}"]`) : null;
  pwaDestination = false;
  if (destination) {
    destination.tabIndex = -1;
    destination.scrollIntoView({ block: "nearest" });
    destination.focus({ preventScroll: true });
  } else if (!dialog.open && !financeDialog.open && !study.isOpen() && !vault.isOpen() && !planner.isOpen() && !palette.isOpen()) {
    if (active) focusControl(root, active);
    else if (activeSource) {
      const previous = root.querySelector(`[data-source="${activeSource}"]`);
      if (previous) {
        previous.tabIndex = -1;
        previous.focus({ preventScroll: true });
      }
    }
  }
  return Boolean(destination);
}

function focusControl(container, key) {
  container.querySelector(`[data-focus="${key}"]`)?.focus({ preventScroll: true });
}

function showNotice(key, error = false, focusKey) {
  notice = { key, error };
  render(focusKey);
  if (!error) announcement.textContent = catalogs[stored.preferences.locale][key];
}

function errorCode(error, fallback) {
  if (error.name === "QuotaExceededError") return "quotaError";
  return error.code && typeof error.code === "string" ? error.code : fallback;
}

function changedRoute() {
  palette.leave();
  if (route === "study") study.leave();
  if (route === "vault") vault.leave();
  if (route === "calendar" || route === "tasks") planner.leave();
  if (dialog.open && !busy) dialog.close();
  if (financeDialog.open && !busy) financeDialog.close();
  ({ route, target } = readRoute(location.hash));
  pwaDestination = location.hash === "#/settings/pwa";
  pwaNotice = undefined;
  revealPending = Boolean(target);
  notice = undefined;
  financeMessage = undefined;
  menuOpen = false;
  window.scrollTo(0, 0);
  if (!render()) document.querySelector("#page-title").focus({ preventScroll: true });
}

function acceptState(next) {
  if (next.dataRevision >= stored.dataRevision) stored = next;
}

async function refreshState() {
  if (!database) return;
  try {
    const next = await getState(database);
    if (next.dataRevision > stored.dataRevision) {
      acceptState(next);
      render();
    }
  } catch {
    if (database) showNotice("storageError", true);
  }
}

async function storagePersistence() {
  if (!database) return;
  let persistent = false;
  try {
    persistent = Boolean(await navigator.storage?.persisted?.());
  } catch {
    // Some profiles restrict this query while still allowing IndexedDB.
  }
  const next = persistent ? "persistent" : "standard";
  if (database && storage !== next) {
    storage = next;
    render();
  }
}

function storageStatus(value) {
  database = undefined;
  storage = value;
  render();
}

async function bootStorage() {
  try {
    database = await openStorage({ onStatus: storageStatus });
    acceptState(await getState(database));
    if (typeof BroadcastChannel === "function") {
      channel = new BroadcastChannel("lifehub-preferences");
      channel.onmessage = refreshState;
    }
    await storagePersistence();
  } catch (error) {
    if (storage !== "reload") storageStatus(error.name === "VersionError" ? "reload" : "unavailable");
  }
}

async function changePreference(input) {
  if (!database || busy) return;
  busy = true;
  let failure;
  try {
    await savePreference(database, input.name, input.value, stored);
    acceptState(await getState(database));
    channel?.postMessage("changed");
  } catch (error) {
    failure = errorCode(error, "storageError");
    if (failure === "preferenceConflict") await refreshState();
  } finally {
    busy = false;
    showNotice(failure ?? "saved", Boolean(failure), input.dataset.focus);
  }
}

async function requestPersistence() {
  if (busy || !database) return;
  if (typeof navigator.storage?.persist !== "function") {
    showNotice("persistenceUnsupported");
    return;
  }
  busy = true;
  let granted = false;
  try {
    granted = await navigator.storage.persist();
  } catch {
    // Keep backup available when the browser denies or rejects the request.
  } finally {
    busy = false;
  }
  if (database && granted) storage = "persistent";
  showNotice(granted ? "persistenceGranted" : "persistenceDenied", false, "persist");
  if (granted) root.querySelector(".feedback")?.focus();
}

function openPreview() {
  dialog.replaceChildren(...restoreContent(
    catalogs[stored.preferences.locale], stored.preferences.locale, preview.backup, preview.notice, busy,
  ));
  if (!dialog.open) dialog.showModal();
  focusControl(dialog, "cancel");
}

async function selectBackup(file) {
  if (!database || busy) return;
  busy = true;
  let failure;
  try {
    const backup = await readBackup(file);
    const current = await getState(database);
    acceptState(current);
    if (route === "settings") preview = { backup, revision: current.dataRevision };
  } catch (error) {
    failure = errorCode(error, "storageError");
  } finally {
    busy = false;
  }
  if (failure) showNotice(failure, true, "import");
  else if (preview) {
    notice = undefined;
    render("import");
    openPreview();
  }
}

function reportBackup(key, error = false) {
  if (dialog.open && preview) {
    preview.notice = { key, error };
    openPreview();
    if (!error) announcement.textContent = catalogs[stored.preferences.locale][key];
  } else {
    showNotice(key, error, "export");
  }
}

async function downloadBackup() {
  if (!database || busy) return;
  busy = true;
  let failure;
  try {
    const { blob, name } = backupFile(await exportSnapshot(database));
    const url = URL.createObjectURL(blob);
    const download = el("a", { href: url, download: name });
    document.body.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  } catch (error) {
    failure = errorCode(error, "exportError");
  } finally {
    busy = false;
  }
  reportBackup(failure ?? "exported", Boolean(failure));
}

async function applyRestore() {
  if (!database || !preview || busy) return;
  busy = true;
  let failure;
  let refreshed = false;
  try {
    await restoreSnapshot(database, preview.backup, preview.revision);
  } catch (error) {
    failure = errorCode(error, "restoreError");
  }
  if (failure === "restoreConflict") {
    try {
      const current = await getState(database);
      preview.revision = current.dataRevision;
      acceptState(current);
      refreshed = true;
    } catch {
      failure = "storageError";
    }
  }
  if (!failure) {
    channel?.postMessage("changed");
    await refreshState();
  }
  busy = false;
  if (!failure) {
    dialog.close();
    showNotice("restored", false, "import");
  } else if (refreshed) {
    render();
    reportBackup(failure, true);
  } else {
    dialog.close();
    showNotice(failure, true, "import");
  }
}

function financeDetails(control) {
  const { finance: action, store, record: id, focus } = control.dataset;
  const record = id ? stored.finance[store]?.find(item => item.id === id) : undefined;
  if (id && !record) return null;
  return {
    action: action === "new" || action === "edit" ? "save" : action,
    store, record, focus, generation: stored.restoreGeneration,
    currency: stored.finance.financePreferences[0].currency,
    hadPayment: Boolean(record && stored.finance.transactions.some(entry => entry.subscriptionId === record.id)),
  };
}

function financeStatus(key, error = false, focus) {
  financeMessage = { key, error };
  render(focus);
  if (!error) announcement.textContent = catalogs[stored.preferences.locale].money[key];
}

async function submitFinance(details, input) {
  if (!database || busy) return;
  busy = true;
  const submit = financeDialog.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  let failure;
  try {
    await changeFinance(database, {
      action: details.action, store: details.store, entry: details.record, input, currency: input.currency,
    }, details.generation, details.currency);
    channel?.postMessage("changed");
    await refreshState();
  } catch (error) {
    failure = errorCode(error, "storageError");
    if (failure === "financeConflict" || failure === "currencyLocked") await refreshState();
  } finally {
    busy = false;
    if (submit) submit.disabled = false;
  }
  if (failure && financeDialog.open) {
    const alert = financeDialog.querySelector("[data-finance-error]");
    const words = catalogs[stored.preferences.locale].money;
    alert.textContent = words.errors[failure] ?? words.errors.storageError;
    alert.hidden = false;
    alert.focus();
    return;
  }
  if (financeDialog.open) financeDialog.close();
  const messages = { pay: "paymentSaved", delete: "deleted", currency: "currencySaved" };
  financeStatus(failure ?? messages[details.action] ?? "saved", Boolean(failure), details.focus);
}

function handleFinanceAction(control) {
  if (!database || busy || route !== "finance") return;
  if (control.dataset.finance === "view") {
    if (!financeViews.includes(control.dataset.value)) return;
    financeView = control.dataset.value;
    financeMessage = undefined;
    render(control.dataset.focus);
    return;
  }
  const details = financeDetails(control);
  if (!details) return;
  if (details.action === "toggle") {
    void submitFinance(details, {});
    return;
  }
  financeDraft = details;
  const { locale } = stored.preferences;
  financeDialog.lang = locale;
  financeDialog.replaceChildren(...financeForm(catalogs[locale], locale, details, localDate(), financeMonth));
  financeDialog.showModal();
}

async function handlePwaAction(action) {
  if (pwaBusy || route !== "settings") return;
  pwaBusy = true;
  let result;
  try {
    if (action === "pwa-install") {
      if (!await requestInstallation()) result = { key: "pwaInstallError", error: true };
    } else {
      const checking = action === "pwa-check";
      pwaNotice = { key: checking ? "pwaChecking" : "pwaRepairing" };
      render();
      const success = await (checking ? offlineControl?.checkForUpdate() : offlineControl?.repair());
      result = { key: checking ? success ? "pwaUpdated" : "pwaUpdateError"
        : success ? "pwaRepaired" : "pwaRepairError", error: !success };
    }
  } finally {
    pwaBusy = false;
    if (route === "settings") {
      pwaNotice = result;
      render(offline === "incomplete" && action === "pwa-repair" ? action : "pwa-status");
    }
  }
}

function handleAction(event) {
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (!action) return;
  if (action === "skip") {
    event.preventDefault();
    document.querySelector("#main").focus();
  } else if (action === "menu") {
    menuOpen = !menuOpen;
    render("menu");
  } else if (action === "rail") {
    rail = !rail;
    try { localStorage.setItem("lifehub.nav.compact", String(rail)); } catch { /* This session still works. */ }
    render("rail");
  } else if (action === "range-3" || action === "range-6") {
    chartRange = Number(action.slice(-1));
    render(action);
  } else if (action === "import") {
    backupInput.click();
  } else if (action === "export") {
    void downloadBackup();
  } else if (action.startsWith("pwa-")) {
    void handlePwaAction(action);
  } else if (action === "notification-test") {
    if (notificationTestPending) return;
    notificationTestPending = true;
    notificationTestResult = undefined;
    render(action);
    void sendTestNotification(catalogs[stored.preferences.locale].notifications).then(result => {
      notificationTestResult = result;
      notificationTestPending = false;
      if (route === "settings") render();
    });
  } else if (action === "notification-permission") {
    if (permissionPending) return;
    permissionPending = true;
    void (async () => {
      try { await Notification.requestPermission(); }
      catch { notificationError = true; }
      finally { permissionPending = false; render(notificationSettings().permission === "default" ? action : "notification-enabled"); }
    })();
  } else if (action === "persist") {
    void requestPersistence();
  } else if (action === "reload") {
    location.reload();
  } else if (action === "cancel" && !busy) {
    dialog.close();
  } else if (action === "restore") {
    void applyRestore();
  }
}

root.addEventListener("click", event => {
  const financeControl = event.target.closest("button[data-finance]");
  if (financeControl) {
    handleFinanceAction(financeControl);
    return;
  }
  if (event.target.closest('[data-action="quick-search"]') &&
      !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
    event.preventDefault();
    palette.open(event.target.closest("[data-focus]")?.dataset.focus);
    return;
  }
  handleAction(event);
  const anchor = event.target.closest('a[href^="#/"]');
  if (anchor?.hash === location.hash && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
    event.preventDefault();
    changedRoute();
  }
});
document.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey &&
      !event.isComposing && event.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
    event.preventDefault();
    palette.open(document.activeElement?.dataset.focus);
    return;
  }
  if (palette.isOpen() || event.key !== "Escape" || event.defaultPrevented) return;
  const calendarCell = matchMedia("(hover: hover)").matches && root.querySelector(".planner-calendar td:hover:has(.calendar-tooltip)");
  if (calendarCell && !calendarCell.hasAttribute("data-dismissed")) {
    calendarCell.dataset.dismissed = "";
    event.preventDefault();
    return;
  }
  const hoveredChartPoint = matchMedia("(hover: hover)").matches && root.querySelector(".chart-point:hover");
  if (hoveredChartPoint && !hoveredChartPoint.hasAttribute("data-dismissed")) {
    hoveredChartPoint.removeAttribute("data-selected");
    hoveredChartPoint.setAttribute("data-dismissed", "");
    return;
  }
  if (menuOpen && matchMedia("(max-width: 47.99rem)").matches) {
    menuOpen = false;
    render("menu");
  }
});
function updateWorkspaceSearch() {
  root.querySelector("#workspace-results")?.replaceWith(workspaceResults(workspaceContext()));
}

root.addEventListener("input", event => {
  if (event.target.id !== "workspace-query") return;
  searchOptions.query = event.target.value;
  updateWorkspaceSearch();
});
root.addEventListener("change", event => {
  const input = event.target;
  if (input.name === "notification-enabled" || input.name === "notification-offset") {
    const enabled = root.querySelector('[name="notification-enabled"]').checked;
    const offsets = Array.from(root.querySelectorAll('[name="notification-offset"]:checked'), option => Number(option.value));
    notificationError = !saveNotificationSettings({ enabled, offsets });
    render(input.dataset.focus);
  } else if (input.id === "workspace-module" && ["all", ...searchModules].includes(input.value)) {
    searchOptions.module = input.value;
    updateWorkspaceSearch();
  } else if (input.name === "locale" || input.name === "theme") {
    void changePreference(input);
  } else if (["report-month", "report-year"].includes(input.dataset.finance)) {
    const [year, month] = financeMonth.split("-");
    const selected = input.dataset.finance === "report-month"
      ? `${year}-${input.value}` : `${input.value.padStart(4, "0")}-${month}`;
    if (validDate(`${selected}-01`)) financeMonth = selected;
    financeMessage = undefined;
    render(input.dataset.focus);
  } else if (input.dataset.finance === "currency" && database && !busy) {
    void submitFinance(financeDetails(input), { currency: input.value });
  }
});
backupInput.addEventListener("change", () => {
  const file = backupInput.files[0];
  backupInput.value = "";
  if (file && route === "settings") void selectBackup(file);
});
dialog.addEventListener("click", handleAction);
dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
dialog.addEventListener("close", () => {
  if (!dialog.open) {
    preview = undefined;
    focusControl(root, "import");
  }
});
financeDialog.addEventListener("change", event => {
  if (event.target.name !== "kind") return;
  const category = financeDialog.querySelector('[name="category"]');
  const words = catalogs[financeDialog.lang].money;
  category.replaceChildren(...categoryOptions(words, event.target.value, category.value));
});
financeDialog.addEventListener("submit", event => {
  event.preventDefault();
  if (financeDraft) void submitFinance(financeDraft, Object.fromEntries(new FormData(event.target)));
});
financeDialog.addEventListener("click", event => {
  if (event.target.closest("[data-finance=cancel]") && !busy) financeDialog.close();
});
financeDialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
financeDialog.addEventListener("close", () => {
  if (financeDialog.open) return;
  const focus = financeDraft?.focus;
  financeDraft = undefined;
  if (route === "finance") {
    const control = focus && root.querySelector(`[data-focus="${focus}"]`);
    if (control && !control.disabled) focusControl(root, focus);
    else focusControl(root, `finance-${financeView}`);
  }
});
window.addEventListener("hashchange", changedRoute);
function reconcileWorkspace() {
  if (renderedDate !== localDate()) render();
  void refreshState().then(reconcileNotifications);
  void storagePersistence();
}
window.addEventListener("focus", reconcileWorkspace);
window.addEventListener("storage", event => {
  if (event.key === "lifehub.notifications") render();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") reconcileWorkspace();
});

render();
systemDark.addEventListener?.("change", updateThemeColor);
const requestInstallation = watchInstallation(value => {
  if (installation !== value) {
    installation = value;
    render();
  }
});
void bootStorage();
const offlineControl = watchOffline(value => {
  if (offline !== value) {
    offline = value;
    render();
  }
});

window.setInterval(() => {
  if (document.visibilityState !== "visible") return;
  if (renderedDate !== localDate()) render();
  else reconcileNotifications();
}, 30000);
