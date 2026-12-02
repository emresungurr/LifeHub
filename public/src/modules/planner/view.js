import { progressRing } from "../../charts.js";
import { el, icon, page, pageHeader } from "../../ui.js";
import { sourceHref } from "../workspace/model.js";
import { calendarCells, calendarOccurrences, civilDateTime, recurrences, shiftCalendarMonth, taskStatus } from "./model.js";

export const taskFilters = ["all", "open", "overdue", "completed"];
export const calendarViews = ["month", "agenda"];
const eventSources = ["event", "task", "exam", "renewal"];

function action(label, verb, { store, id, target, primary, disabled, name, occurrence } = {}) {
  return el("button", {
    type: "button", class: `button ${primary ? "primary" : "secondary"}${verb === "delete" ? " quiet-danger" : ""}`,
    "data-plan": verb, "data-store": store, "data-id": id, "data-target": target,
    "data-focus": `plan-${verb}-${id ?? store ?? target ?? ""}${occurrence ? `-${occurrence}` : ""}`,
    "aria-label": name ? `${label} · ${name}` : null, disabled,
  }, label);
}

function switcher(keys, current, type, words, label) {
  return el("div", { class: "planner-switch", role: "group", "aria-label": label },
    keys.map(key => el("button", {
      type: "button", "data-plan": type, "data-target": key, "data-focus": `plan-${type}-${key}`,
      "aria-pressed": String(current === key),
    }, words[key])));
}

function noticeNode(words, notice) {
  if (!notice) return null;
  return el("p", { class: `feedback ${notice.error ? "error" : ""}`, role: notice.error ? "alert" : null },
    notice.error ? words.errors[notice.key] ?? words.errors.storageError : words[notice.key]);
}

function allFormatters(locale) {
  const utc = { timeZone: "UTC" };
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "long", ...utc });
  const short = new Intl.DateTimeFormat(locale, { dateStyle: "medium", ...utc });
  const month = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", ...utc });
  const number = new Intl.NumberFormat(locale);
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short", ...utc });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", ...utc });
  const anchor = civilDateTime;
  const start = locale === "tr" ? 1 : 0;
  return {
    number: value => number.format(value),
    day: value => day.format(anchor(value)), short: value => short.format(anchor(value)),
    month: value => month.format(anchor(`${value}-01`)),
    time: value => time.format(civilDateTime("2000-01-01", value)),
    weekdays: Array.from({ length: 7 }, (_, index) =>
      weekday.format(anchor(`2024-01-${String(7 + (index + start) % 7).padStart(2, "0")}`))),
    start,
  };
}

function badge(words, key) {
  return el("span", { class: `planner-badge ${key}`, "data-status": key }, words[key]);
}

function calendarRow(entry, context, format) {
  const { text } = context;
  const words = text.planner;
  let tools;
  if (entry.source === "event") {
    const props = { store: "calendarEvents", id: entry.recordId, name: entry.title, occurrence: entry.date };
    tools = el("div", { class: "button-group" }, action(words.edit, "edit", props), action(words.delete, "delete", props));
  } else {
    const route = { task: "tasks", exam: "study", renewal: "finance" }[entry.source];
    const store = { task: "tasks", exam: "exams", renewal: "subscriptions" }[entry.source];
    tools = el("a", { href: sourceHref({ route, store, id: entry.recordId }) }, text[route]);
  }
  return el("li", { class: `planner-row calendar-entry event-${entry.source}`, "data-occurrence": entry.id,
    "data-source": entry.source === "event" ? `calendarEvents:${entry.recordId}` : null },
    el("div", {}, el("strong", {}, entry.title),
      el("p", { class: "muted small" }, [
        words[entry.trial ? "trial" : entry.source],
        entry.time ? format.time(entry.time) : null,
        entry.recurrence && entry.recurrence !== "none" ? words[entry.recurrence] : null,
      ].filter(Boolean).join(" · ")),
      entry.status ? badge(words, entry.status) : null,
      entry.description ? el("p", { class: "planner-description muted" }, entry.description) : null),
    tools);
}

