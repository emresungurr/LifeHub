import { validDate } from "../../core/validation.js";
import { el } from "../../ui.js";
import { calendarOccurrences, plannerFields, plannerStores, shiftCalendarMonth, shiftCivilDay } from "./model.js";
import { calendarViews, plannerForm, plannerPage, taskFilters } from "./view.js";
import { changePlanner } from "./repository.js";

export function mountPlanner(root, context, redraw, onCommit, announce) {
  const dialog = el("dialog", { class: "planner-dialog", "aria-labelledby": "planner-dialog-title" });
  document.body.append(dialog);
  let month;
  let day;
  let calendarView = "month";
  let taskFilter = "all";
  let draft;
  let saving = false;
  let notice;

  function viewContext() {
    const current = context();
    month ??= current.today.slice(0, 7);
    day ??= current.today;
    return { ...current, month, day, calendarView, taskFilter, notice };
  }

  function setMonth(value, today) {
    if (!validDate(`${value}-01`)) return;
    month = value;
    day = today.startsWith(value) ? today : `${value}-01`;
  }

  function draftFor(button, current) {
    const { plan: action, store, id, focus } = button.dataset;
    if (!plannerStores.includes(store)) return null;
    const entry = id ? current.planner[store].find(record => record.id === id) : undefined;
    if (id && !entry) return null;
    return {
      action: action === "new" || action === "edit" ? "save" : action,
      store, entry, focus, generation: current.generation, route: current.route,
    };
  }

  async function commit(currentDraft, form) {
    const current = context();
    if (!current.database || saving) return;
    const submit = form?.querySelector('button[type="submit"]');
    saving = true;
    if (submit) submit.disabled = true;
    try {
      const input = form ? Object.fromEntries(new FormData(form)) : null;
      const { action, store, entry, generation, route } = currentDraft;
      await changePlanner(current.database, {
        action, store, entry, fields: action === "save" ? plannerFields(store, input) : undefined,
      }, generation);
      const key = { delete: "deleted", complete: "taskCompleted", reopen: "taskReopened" }[action] ?? "saved";
      if (context().route === route) notice = { key };
      await onCommit();
      if (action === "complete" && context().route === route) {
        const row = root.querySelector(`[data-task="${entry.id}"]`);
        (row ?? root.querySelector(".tasks-progress"))?.classList.add("just-completed");
      }
      if (dialog.open) dialog.close();
      else if (context().route === route) focusAfter(currentDraft);
      announce(current.text.planner[key]);
    } catch (error) {
      const key = error.name === "QuotaExceededError" ? "quotaError" : error.code;
      if (form) {
        const alert = form.querySelector('[role="alert"]');
        alert.textContent = current.text.planner.errors[key] ?? current.text.planner.errors.storageError;
        alert.hidden = false;
        alert.focus();
      } else if (context().route === currentDraft.route) {
        notice = { key, error: true };
        redraw(currentDraft.focus);
      }
    } finally {
      saving = false;
      if (submit) submit.disabled = false;
    }
  }

  function focusAfter(previous) {
    if (!previous || context().route !== previous.route) return;
    const alternate = previous.route === "tasks" ? `plan-filter-${taskFilter}` : `plan-view-${calendarView}`;
    const trigger = root.querySelector(`[data-focus="${previous.focus}"]`);
    (trigger ?? root.querySelector(`[data-focus="${alternate}"]`))?.focus({ preventScroll: true });
  }

  root.addEventListener("click", event => {
    const button = event.target.closest("button[data-plan]");
    const current = viewContext();
    if (!button || !["calendar", "tasks"].includes(current.route) || !current.planner || dialog.open || saving) return;
    const { plan: verb, target, focus } = button.dataset;
    if (verb === "view" && calendarViews.includes(target)) {
      calendarView = target;
      redraw(focus);
    } else if (verb === "filter" && taskFilters.includes(target)) {
      taskFilter = target;
      notice = undefined;
      redraw(focus);
    } else if (verb === "day" && validDate(target)) {
      day = target;
      redraw(focus);
    } else if (["previous", "next", "today"].includes(verb)) {
      const value = verb === "today" ? current.today.slice(0, 7) : shiftCalendarMonth(month, verb === "next" ? 1 : -1);
      if (value) setMonth(value, current.today);
      redraw(focus);
    } else {
      draft = draftFor(button, current);
      if (!draft) return;
      if (["complete", "reopen"].includes(draft.action)) {
        void commit(draft);
        draft = undefined;
        return;
      }
      dialog.lang = current.locale;
      dialog.replaceChildren(...plannerForm({ ...current, draft }));
      dialog.showModal();
    }
  });
  root.addEventListener("keydown", event => {
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    const button = event.target.closest('[data-plan="day"]');
    if (!offset || !button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const next = shiftCivilDay(button.dataset.target, offset);
    if (!next) return;
    day = next;
    month = next.slice(0, 7);
    redraw(`plan-day-${next}`);
  });
  root.addEventListener("change", event => {
    if (event.target.id !== "planner-month") return;
    setMonth(event.target.value, context().today);
    redraw(event.target.dataset.focus);
  });
  dialog.addEventListener("submit", event => {
    event.preventDefault();
    if (draft) void commit(draft, event.target);
  });
  dialog.addEventListener("click", event => {
    if (event.target.closest('[data-plan="cancel"]') && !saving) dialog.close();
  });
  dialog.addEventListener("cancel", event => { if (saving) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    focusAfter(draft);
    draft = undefined;
  });

  return {
    page: () => plannerPage(viewContext()),
    reveal(store, record, occurrenceDate) {
      if (store === "tasks") {
        taskFilter = "all";
        return;
      }
      const current = context();
      const match = occurrenceDate && calendarOccurrences(current, occurrenceDate.slice(0, 7), current.today)
        .some(entry => entry.source === "event" && entry.recordId === record.id && entry.date === occurrenceDate);
      day = match ? occurrenceDate : record.date;
      month = day.slice(0, 7);
      calendarView = "month";
    },
    leave() {
      if (dialog.open && !saving) dialog.close();
      notice = undefined;
    },
    isOpen: () => dialog.open,
  };
}
