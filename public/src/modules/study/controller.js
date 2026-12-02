import { el } from "../../ui.js";
import { changeStudy } from "./repository.js";
import { selectedScale, studyFieldsFromForm, studyRecords } from "./model.js";
import { studyForm, studyPage, studyViews } from "./view.js";

export function mountStudy(root, context, redraw, onCommit, announce) {
  const dialog = el("dialog", { class: "study-dialog", "aria-labelledby": "study-dialog-title" });
  document.body.append(dialog);
  let view = "overview";
  let draft;
  let saving = false;
  let notice;

  function restoreFocus() {
    if (!context().active) return;
    const key = draft?.focus;
    const trigger = key ? root.querySelector(`[data-focus="${key}"]`) : null;
    (trigger ?? root.querySelector(`[data-focus="study-view-${view}"]`))?.focus({ preventScroll: true });
  }

  root.addEventListener("click", event => {
    const button = event.target.closest("button[data-study]");
    const current = context();
    if (!button || !current.active || !current.database || !current.study || saving) return;
    const { study: action, view: targetView, store, record: id, term, focus } = button.dataset;
    if (action === "view" && studyViews.includes(targetView)) {
      view = targetView;
      notice = undefined;
      redraw(focus);
      return;
    }
    if (action !== "scale" && !studyRecords.includes(store)) return;
    const record = id ? current.study[store].find(item => item.id === id) : undefined;
    if (id && !record) return;
    draft = {
      action: action === "delete" || action === "scale" ? action : "save",
      store, record, term, focus, generation: current.generation, scaleId: selectedScale(current.study).id,
    };
    dialog.lang = current.locale;
    dialog.replaceChildren(...studyForm({ ...current, draft }));
    dialog.showModal();
  });

  dialog.addEventListener("submit", async event => {
    event.preventDefault();
    const { database, text } = context();
    if (!draft || !database || saving) return;
    const submit = event.target.querySelector('button[type="submit"]');
    const input = Object.fromEntries(new FormData(event.target));
    saving = true;
    submit.disabled = true;
    try {
      await changeStudy(database, {
        action: draft.action, store: draft.store, entry: draft.record, scaleId: draft.scaleId,
        fields: draft.action === "save" ? studyFieldsFromForm(draft.store, input) : undefined,
        newScaleId: input.gradeScaleId,
      }, draft.generation);
      const message = { delete: "deleteMessage", scale: "scaleMessage" }[draft.action] ?? "saveMessage";
      if (context().active) notice = message;
      await onCommit();
      dialog.close();
      announce(text.academic[message]);
    } catch (error) {
      const key = error.name === "QuotaExceededError" ? "quotaError" : error.code;
      const messages = text.academic.errors;
      const feedback = event.target.querySelector('[role="alert"]');
      feedback.textContent = messages[key] ?? messages.storageError;
      feedback.hidden = false;
      feedback.focus();
    } finally {
      saving = false;
      submit.disabled = false;
    }
  });
  dialog.addEventListener("click", event => {
    if (event.target.closest('[data-study="cancel"]') && !saving) dialog.close();
  });
  dialog.addEventListener("cancel", event => {
    if (saving) event.preventDefault();
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    restoreFocus();
    draft = undefined;
  });

  return {
    page: () => studyPage({ ...context(), view, notice }),
    reveal(store) {
      view = store === "exams" ? "exams" : store === "studySessions" ? "sessions" : "planning";
    },
    leave() {
      if (dialog.open && !saving) dialog.close();
      notice = undefined;
    },
    isOpen: () => dialog.open,
  };
}
