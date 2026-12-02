import { progressRing } from "../../charts.js";
import { el, icon, page, pageHeader } from "../../ui.js";
import { civilDateTime } from "../planner/model.js";
import { collectReminders, searchModules, searchWorkspace, sourceHref, workspaceTotals } from "./model.js";

const sections = ["overdue", "today", "upcoming"];
const searchLimit = 60;

function statusPanel(text, loading) {
  return el("p", { class: "panel muted" }, loading ? text.integration.loading : text.integration.unavailable);
}

function recordLink(entry, subtitle, emphasis) {
  return el("li", {},
    el("a", { href: sourceHref(entry.ref), class: emphasis ? "workspace-record overdue" : "workspace-record", "data-focus": `source-${entry.id ?? entry.key}` },
      el("span", { class: `module-icon ${entry.ref.route}` }, icon(entry.ref.route)),
      el("span", { class: "workspace-record-copy" }, el("strong", {}, entry.title), el("span", { class: "muted small" }, subtitle))));
}

export function workspaceResults({ snapshot, options, text, locale, loading }) {
  const words = text.integration;
  const result = !snapshot ? statusPanel(text, loading)
    : !options.query.trim() ? el("p", { class: "panel muted" }, words.searchEmpty) : null;
  if (result) return el("section", { id: "workspace-results" }, result);
  const records = searchWorkspace(snapshot, options, locale, text);
  const format = new Intl.NumberFormat(locale);
  const visibleCount = Math.min(records.length, searchLimit);
  return el("section", { id: "workspace-results", "aria-labelledby": "workspace-results-title" },
    el("div", { class: "workspace-heading" },
      el("h2", { id: "workspace-results-title" }, words.results),
      el("p", { class: "muted small", role: "status" }, `${words.results} · ${format.format(records.length)}`)),
    visibleCount ? el("ul", { class: "panel workspace-record-list" }, records.slice(0, searchLimit).map(record =>
      recordLink(record, `${text[record.ref.route]} · ${words.types[record.ref.store]}`)))
      : el("p", { class: "panel muted" }, words.noMatches),
    records.length > searchLimit ? el("p", { class: "muted workspace-limit" },
      `${words.shown} · ${format.format(visibleCount)}. ${words.limitHint}`) : null);
}

export function searchPage(context) {
  const { text, options } = context;
  const words = text.integration;
  return page(pageHeader(text.search, words.searchIntro),
    el("div", { class: "workspace-search-fields" },
      el("label", {}, words.query, el("input", { id: "workspace-query", type: "search", maxlength: 250,
        value: options.query, placeholder: words.queryHint, "data-focus": "workspace-query" })),
      el("label", {}, words.module, el("select", { id: "workspace-module", "data-focus": "workspace-module" },
        ["all", ...searchModules].map(key => el("option", {
          value: key, selected: options.module === key,
        }, key === "all" ? words.allModules : text[key]))))),
    workspaceResults(context));
}

function dates(locale) {
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" });
  return {
    day: value => day.format(civilDateTime(value)),
    time: value => time.format(civilDateTime("2000-01-01", value)),
  };
}

function reminderRow(entry, text, format) {
  const type = entry.trial ? text.planner.trial : text.planner[entry.source];
  return recordLink(entry, [type, format.day(entry.date), entry.time && format.time(entry.time)].filter(Boolean).join(" · "));
}

export function remindersPage({ snapshot, today, locale, text, loading }) {
  const words = text.integration;
  const heading = pageHeader(text.reminders, words.remindersIntro);
  if (!snapshot) return page(heading, statusPanel(text, loading));
  const entries = collectReminders(snapshot, today);
  const format = dates(locale);
  return page(heading, el("div", { class: "reminders-stack" }, sections.map(key =>
    el("section", { class: "panel" }, el("h2", {}, words[key]),
      entries[key].length ? el("ul", { class: "workspace-record-list" }, entries[key].map(item => reminderRow(item, text, format)))
        : el("p", { class: "muted workspace-empty" }, words.noGroup)))));
}