function calendarGrid(month, selection, today, byDay, format, words) {
  const cells = calendarCells(month, format.start);
  const rows = [];
  for (let index = 0; index < cells.length; index += 7) {
    rows.push(el("tr", {}, cells.slice(index, index + 7).map(date => {
      if (!date) return el("td", { class: "planner-blank" });
      const entries = byDay.get(date) ?? [];
      const counts = eventSources.map(source => [source, entries.filter(item => item.source === source).length])
        .filter(([, count]) => count > 0);
      const titles = entries.map(entry => entry.title);
      const cell = el("td", {}, el("button", {
        type: "button", "data-plan": "day", "data-target": date, "data-focus": `plan-day-${date}`,
        "aria-label": [format.day(date), ...counts.map(([source, count]) => `${words[source]} ${format.number(count)}`), ...titles].join(" · "),
        tabindex: date === selection ? "0" : "-1",
        "aria-pressed": String(date === selection), "aria-current": date === today ? "date" : null,
      }, el("span", {}, format.number(Number(date.slice(-2)))),
      entries.length ? el("span", { class: "calendar-preview", "aria-hidden": "true" }, entries[0].title) : null,
      entries.length ? el("span", { class: "calendar-marks", "aria-hidden": "true" },
        counts.map(([source]) => el("span", { class: `calendar-mark event-${source}` })),
        entries.length > 1 ? el("span", { class: "calendar-total" }, format.number(entries.length)) : null) : null),
        titles.length ? el("div", { class: "calendar-tooltip", "aria-hidden": "true" }, titles.map(title => el("span", {}, title))) : null);
      if (titles.length) {
        cell.addEventListener("keydown", event => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          cell.dataset.dismissed = "";
        });
        for (const event of ["focusout", "pointerleave"]) cell.addEventListener(event, () => { delete cell.dataset.dismissed; });
      }
      return cell;
    })));
  }
  return el("table", { class: "planner-calendar", "aria-label": format.month(month), "aria-describedby": "calendar-keyboard" },
    el("thead", {}, el("tr", {}, format.weekdays.map(name => el("th", { scope: "col" }, name)))),
    el("tbody", {}, rows));
}

function calendarPage(context, format) {
  const { text, month, day, today, calendarView, notice } = context;
  const words = text.planner;
  const occurrences = calendarOccurrences(context, month, today);
  const byDay = new Map();
  for (const entry of occurrences) {
    if (!byDay.has(entry.date)) byDay.set(entry.date, []);
    byDay.get(entry.date).push(entry);
  }
  const chosen = byDay.get(day) ?? [];
  const previous = shiftCalendarMonth(month, -1);
  const next = shiftCalendarMonth(month, 1);
  return page(
    pageHeader(text.calendar, words.calendarDescription, action(words.newEvent, "new", { store: "calendarEvents", primary: true })),
    el("div", { class: "planner-toolbar" },
      switcher(calendarViews, calendarView, "view", words, text.calendar),
      el("label", { class: "planner-field planner-month-picker" }, words.monthPicker,
        el("input", { type: "month", min: "0001-01", max: "9999-12", value: month,
          id: "planner-month", "data-focus": "plan-month-input" }))),
    noticeNode(words, notice),
    el("div", { class: `calendar-layout calendar-${calendarView}` },
      el("section", { class: "panel planner-month-panel" },
        el("header", { class: "planner-panel-heading" }, el("h2", {}, format.month(month)),
          el("div", { class: "button-group" },
            action(words.previous, "previous", { disabled: !previous }),
            action(words.today, "today"),
            action(words.next, "next", { disabled: !next }))),
        calendarView === "month" ? el("div", {},
          calendarGrid(month, day, today, byDay, format, words),
          el("p", { id: "calendar-keyboard", class: "sr-only" }, text.experience.calendarKeyboard),
          el("ul", { class: "calendar-legend", "aria-label": text.experience.eventTypes },
            eventSources.map(source => el("li", {}, el("span", { class: `calendar-mark event-${source}`, "aria-hidden": "true" }), words[source]))))
          : byDay.size ? el("div", { class: "planner-agenda" }, [...byDay].map(([date, entries]) =>
            el("section", {}, el("h3", {}, format.day(date)),
              el("ul", { class: "planner-list" }, entries.map(entry => calendarRow(entry, context, format))))))
            : el("p", { class: "muted" }, words.noMonthEvents)),
      calendarView === "month" ? el("section", { class: "panel planner-day-panel" },
        el("h2", {}, format.day(day)),
        chosen.length ? el("ul", { class: "planner-list" }, chosen.map(entry => calendarRow(entry, context, format)))
          : el("p", { class: "muted" }, words.noDayEvents)) : null),
  );
}

