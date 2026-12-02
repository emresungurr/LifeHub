import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyFinance } from "../public/src/modules/finance/model.js";
import { emptyPlanner } from "../public/src/modules/planner/model.js";
import { emptyStudy } from "../public/src/modules/study/model.js";
import { emptyVault } from "../public/src/modules/vault/model.js";
import {
  collectReminders, findSource, readRoute, searchWorkspace, sourceHref, workspaceTotals,
} from "../public/src/modules/workspace/model.js";
import { homeIntegration, remindersPage, searchPage } from "../public/src/modules/workspace/view.js";
import { paletteMatches } from "../public/src/modules/workspace/palette.js";
import en from "../public/src/locales/en.js";
import tr from "../public/src/locales/tr.js";

const id = value => `90000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const record = (value, fields) => ({ id: id(value), updatedAt: "2026-12-01T09:00:00.000Z", ...fields });

function fixture() {
  const data = { finance: emptyFinance(), study: emptyStudy(), vault: emptyVault(), planner: emptyPlanner() };
  data.finance.transactions.push(record(1, { title: "Trip", category: "transport", date: "2026-12-01", notes: "rail ticket" }));
  data.finance.subscriptions.push(record(2, {
    name: "Trip Club", category: "subscriptions", nextDueDate: "2027-01-02",
    anchorDate: "2026-12-02", trialEndDate: null, active: true, cadence: "monthly", notes: "",
  }));
  data.study.terms.push(record(3, { name: "Autumn" }));
  data.study.courses.push(record(4, { termId: id(3), name: "Materials", code: "MAT",
    credits: 3, gradeCode: "A" }));
  data.study.exams.push(record(5, { courseId: id(4), title: "January exam", date: "2027-01-03", time: "09:00", location: "Room 17" }));
  data.study.studySessions.push(record(6, { courseId: id(4), note: "lab review", date: "2026-12-29" }));
  data.vault.collections.push(record(7, { name: "Field work", description: "" }));
  data.vault.bookmarks.push(record(8, { title: "İSTANBUL Archive", collectionId: id(7),
    url: "https://example.test", description: "Trip research", tags: ["Maps"] }));
  data.vault.notes.push(record(9, { title: "Reference", body: "Fabric analysis", collectionId: null, tags: ["Trip"] }));
  data.planner.calendarEvents.push(record(10, { title: "Trip", date: "2026-12-29",
    description: "Book room", time: "14:30", recurrence: "weekly" }));
  data.planner.tasks.push(record(11, { title: "Pack bags", dueDate: "2026-12-28", completedAt: null, description: "Trip" }));
  return data;
}

function search(snapshot, query, locale = "en", module = "all") {
  return searchWorkspace(snapshot, { query, module }, locale, locale === "tr" ? tr : en);
}

test("global search covers module fields, joins local labels, and follows locale casing", () => {
  const data = fixture();
  assert.deepEqual(search(data, "RAIL ticket").map(row => row.ref.store), ["transactions"]);
  assert.deepEqual(search(data, "materials lab").map(row => row.ref.store), ["studySessions"]);
  assert.deepEqual(search(data, "İSTANBUL maps", "tr").map(row => row.ref.store), ["bookmarks"]);
  assert.deepEqual(search(data, "istanbul maps", "tr").map(row => row.ref.store), ["bookmarks"]);
  assert.deepEqual(search(data, "field work maps").map(row => row.ref.store), ["bookmarks"]);
  assert.deepEqual(search(data, "fabric trip").map(row => row.ref.store), ["notes"]);
  assert.deepEqual(search(data, "trip", "en", "tasks").map(row => row.ref.store), ["tasks"]);
  assert.ok(search(data, "trip").slice(0, 2).every(row => row.title === "Trip"));
  assert.equal(search(data, "   ").length, 0);
});

test("search and record links always use current source records and guard invalid paths", () => {
  const data = fixture();
  data.vault.notes.push(data.vault.notes[0]);
  const [result] = search(data, "fabric");
  assert.equal(search(data, "fabric").length, 1);
  const link = sourceHref(result.ref);
  assert.deepEqual(readRoute(link), { route: "vault", target: result.ref });
  data.vault.notes[0].body = "Revised analysis";
  assert.equal(search(data, "fabric").length, 0);
  assert.equal(findSource(data, result.ref).body, "Revised analysis");
  data.vault.notes = [];
  assert.equal(findSource(data, result.ref), undefined);
  assert.equal(readRoute(`#/vault/tasks/${id(11)}`).target, null);
  assert.equal(readRoute(`${link}/2026-12-30`).target, null);
  assert.equal(readRoute(`#/calendar/calendarEvents/${id(10)}/2027-02-29`).target, null);
  assert.equal(readRoute(`#/calendar/calendarEvents/${id(10)}/2028-02-29`).target.date, "2028-02-29");
});