function summaryCards(snapshot, today, text, locale, grouped) {
  const words = text.integration;
  const totals = workspaceTotals(snapshot, today);
  const number = new Intl.NumberFormat(locale, { maximumSignificantDigits: 8 });
  const gpa = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const count = value => number.format(value);
  const cards = [
    ["study", [
      [words.gpa, totals.study.gpa === null ? words.noGpa : `${gpa.format(totals.study.gpa)} / ${gpa.format(4)}`],
      [words.credits, count(totals.study.credits)], [words.upcomingExams, count(totals.study.upcoming)],
    ]],
    ["vault", [
      [text.library.bookmarks, count(totals.vault.bookmarks)], [text.library.notes, count(totals.vault.notes)],
      [text.library.collections, count(totals.vault.collections)],
    ]],
    ["tasks", [[words.openTasks, count(totals.tasks.open)], [words.overdueTasks, count(totals.tasks.overdue)]]],
    ["calendar", [[words.today, count(grouped.today.length)], [words.nextSeven, count(grouped.upcoming.length)]]],
  ];
  const tiles = cards.map(([route, rows]) => {
    const metrics = rows.map(([label, value]) => el("div", {}, el("dt", {}, label), el("dd", {}, value)));
    return el("section", { class: `panel workspace-card card-${route}` },
      el("h3", {}, el("a", { href: `#/${route}`, "data-focus": `module-${route}` },
        el("span", { class: `module-icon ${route}` }, icon(route)),
        el("span", {}, text[route]), icon("arrow-up-right", "icon card-arrow"))),
      el("dl", {}, metrics),
      route === "tasks" && snapshot.planner.tasks.length
        ? el("div", { class: "home-task-completion" },
          progressRing(snapshot.planner.tasks.length - totals.tasks.open, snapshot.planner.tasks.length),
          el("span", {}, text.experience.completion
            .replace("{done}", count(snapshot.planner.tasks.length - totals.tasks.open))
            .replace("{total}", count(snapshot.planner.tasks.length)))) : null);
  });
  return el("section", { class: "workspace-totals", "aria-labelledby": "workspace-totals-title" },
    el("h2", { id: "workspace-totals-title" }, words.summary),
    el("div", { class: "workspace-cards" }, tiles));
}

function reminderWeek(today, grouped, locale, label) {
  const start = civilDateTime(today);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const fullDate = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" });
  const day = new Intl.NumberFormat(locale);
  const counts = new Map();
  for (const entry of [...grouped.today, ...grouped.upcoming]) {
    counts.set(entry.date, (counts.get(entry.date) ?? 0) + 1);
  }
  return el("ul", { class: "home-week", role: "list", "aria-label": label },
    Array.from({ length: 7 }, (_, offset) => {
      const date = new Date(start);
      date.setUTCDate(date.getUTCDate() + offset);
      if (date.getUTCFullYear() > 9999) return null;
      const iso = date.toISOString().slice(0, 10);
      const count = counts.get(iso) ?? 0;
      return el("li", { class: offset === 0 ? "today" : null, "aria-current": offset === 0 ? "date" : null },
        el("span", { class: "sr-only" }, `${fullDate.format(date)} · ${day.format(count)}`),
        el("span", { class: "week-day", "aria-hidden": "true" }, weekday.format(date)),
        el("span", { class: "week-number", "aria-hidden": "true" }, day.format(date.getUTCDate())),
        el("span", { class: count ? "week-dot has-reminder" : "week-dot", "aria-hidden": "true" }));
    }));
}

export function homeIntegration(context) {
  const { snapshot, today, text, locale } = context;
  if (!snapshot) return {};
  const grouped = collectReminders(snapshot, today);
  const format = dates(locale);
  const words = text.integration;
  const preview = sections.flatMap(key => grouped[key].map(entry => ({ key, entry }))).slice(0, 5);
  return {
    summary: summaryCards(snapshot, today, text, locale, grouped),
    reminders: el("section", { class: "panel workspace-reminders" },
      el("div", { class: "home-card-head" },
        el("div", { class: "home-card-label" }, el("span", { class: "module-icon" }, icon("reminders")), el("h2", {}, text.reminders)),
        el("a", { href: "#/reminders", class: "home-link", "data-focus": "home-reminders" }, words.allReminders, icon("arrow-up-right"))),
      reminderWeek(today, grouped, locale, text.dashboard.week),
      preview.length ? el("ul", { class: "workspace-record-list" },
        preview.map(({ key, entry }) => recordLink(entry, `${words[key]} · ${format.day(entry.date)}${entry.time ? ` · ${format.time(entry.time)}` : ""}`, key === "overdue")))
        : el("div", { class: "home-reminders-empty" }, icon("calendar"),
          el("p", {}, words.noReminders),
          el("a", { href: "#/calendar", class: "home-link" }, text.dashboard.openCalendar, icon("arrow-up-right")))),
  };
}