function tasksPage(context, format) {
  const { planner, text, today, taskFilter, notice } = context;
  const words = text.planner;
  const sorted = planner.tasks.filter(task => {
    const status = taskStatus(task, today);
    if (taskFilter === "all") return true;
    if (taskFilter === "open") return status !== "completed";
    return taskFilter === status;
  }).sort((first, second) => Number(first.completedAt !== null) - Number(second.completedAt !== null)
    || (first.dueDate ?? "9999-12-32").localeCompare(second.dueDate ?? "9999-12-32") || first.title.localeCompare(second.title, context.locale));
  const rows = sorted.map(task => {
    const status = taskStatus(task, today);
    const props = { store: "tasks", id: task.id, name: task.title };
    return el("li", { class: `planner-row task-row task-${status}`, "data-task": task.id, "data-source": `tasks:${task.id}` },
      el("div", { class: "task-copy" },
        el("span", { class: "task-check", "aria-hidden": "true" }, status === "completed" ? icon("check") : null),
        el("div", {}, el("strong", {}, task.title),
        task.dueDate ? el("p", { class: "muted small" }, format.short(task.dueDate)) : null,
        badge(words, status),
        task.description ? el("p", { class: "planner-description muted" }, task.description) : null)),
      el("div", { class: "button-group" },
        status === "completed" ? action(words.reopen, "reopen", props) : action(words.complete, "complete", props),
        action(words.edit, "edit", props), action(words.delete, "delete", props)));
  });
  const total = planner.tasks.length;
  const complete = planner.tasks.filter(task => task.completedAt !== null).length;
  const progress = text.experience.completion.replace("{done}", format.number(complete)).replace("{total}", format.number(total));
  return page(
    pageHeader(text.tasks, words.taskDescription, action(words.newTask, "new", { store: "tasks", primary: true })),
    el("section", { class: "panel tasks-progress" },
      el("div", {}, el("h2", {}, text.experience.taskProgress), total ? el("p", { class: "task-counter", "aria-label": progress },
        el("strong", { "aria-hidden": "true" }, `${format.number(complete)} / ${format.number(total)}`),
        el("span", { "aria-hidden": "true" }, words.completed)) : el("p", {}, words.createFirstTask)),
      total ? el("div", { class: "task-progress-ring" }, progressRing(complete, total),
        el("span", {}, new Intl.NumberFormat(context.locale, { style: "percent" }).format(complete / total))) : icon("tasks")),
    el("div", { class: "planner-toolbar" }, switcher(taskFilters, taskFilter, "filter", words, text.tasks)),
    noticeNode(words, notice),
    el("section", { class: "panel tasks-list-panel" }, el("h2", {}, words[taskFilter]),
      rows.length ? el("ul", { class: "planner-list" }, rows)
        : el("p", { class: "muted" }, planner.tasks.length ? words.noTasks : words.createFirstTask)));
}

export function plannerPage(context) {
  const { text, route, planner, loading, locale } = context;
  if (!planner) return page(pageHeader(text[route], text.planner[route === "calendar" ? "calendarDescription" : "taskDescription"]),
    el("p", { class: "panel muted" }, loading ? text.planner.loading : text.planner.unavailable));
  const format = allFormatters(locale);
  return route === "calendar" ? calendarPage(context, format) : tasksPage(context, format);
}

function input(label, name, value, attributes = {}) {
  return el("label", { class: "planner-field" }, label, el("input", { name, value: value ?? "", ...attributes }));
}

export function plannerForm({ text, draft, day }) {
  const { action: verb, entry, store } = draft;
  const words = text.planner;
  const task = store === "tasks";
  const series = !task && entry && entry.recurrence !== "none";
  const deleting = verb === "delete";
  const title = deleting ? words.deleteRecord : task ? words[entry ? "editTask" : "newTask"] : words[entry ? "editEvent" : "newEvent"];
  const dates = { type: "date", min: "0001-01-01", max: "9999-12-31" };
  const fields = deleting ? [
    el("p", {}, entry.title), series ? el("p", { class: "muted" }, words.seriesDelete) : null,
  ] : [
    series ? el("p", { class: "muted" }, words.seriesEdit) : null,
    input(words.title, "title", entry?.title, { autofocus: true, required: true, maxlength: 120 }),
    task ? input(words.dueDate, "dueDate", entry?.dueDate, dates)
      : input(words.date, "date", entry?.date ?? day, { ...dates, required: true }),
    task ? null : input(words.time, "time", entry?.time, { type: "time" }),
    task ? null : el("label", { class: "planner-field" }, words.repeat,
      el("select", { name: "recurrence", "aria-describedby": "planner-repeat-hint" },
        recurrences.map(key => el("option", { value: key, selected: (entry?.recurrence ?? "none") === key }, words[key])))),
    task ? null : el("p", { id: "planner-repeat-hint", class: "muted small" }, words.repeatHint),
    el("label", { class: "planner-field" }, words.description,
      el("textarea", { name: "description", rows: 4, maxlength: 2000 }, entry?.description ?? "")),
  ];
  return [
    el("h2", { id: "planner-dialog-title" }, title),
    el("form", { class: "planner-form" }, fields,
      el("p", { role: "alert", class: "feedback error", tabindex: "-1", hidden: true }),
      el("div", { class: "button-group" },
        el("button", { type: "button", class: "button secondary", "data-plan": "cancel", autofocus: deleting }, text.cancel),
        el("button", { type: "submit", class: `button ${deleting ? "danger" : "primary"}` }, deleting ? words.delete : words.save))),
  ];
}
