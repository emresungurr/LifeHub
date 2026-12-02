import { getState, transaction } from "../../core/storage.js";
import { civilDayDistance, shiftCivilDay } from "../planner/model.js";
import { collectReminders } from "./model.js";

export const reminderOffsets = [0, 1, 3, 7];
const preferenceKey = "lifehub.notifications";
const tagPrefix = "lifehub-reminder-";

export function dueNotifications(snapshot, today, offsets, clock = "00:00") {
  const { today: current, upcoming } = collectReminders(snapshot, today);
  return [...current, ...upcoming].filter(entry => offsets.includes(civilDayDistance(today, entry.date))
    && (entry.date !== today || !entry.time || entry.time >= clock))
    .map(entry => ({ ...entry, tag: `${tagPrefix}${today}|${entry.key}|${entry.date}|${entry.trial ? "trial" : entry.source}` }));
}

export function notificationSettings() {
  let settings;
  try { settings = JSON.parse(localStorage.getItem(preferenceKey)); } catch { /* Default to disabled. */ }
  return {
    enabled: settings?.enabled === true,
    offsets: settings?.offsets instanceof Array ? reminderOffsets.filter(offset => settings.offsets.includes(offset)) : [0, 1],
    permission: globalThis.isSecureContext && typeof globalThis.Notification?.requestPermission === "function" ? Notification.permission : "unsupported",
  };
}

export function saveNotificationSettings(settings) {
  try {
    localStorage.setItem(preferenceKey, JSON.stringify({ enabled: settings.enabled, offsets: settings.offsets }));
    return true;
  } catch { return false; }
}

function updateHistory(database, today, update) {
  return transaction(database, ["meta"], "readwrite", (tx, done, guard) => {
    const store = tx.objectStore("meta");
    const request = store.get("native-reminders");
    request.onsuccess = guard(() => {
      const cutoff = shiftCivilDay(today, -14) ?? "0001-01-01";
      const tags = new Set((request.result?.tags ?? []).filter(tag => tag.slice(tagPrefix.length, tagPrefix.length + 10) >= cutoff));
      const now = Date.now();
      const pending = new Map((request.result?.pending ?? []).filter(([, expiry]) => expiry > now));
      const changed = update(tags, pending, now);
      if (changed) store.put({ id: "native-reminders", tags: [...tags], pending: [...pending] });
      done(changed);
    });
  });
}

function claim(database, today, tag) {
  return updateHistory(database, today, (tags, pending, now) => {
    if (tags.has(tag) || pending.has(tag)) return null;
    const expiry = now + 120000;
    pending.set(tag, expiry);
    return expiry;
  });
}

function settle(database, today, tag, expiry, accepted) {
  return updateHistory(database, today, (tags, pending) => {
    if (pending.get(tag) !== expiry) return false;
    pending.delete(tag);
    if (accepted) tags.add(tag);
    return true;
  });
}

const windowNotices = new Map();

async function getRegistration() {
  try { return await navigator.serviceWorker?.getRegistration(); }
  catch { return undefined; }
}

async function displayNotification(registration, title, options, reminder) {
  let workerError;
  if (registration?.active && typeof registration.showNotification === "function") {
    try {
      await registration.showNotification(title, options);
      return "worker";
    } catch (error) { workerError = error; }
  }
  try {
    const notice = new Notification(title, options);
    if (reminder) {
      windowNotices.set(options.tag, notice);
      notice.onclose = () => windowNotices.delete(options.tag);
      notice.onclick = () => { window.focus(); location.hash = "#/reminders"; notice.close(); };
    }
    await new Promise((resolve, reject) => {
      const controller = new AbortController();
      const finish = callback => () => {
        clearTimeout(timer);
        controller.abort();
        callback();
      };
      const timer = setTimeout(finish(() => {
        notice.close();
        reject(new Error("Notification display was not acknowledged"));
      }), 5000);
      notice.addEventListener("show", finish(resolve), { signal: controller.signal });
      notice.addEventListener("error", finish(() => {
        if (reminder) windowNotices.delete(options.tag);
        reject(new Error("Page notification failed"));
      }), { signal: controller.signal });
    });
    return "page";
  } catch (error) {
    throw workerError ?? error;
  }
}

export async function sendTestNotification(text) {
  if (notificationSettings().permission !== "granted") return "testPermission";
  try {
    const method = await displayNotification(await getRegistration(), text.testTitle, {
      tag: "lifehub-notification-test", body: text.testBody,
    }, false);
    return method === "worker" ? "testWorker" : "testPage";
  } catch { return "testFailed"; }
}

let checking = false;
let queued;
export async function checkNotifications(database, today, text, locale) {
  if (!database || document.visibilityState !== "visible" || notificationSettings().permission !== "granted") return;
  queued = { database, today, text, locale };
  if (checking) return;
  checking = true;
  try {
    while (queued) {
      const request = queued;
      queued = undefined;
      try { await deliverReminders(request); }
      catch { /* A later visible check can retry after storage recovery. */ }
    }
  } finally { checking = false; }
}

async function deliverReminders({ database, today, text, locale }) {
  if (document.visibilityState !== "visible") return;
  const settings = notificationSettings();
  const registration = await getRegistration();
  const snapshot = settings.enabled && settings.offsets.length ? await getState(database) : null;
  const latest = notificationSettings();
  const now = new Date();
  const clock = [now.getHours(), now.getMinutes()].map(value => String(value).padStart(2, "0")).join(":");
  const entries = snapshot && latest.enabled && latest.permission === "granted"
    ? dueNotifications(snapshot, today, latest.offsets, clock) : [];
  const active = new Set(entries.map(entry => entry.tag));
  const displayed = await registration?.getNotifications?.().catch(() => []) ?? [];
  displayed.filter(item => item.tag.startsWith(tagPrefix) && !active.has(item.tag)).forEach(item => item.close());
  for (const [tag, notice] of windowNotices) if (!active.has(tag)) notice.close();

  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  for (const entry of entries) {
    const stillEligible = () => {
      const current = notificationSettings();
      return document.visibilityState === "visible" && current.enabled && current.permission === "granted"
        && current.offsets.includes(civilDayDistance(today, entry.date));
    };
    if (queued || !stillEligible()) return;
    const expiry = await claim(database, today, entry.tag);
    if (!expiry) continue;
    let accepted = false;
    try {
      if (queued || !stillEligible()) return;
      const kind = text.planner[entry.trial ? "trial" : entry.source];
      const options = { tag: entry.tag, body: `${kind} · ${date.format(new Date(`${entry.date}T00:00:00Z`))}` };
      await displayNotification(registration, text.reminders, options, true);
      accepted = true;
    } catch { /* Release failed sends for the next visible check. */ }
    finally { await settle(database, today, entry.tag, expiry, accepted); }
  }
}