test("reminders span the year boundary and keep dates after today and up to seven days distinct", () => {
  const data = fixture();
  data.planner.tasks.push(record(12, { title: "Due today", dueDate: "2026-12-29", completedAt: null }));
  data.planner.tasks.push(record(13, { title: "Too far", dueDate: "2027-01-06", completedAt: null }));
  const groups = collectReminders(data, "2026-12-29");
  assert.deepEqual(groups.overdue.map(item => item.title), ["Pack bags"]);
  assert.equal(groups.today.length, 2);
  assert.deepEqual(groups.upcoming.map(item => item.date), ["2027-01-02", "2027-01-03", "2027-01-05"]);
  const series = [...groups.today, ...groups.upcoming].filter(item => item.source === "event");
  assert.equal(series.length, 2);
  assert.notEqual(sourceHref(series[0].ref), sourceHref(series[1].ref));
});

test("reminder reconciliation drops completed tasks, archived subscriptions and forecasts beyond the next unpaid charge", () => {
  const data = fixture();
  data.planner.tasks[0].completedAt = "2026-12-29T00:00:00.000Z";
  const subscription = data.finance.subscriptions[0];
  subscription.nextDueDate = "2026-12-02";
  let groups = collectReminders(data, "2026-12-29");
  assert.deepEqual(groups.overdue.map(item => item.source), ["renewal"]);
  assert.ok(groups.upcoming.every(item => item.source !== "renewal"));
  subscription.nextDueDate = "2027-01-02";
  subscription.trialEndDate = "2027-01-02";
  groups = collectReminders(data, "2026-12-29");
  assert.equal(groups.overdue.length, 0);
  assert.equal(groups.upcoming.find(item => item.source === "renewal")?.trial, true);
  subscription.active = false;
  assert.ok(collectReminders(data, "2026-12-29").upcoming.every(item => item.source !== "renewal"));
  assert.ok(collectReminders(data, "9999-12-31").today.length === 0);
});

test("dashboard totals are derived without mutating their input", () => {
  const data = fixture();
  const previous = structuredClone(data);
  assert.deepEqual(workspaceTotals(data, "2026-12-29"), {
    study: { gpa: 4, credits: 3, upcoming: 1 },
    vault: { bookmarks: 1, notes: 1, collections: 1 },
    tasks: { open: 1, overdue: 1 },
  });
  assert.deepEqual(data, previous);
});


test("workspace page factories link as native modules", () => {
  for (const factory of [homeIntegration, remindersPage, searchPage]) assert.equal(typeof factory, "function");
});

test("quick search returns bilingual page shortcuts and stored record deep links", () => {
  assert.deepEqual(paletteMatches(undefined, "tAkVİm", "tr", tr).map(match => match.href), ["#/calendar"]);
  assert.equal(paletteMatches(undefined, "", "en", en)[0].href, "#/home");
  assert.deepEqual(paletteMatches(fixture(), "İSTANBUL maps", "tr", tr).map(match => match.href),
    [`#/vault/bookmarks/${id(8)}`]);
  assert.deepEqual(paletteMatches(fixture(), "fabric analysis", "en", en).map(match => match.href),
    [`#/vault/notes/${id(9)}`]);
  assert.deepEqual(paletteMatches(undefined, "fabric analysis", "en", en), []);
});

test("quick search caps record suggestions while preserving full search results", () => {
  const data = fixture();
  for (let index = 0; index < 12; index++) {
    data.planner.tasks.push(record(index + 50, { title: "Calendar review", dueDate: null, description: "" }));
  }
  const matches = paletteMatches(data, "calendar", "en", en);
  assert.equal(matches.length, 10);
  assert.equal(matches[0].href, "#/calendar");
  assert.equal(search(data, "calendar").length, 12);
});

test("native reminders use the selected local lead days and exclude past or irrelevant occurrences", async () => {
  const { dueNotifications } = await import("../public/src/modules/workspace/notifications.js");
  const snapshot = fixture();
  const today = "2026-12-29";
  snapshot.study.exams[0].date = today;
  snapshot.planner.tasks[0].dueDate = "2026-12-30";
  snapshot.finance.subscriptions[0].nextDueDate = "2027-01-01";
  snapshot.finance.subscriptions[0].anchorDate = "2027-01-01";
  snapshot.finance.subscriptions[0].trialEndDate = "2027-01-01";
  const dates = dueNotifications(snapshot, today, [0, 1, 3], "12:00");
  assert.deepEqual(dates.map(item => item.source), ["event", "task", "renewal"]);
  assert.equal(dates.at(-1).trial, true);
  assert.equal(new Set(dates.map(item => item.tag)).size, dates.length);
  assert.equal(dueNotifications(snapshot, today, [0], "08:00").some(item => item.source === "exam"), true);
  assert.deepEqual(dueNotifications(snapshot, today, [7]).map(item => item.date), ["2027-01-05"]);
  assert.notEqual(dueNotifications(snapshot, "2026-12-30", [0])[0].tag, dates[1].tag);
  snapshot.planner.tasks[0].completedAt = "2026-12-29T10:00:00Z";
  snapshot.finance.subscriptions[0].active = false;
  assert.deepEqual(dueNotifications(snapshot, today, [1, 3]), []);
});
