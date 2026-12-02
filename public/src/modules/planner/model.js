import { exactKeys, monthLength, uuidPattern, validDate, validInstant } from "../../core/validation.js";
import { cadences } from "../finance/model.js";

export const plannerStores = ["calendarEvents", "tasks"];
export const recurrences = ["none", "weekly", "monthly", "yearly"];
const period = 86400000;

export class PlannerError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function emptyPlanner() {
  return { calendarEvents: [], tasks: [] };
}

function validTitle(value) {
  return typeof value === "string" && value === value.trim() && value.length > 0 && value.length <= 120;
}

export function plannerFields(store, input) {
  const common = { title: input.title.trim(), description: input.description };
  return store === "tasks" ? { ...common, dueDate: input.dueDate || null } : {
    ...common, date: input.date, time: input.time || null, recurrence: input.recurrence,
  };
}

export function validatePlannerFields(store, record) {
  if (!validTitle(record.title)) throw new PlannerError("invalidTitle");
  if (typeof record.description !== "string" || record.description.length > 2000) {
    throw new PlannerError("invalidDescription");
  }
  if (store === "tasks") {
    if (record.dueDate !== null && !validDate(record.dueDate)) throw new PlannerError("invalidDate");
    if (record.completedAt !== null && !validInstant(record.completedAt)) throw new PlannerError("invalidCompletion");
    return;
  }
  if (!validDate(record.date)) throw new PlannerError("invalidDate");
  if (record.time !== null && (typeof record.time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(record.time))) {
    throw new PlannerError("invalidTime");
  }
  if (!recurrences.includes(record.recurrence)) throw new PlannerError("invalidRecurrence");
}

export function validatePlanner(stores) {
  const result = emptyPlanner();
  const base = ["id", "revision", "createdAt", "updatedAt", "title", "description"];
  for (const store of plannerStores) {
    if (!Array.isArray(stores[store])) throw new PlannerError("invalidBackup");
    const keys = store === "tasks" ? [...base, "dueDate", "completedAt"] : [...base, "date", "time", "recurrence"];
    const ids = new Set();
    result[store] = stores[store].map(record => {
      if (!exactKeys(record, keys) || typeof record.id !== "string" || !uuidPattern.test(record.id) || ids.has(record.id)
        || !Number.isSafeInteger(record.revision) || record.revision < 1
        || !validInstant(record.createdAt) || !validInstant(record.updatedAt)) {
        throw new PlannerError("invalidBackup");
      }
      validatePlannerFields(store, record);
      ids.add(record.id);
      return Object.fromEntries(keys.map(key => [key, record[key]]));
    });
  }
  return result;
}

export function taskStatus(task, today) {
  if (task.completedAt !== null) return "completed";
  if (task.dueDate === null) return "unscheduled";
  if (task.dueDate < today) return "overdue";
  return task.dueDate === today ? "dueToday" : "upcoming";
}

function two(value) {
  return String(value).padStart(2, "0");
}

export function shiftCalendarMonth(month, offset) {
  if (!validDate(`${month}-01`)) return null;
  const [year, number] = month.split("-").map(Number);
  const index = year * 12 + number - 1 + offset;
  const shiftedYear = Math.floor(index / 12);
  if (shiftedYear < 1 || shiftedYear > 9999) return null;
  return `${String(shiftedYear).padStart(4, "0")}-${two(index % 12 + 1)}`;
}

export function monthDates(month) {
  if (!validDate(`${month}-01`)) return [];
  const [year, number] = month.split("-").map(Number);
  return Array.from({ length: monthLength(year, number) }, (_, index) => `${month}-${two(index + 1)}`);
}

export function civilDateTime(date, time = "00:00") {
  return new Date(`${date}T${time}:00Z`);
}

export function civilDayDistance(from, to) {
  return (utcDay(to) - utcDay(from)) / 86400000;
}

export function shiftCivilDay(date, offset) {
  const next = civilDateTime(date);
  next.setUTCDate(next.getUTCDate() + offset);
  return next.getUTCFullYear() >= 1 && next.getUTCFullYear() <= 9999 ? next.toISOString().slice(0, 10) : null;
}

function utcDay(date) {
  return civilDateTime(date).getTime();
}

export function calendarCells(month, weekStart) {
  const dates = monthDates(month);
  if (!dates.length) return [];
  const weekday = new Date(utcDay(dates[0])).getUTCDay();
  const padding = (weekday - weekStart + 7) % 7;
  const rows = Math.ceil((dates.length + padding) / 7);
  return Array.from({ length: rows * 7 }, (_, index) => dates[index - padding] ?? null);
}

function monthsBetween(date, month) {
  const [year, number] = month.split("-").map(Number);
  const [startYear, startMonth] = date.split("-").map(Number);
  return (year - startYear) * 12 + number - startMonth;
}

function recurringCharge(month, dates, start, anchor, interval) {
  const offset = monthsBetween(start, month);
  if (offset < 0 || offset % interval !== 0) return null;
  const candidate = dates[Math.min(Number(anchor.slice(8)), dates.length) - 1];
  return candidate >= start ? candidate : null;
}

function manualDates(event, month, dates) {
  if (event.recurrence === "none") return event.date.startsWith(month) ? [event.date] : [];
  if (event.recurrence === "weekly") {
    if (event.date > dates.at(-1)) return [];
    const anchor = utcDay(event.date);
    return dates.filter(date => date >= event.date && (utcDay(date) - anchor) % (7 * period) === 0);
  }
  const projected = recurringCharge(month, dates, event.date, event.date, event.recurrence === "yearly" ? 12 : 1);
  return projected ? [projected] : [];
}

export function calendarOccurrences({ planner, study, finance }, month, today) {
  const dates = monthDates(month);
  if (!dates.length) return [];
  const items = new Map();
  const add = (source, record, date, extra = {}) => {
    const id = `${source}:${record.id}:${date}`;
    if (!items.has(id)) items.set(id, { id, source, recordId: record.id, date, title: record.title ?? record.name, ...extra });
  };
  for (const event of planner.calendarEvents) {
    for (const date of manualDates(event, month, dates)) {
      add("event", event, date, { time: event.time, recurrence: event.recurrence, description: event.description });
    }
  }
  for (const task of planner.tasks) {
    if (task.dueDate?.startsWith(month)) add("task", task, task.dueDate, { status: taskStatus(task, today) });
  }
  for (const exam of study.exams) {
    if (exam.date.startsWith(month)) add("exam", exam, exam.date, { time: exam.time, description: exam.location });
  }
  for (const subscription of finance.subscriptions) {
    if (!subscription.active || !Object.hasOwn(cadences, subscription.cadence)) continue;
    const date = recurringCharge(month, dates, subscription.nextDueDate, subscription.anchorDate, cadences[subscription.cadence]);
    if (date) add("renewal", subscription, date, { trial: date === subscription.trialEndDate });
  }
  return [...items.values()].sort((first, second) => first.date.localeCompare(second.date)
    || (first.time ?? "").localeCompare(second.time ?? "") || first.id.localeCompare(second.id));
}
