import { el } from "../../ui.js";
import { vaultFieldsFromForm, vaultStores } from "./model.js";
import { changeVault } from "./repository.js";
import { vaultForm, vaultPage, vaultResults } from "./view.js";

export function mountVault(root, context, redraw, onCommit, announce) {
  const dialog = el("dialog", { class: "vault-dialog", "aria-labelledby": "vault-dialog-title" });
  document.body.append(dialog);
  const filters = { query: "", kind: "all", collection: "all" };
  let draft;
  let saving = false;
  let notice;

  function viewContext() {
    const current = context();
    if (filters.collection && filters.collection !== "all"
      && !current.vault?.collections.some(item => item.id === filters.collection)) filters.collection = "all";
    return { ...current, filters, notice };
  }

  function updateResults() {
    const current = viewContext();
    if (current.active && current.vault) root.querySelector("#vault-results")?.replaceWith(vaultResults(current));
  }

  root.addEventListener("input", event => {
    if (event.target.id !== "vault-query") return;
    filters.query = event.target.value;
    updateResults();
  });
  root.addEventListener("change", event => {
    if (event.target.id === "vault-kind") filters.kind = event.target.value;
    else if (event.target.id === "vault-collection") filters.collection = event.target.value;
    else return;
    for (const button of root.querySelectorAll("[data-vault-collection]")) {
      button.setAttribute("aria-pressed", String(button.dataset.vaultCollection === filters.collection));
    }
    updateResults();
  });

  root.addEventListener("click", event => {
    const collection = event.target.closest("[data-vault-collection]");
    const button = event.target.closest("button[data-vault]");
    if (!collection && !button) return;
    const current = viewContext();
    if (!current.active || !current.vault || saving || dialog.open) return;
    if (collection) {
      const select = root.querySelector("#vault-collection");
      select.value = collection.dataset.vaultCollection;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return;
    }
    const { vault: action, store, record: id, focus } = button.dataset;
    if (!vaultStores.includes(store)) return;
    const record = id ? current.vault[store].find(item => item.id === id) : undefined;
    if (id && !record) return;
    draft = { action: action === "delete" ? "delete" : "save", store, record, focus, generation: current.generation };
    dialog.lang = current.locale;
    dialog.replaceChildren(...vaultForm({ ...current, draft }));
    dialog.showModal();
  });

  dialog.addEventListener("submit", async event => {
    event.preventDefault();
    const { database, text } = context();
    if (!draft || !database || saving) return;
    const form = event.target;
    const submit = form.querySelector('button[type="submit"]');
    const input = Object.fromEntries(new FormData(form));
    saving = true;
    submit.disabled = true;
    try {
      const { action, store, record, generation } = draft;
      await changeVault(database, {
        action, store, entry: record,
        fields: action === "save" ? vaultFieldsFromForm(store, input) : undefined,
      }, generation);
      const message = action === "delete" ? "deleted" : "saved";
      if (context().active) notice = message;
      await onCommit();
      dialog.close();
      announce(text.library[message]);
    } catch (error) {
      const key = error.name === "QuotaExceededError" ? "quotaError" : error.code;
      const alert = form.querySelector('[role="alert"]');
      alert.textContent = text.library.errors[key] ?? text.library.errors.storageError;
      alert.hidden = false;
      alert.focus();
    } finally {
      saving = false;
      submit.disabled = false;
    }
  });
  dialog.addEventListener("click", event => {
    if (event.target.closest('[data-vault="cancel"]') && !saving) dialog.close();
  });
  dialog.addEventListener("cancel", event => { if (saving) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    if (context().active) {
      const trigger = draft?.focus ? root.querySelector(`[data-focus="${draft.focus}"]`) : null;
      (trigger ?? root.querySelector("#vault-query"))?.focus({ preventScroll: true });
    }
    draft = undefined;
  });

  return {
    page: () => vaultPage(viewContext()),
    reveal(store) {
      Object.assign(filters, { query: "", kind: store === "collections" ? "all" : store, collection: "all" });
    },
    leave() {
      if (dialog.open && !saving) dialog.close();
      notice = undefined;
    },
    isOpen: () => dialog.open,
  };
}
