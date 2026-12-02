import { uuidPattern, validDate } from "../../core/validation.js";
import { renewalStatus } from "../finance/model.js";
import { calendarOccurrences, civilDateTime, taskStatus } from "../planner/model.js";
import { selectedScale, weightedGpa } from "../study/model.js";

export const searchModules = ["finance", "study", "vault", "calendar", "tasks"];

const sources = {
  finance: { group: "finance", stores: ["subscriptions", "transactions", "budgets"] },
  study: { group: "study", stores: ["terms", "courses", "exams", "studySessions"] },
  vault: { group: "vault", stores: ["collections", "bookmarks", "notes"] },
  calendar: { group: "planner", stores: ["calendarEvents"] },
  tasks: { group: "planner", stores: ["tasks"] },
};

export function readRoute(hash) {
  const parts = hash.startsWith("#/") ? hash.slice(2).split("/") : [];
  const [route, store, id, date] = parts;
  if (searchModules.includes(route)) {
    const validPath = parts.length === 3 || (parts.length === 4 && store === "calendarEvents" && validDate(date));
    const target = sources[route].stores.includes(store) && uuidPattern.test(id ?? "") && validPath
      ? { route, store, id, ...(date ? { date } : {}) } : null;
    return { route, target };
  }
  return { route: ["settings", "search", "reminders"].includes(route) ? route : "home", target: null };
}

export function sourceHref({ route, store, id, date }) {
  return `#/${route}/${store}/${id}${date ? `/${date}` : ""}`;
}

export function findSource(snapshot, target) {
  if (!target) return undefined;
  const group = sources[target.route]?.group;
  return snapshot[group]?.[target.store]?.find(record => record.id === target.id);
}

function folded(value, locale) {
  return value.normalize("NFC").toLocaleLowerCase(locale).normalize("NFC");
}

export function searchWorkspace(snapshot, { query, module }, locale, text) {
  const phrase = folded(query.trim(), locale);
  if (!phrase) return [];
  const tokens = phrase.split(/\s+/u);
  const matches = [];
  const seen = new Set();
  const categories = text.money.categories;
  const terms = new Map(snapshot.study.terms.map(record => [record.id, record.name]));
  const courses = new Map(snapshot.study.courses.map(record => [record.id, record.name]));
  const collections = new Map(snapshot.vault.collections.map(record => [record.id, record.name]));
  const type = text.integration.types;
  const details = {
    subscriptions: record => [record.name, categories[record.category], record.nextDueDate, record.notes],
    transactions: record => [record.title, categories[record.category], record.date, record.notes],
    budgets: record => [record.category === "all" ? text.money.overall : categories[record.category], record.month],
    terms: record => [record.name, record.startDate, record.endDate],
    courses: record => [record.name, record.code, terms.get(record.termId), record.gradeCode],
    exams: record => [record.title, courses.get(record.courseId), record.date, record.location],
    studySessions: record => [courses.get(record.courseId) ?? type.studySessions, record.date, record.note],
    collections: record => [record.name, record.description],
    bookmarks: record => [record.title, collections.get(record.collectionId), record.url, record.description, ...record.tags],
    notes: record => [record.title, collections.get(record.collectionId), record.body, ...record.tags],
    calendarEvents: record => [record.title, record.date, record.description],
    tasks: record => [record.title, record.dueDate, record.description],
  };
  for (const route of searchModules) {
    if (module !== "all" && module !== route) continue;
    for (const store of sources[route].stores) {
      for (const record of snapshot[sources[route].group][store]) {
        const [title, ...fields] = details[store](record);
        const records = [title, ...fields].filter(Boolean).map(value => folded(value, locale));
        if (!tokens.every(token => records.some(value => value.includes(token)))) continue;
        const ref = { route, store, id: record.id };
        const id = sourceHref(ref);
        if (seen.has(id)) continue;
        seen.add(id);
        const foldedTitle = folded(title, locale);
        const rank = foldedTitle === phrase ? 0 : foldedTitle.startsWith(phrase) ? 1 : 2;
        matches.push({ ref, title, rank, updatedAt: record.updatedAt, id });
      }
    }
  }
  return matches.sort((first, second) => first.rank - second.rank
    || second.updatedAt.localeCompare(first.updatedAt) || first.title.localeCompare(second.title, locale)
    || first.id.localeCompare(second.id));
}

const reminderSources = {
  task: ["tasks", "tasks"], exam: ["study", "exams"],
  renewal: ["finance", "subscriptions"], event: ["calendar", "calendarEvents"],
};

export function collectReminders(snapshot, today) {
  const until = civilDateTime(today);
  until.setUTCDate(until.getUTCDate() + 7);
  const end = until.getUTCFullYear() > 9999 ? "9999-12-31" : until.toISOString().slice(0, 10);
  const groups = { overdue: [], today: [], upcoming: [] };
  const dueDates = new Map(snapshot.finance.subscriptions.map(record => [record.id, record.nextDueDate]));
  const seen = new Set();
  const add = (source, id, title, date, time, trial) => {
    const [route, store] = reminderSources[source];
    const ref = { route, store, id, ...(source === "event" ? { date } : {}) };
    const key = sourceHref(ref);
    if (seen.has(key)) return;
    seen.add(key);
    const status = date < today ? "overdue" : date === today ? "today" : "upcoming";
    groups[status].push({ ref, source, title, date, time, trial, key });
  };
  for (const task of snapshot.planner.tasks) {
    if (taskStatus(task, today) === "overdue") add("task", task.id, task.title, task.dueDate);
  }
  for (const sub of snapshot.finance.subscriptions) {
    if (renewalStatus(sub, today) === "overdue") {
      add("renewal", sub.id, sub.name, sub.nextDueDate, null, sub.trialEndDate === sub.nextDueDate);
    }
  }
  for (const month of new Set([today.slice(0, 7), end.slice(0, 7)])) {
    for (const item of calendarOccurrences(snapshot, month, today)) {
      if (item.date < today || item.date > end || item.status === "completed") continue;
      if (item.source === "renewal" && item.date !== dueDates.get(item.recordId)) continue;
      add(item.source, item.recordId, item.title, item.date, item.time, item.trial);
    }
  }
  for (const entries of Object.values(groups)) {
    entries.sort((first, second) => first.date.localeCompare(second.date)
      || (first.time ?? "").localeCompare(second.time ?? "") || first.key.localeCompare(second.key));
  }
  return groups;
}

export function workspaceTotals(snapshot, today) {
  const scale = selectedScale(snapshot.study);
  const gpa = weightedGpa(snapshot.study.courses, scale);
  const tasks = snapshot.planner.tasks.filter(record => record.completedAt === null);
  return {
    study: { ...gpa, upcoming: snapshot.study.exams.filter(exam => exam.date >= today).length },
    vault: {
      bookmarks: snapshot.vault.bookmarks.length,
      notes: snapshot.vault.notes.length,
      collections: snapshot.vault.collections.length,
    },
    tasks: { open: tasks.length, overdue: tasks.filter(record => taskStatus(record, today) === "overdue").length },
  };
}
