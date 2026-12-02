import assert from "node:assert/strict";
import { test } from "node:test";
import { makeBackup, validateBackup } from "../public/src/core/backup.js";
import { emptyFinance } from "../public/src/modules/finance/model.js";
import { emptyStudy } from "../public/src/modules/study/model.js";
import { emptyVault } from "../public/src/modules/vault/model.js";
import {
  calendarCells, calendarOccurrences, civilDateTime, emptyPlanner, monthDates, shiftCalendarMonth, taskStatus, validatePlannerFields,
  civilDayDistance, shiftCivilDay,
} from "../public/src/modules/planner/model.js";

const now = "2026-12-01T09:00:00.000Z";
const event = (id, date, recurrence = "none") => ({ id, date, recurrence, title: "Shared title", time: "09:30", description: "" });
const task = (id, dueDate, completedAt = null) => ({ id, title: "Shared title", description: "", dueDate, completedAt });

function snapshot() {
  return { planner: emptyPlanner(), finance: emptyFinance(), study: emptyStudy() };
}

test("month stepping and grid padding handle leap years, year rollover and supported bounds", () => {
  assert.equal(shiftCalendarMonth("2026-12", 1), "2027-01");
  assert.equal(shiftCalendarMonth("2027-01", -1), "2026-12");
  assert.equal(shiftCalendarMonth("0001-01", -1), null);
  assert.equal(shiftCalendarMonth("9999-12", 1), null);
  assert.equal(monthDates("2028-02").at(-1), "2028-02-29");
  assert.equal(monthDates("2027-02").length, 28);
  assert.equal(calendarCells("2026-03", 0)[0], "2026-03-01");
  assert.equal(calendarCells("2026-03", 1)[6], "2026-03-01");
  assert.equal(calendarCells("2026-17", 1).length, 0);
});

test("monthly and yearly event occurrences clamp and return to the original day", () => {
  const data = snapshot();
  data.planner.calendarEvents = [
    event("month", "2024-01-31", "monthly"), event("year", "2024-02-29", "yearly"),
  ];
  const occurrences = month => calendarOccurrences(data, month, "2026-12-01");
  assert.equal(occurrences("2023-02").length, 0);
  assert.deepEqual(occurrences("2025-02").map(entry => entry.date), ["2025-02-28", "2025-02-28"]);
  assert.equal(occurrences("2025-03")[0].date, "2025-03-31");
  assert.equal(occurrences("2028-02").find(entry => entry.recordId === "year").date, "2028-02-29");
});

test("weekly event retains its weekday and local time across month and DST boundaries", () => {
  const data = snapshot();
  data.planner.calendarEvents = [event("week", "2026-02-22", "weekly")];
  const occurrences = calendarOccurrences(data, "2026-03", "2026-03-07");
  assert.deepEqual(occurrences.map(entry => entry.date), ["2026-03-01", "2026-03-08", "2026-03-15", "2026-03-22", "2026-03-29"]);
  assert.ok(occurrences.every(entry => entry.time === "09:30"));
});

test("civil dates and exact wall times can be formatted with UTC as a neutral reference", () => {
  assert.equal(civilDateTime("2028-02-29", "14:30").toISOString(), "2028-02-29T14:30:00.000Z");
  assert.equal(civilDateTime("2027-01-01").toISOString(), "2027-01-01T00:00:00.000Z");
  const format = new Intl.DateTimeFormat("en-US", { timeStyle: "short", timeZone: "UTC" });
  assert.match(format.format(civilDateTime("2028-02-29", "14:30")), /2:30.*PM/);
});

test("projection deduplicates a source occurrence while preserving unrelated items with identical titles", () => {
  const data = snapshot();
  const personal = event("same", "2026-12-31");
  data.planner.calendarEvents = [personal, personal];
  data.planner.tasks = [task("same", "2026-12-31"), task("unscheduled", null)];
  data.study.exams = [{ id: "same", title: "Shared title", date: "2026-12-31", time: null }];
  const december = calendarOccurrences(data, "2026-12", "2026-12-31");
  assert.equal(december.length, 3);
  assert.equal(new Set(december.map(entry => entry.id)).size, 3);
  assert.equal(december.find(entry => entry.source === "task").status, "dueToday");
  data.study.exams[0].date = "2027-01-01";
  assert.equal(calendarOccurrences(data, "2026-12", "2026-12-31").length, 2);
  assert.equal(calendarOccurrences(data, "2027-01", "2026-12-31")[0].source, "exam");
});

test("Finance forecasts from its next unpaid date, skips archived records, and labels a trial once", () => {
  const data = snapshot();
  const trial = { id: "active", name: "Membership", active: true, cadence: "monthly",
    anchorDate: "2026-01-31", nextDueDate: "2026-01-31", trialEndDate: "2026-01-31" };
  data.finance.subscriptions = [trial, { ...trial, id: "archived", active: false }];
  const occurrences = month => calendarOccurrences(data, month, "2026-01-20");
  assert.equal(occurrences("2026-01").length, 1);
  assert.equal(occurrences("2026-01")[0].trial, true);
  assert.equal(occurrences("2026-02")[0].date, "2026-02-28");
  assert.equal(occurrences("2026-02")[0].trial, false);
  trial.nextDueDate = "2026-02-28";
  assert.equal(occurrences("2026-01").length, 0);
  assert.equal(occurrences("2026-03")[0].date, "2026-03-31");
});

test("one completion field controls overdue, due-today, completed and reopened task state", () => {
  const value = task("item", "2026-12-31");
  assert.equal(taskStatus(value, "2026-12-30"), "upcoming");
  assert.equal(taskStatus(value, "2026-12-31"), "dueToday");
  assert.equal(taskStatus(value, "2027-01-01"), "overdue");
  value.completedAt = now;
  assert.equal(taskStatus(value, "2027-01-01"), "completed");
  value.completedAt = null;
  assert.equal(taskStatus(value, "2027-01-01"), "overdue");
  assert.equal(taskStatus(task("unscheduled", null), "2027-01-01"), "unscheduled");
  assert.throws(() => validatePlannerFields("tasks", { ...value, dueDate: "2026-02-29" }), { code: "invalidDate" });
});

test("v5 restores authored records and rejects duplicate IDs, bad dates, rules, and inconsistent states", () => {
  const stamped = item => ({ ...item, createdAt: now, updatedAt: now, revision: 1 });
  const stores = {
    settings: [{ id: "preferences", locale: "en", theme: "light" }],
    ...emptyFinance(), ...emptyStudy(), ...emptyVault(),
    calendarEvents: [stamped(event("a0000000-0000-4000-8000-000000000001", "2028-02-29", "yearly"))],
    tasks: [stamped(task("a0000000-0000-4000-8000-000000000002", null))],
  };
  const backup = makeBackup(stores, new Date(now));
  assert.equal(backup.schemaVersion, 5);
  assert.deepEqual(validateBackup(JSON.parse(JSON.stringify(backup))), backup);
  for (const mutate of [
    value => value.stores.calendarEvents.push(value.stores.calendarEvents[0]),
    value => { value.stores.calendarEvents[0].recurrence = "daily"; },
    value => { value.stores.calendarEvents[0].time = "24:00"; },
    value => { value.stores.calendarEvents[0].date = "2027-02-29"; },
    value => { value.stores.tasks[0].completedAt = "yesterday"; },
    value => { value.stores.tasks[0].completed = true; },
  ]) {
    const value = structuredClone(backup);
    mutate(value);
    assert.throws(() => validateBackup(value), { code: "invalidBackup" });
  }
  const legacy = structuredClone(backup);
  legacy.schemaVersion = 4;
  delete legacy.stores.calendarEvents;
  delete legacy.stores.tasks;
  assert.deepEqual(validateBackup(legacy), legacy);
});

test("civil day navigation and countdowns cross month, year and leap boundaries", () => {
  assert.equal(shiftCivilDay("2028-02-28", 1), "2028-02-29");
  assert.equal(shiftCivilDay("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftCivilDay("2027-01-01", -7), "2026-12-25");
  assert.equal(shiftCivilDay("0001-01-01", -1), null);
  assert.equal(shiftCivilDay("9999-12-31", 1), null);
  assert.equal(civilDayDistance("2028-02-28", "2028-03-01"), 2);
  assert.equal(civilDayDistance("2026-03-08", "2026-03-09"), 1);
});
