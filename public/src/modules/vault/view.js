import { el, icon, page, pageHeader } from "../../ui.js";
import { bookmarkUrl, matchingItems } from "./model.js";

const labels = {
  collections: ["newCollection", "editCollection"],
  bookmarks: ["newBookmark", "editBookmark"],
  notes: ["newNote", "editNote"],
};

function button(label, action, store, record, primary = false) {
  return el("button", {
    type: "button", class: `button ${primary ? "primary" : "secondary"}${action === "delete" ? " quiet-danger" : ""}`,
    "data-vault": action, "data-store": store, "data-record": record?.id,
    "data-focus": `vault-${action}-${store}-${record?.id ?? ""}`,
    "aria-label": record ? `${label} · ${record.name ?? record.title}` : null,
  }, label);
}

function tools(words, store, record) {
  return el("div", { class: "button-group" },
    button(words.edit, "edit", store, record), button(words.delete, "delete", store, record));
}

function option(value, label, selected) {
  return el("option", { value, selected: value === selected }, label);
}

function commonCollections(vault, words, current) {
  return [option("", words.unfiled, current), ...vault.collections.map(item => option(item.id, item.name, current))];
}

function collectionPanel(vault, words, locale, filters) {
  const counts = new Map(vault.collections.map(record => [record.id, 0]));
  for (const items of [vault.bookmarks, vault.notes]) {
    for (const item of items) {
      if (counts.has(item.collectionId)) counts.set(item.collectionId, counts.get(item.collectionId) + 1);
    }
  }
  const format = new Intl.NumberFormat(locale);
  return el("section", { class: "panel vault-collections" },
    el("div", { class: "vault-panel-heading" }, el("h2", {}, words.collections),
      button(words.newCollection, "new", "collections")),
    vault.collections.length ? el("ul", { class: "vault-list vault-shelves" },
      el("li", {}, collectionFilter(words.allCollections, "all", filters.collection, vault.bookmarks.length + vault.notes.length, format)), vault.collections.map(record => el("li", { "data-source": `collections:${record.id}` },
      el("h3", {}, collectionFilter(record.name, record.id, filters.collection, counts.get(record.id), format)),
      record.description ? el("p", { class: "muted vault-text" }, record.description) : null,
      tools(words, "collections", record),
    ))) : el("p", { class: "muted" }, words.noCollections));
}

function collectionFilter(label, value, current, count, format) {
  return el("button", { type: "button", class: "vault-shelf", "data-vault-collection": value,
    "aria-pressed": String(current === value) }, icon("vault"), el("span", {}, label), el("strong", {}, format.format(count)));
}

function itemCard(words, { store, record }, collection, showBody) {
  const bookmark = store === "bookmarks";
  const kind = bookmark ? words.bookmark : words.note;
  const visible = bookmark ? bookmarkUrl(record.url) : null;
  return el("li", { class: `panel vault-item item-${store}`, "data-source": `${store}:${record.id}` },
    el("header", { class: "vault-item-heading" },
      el("span", { class: "module-icon vault" }, icon(bookmark ? "vault" : "note")),
      el("div", {},
        el("p", { class: "muted small" }, collection ? `${kind} · ${collection}` : kind),
        el("h3", {}, record.title))),
    bookmark ? el("div", {},
      el("p", { class: "vault-address muted small" }, visible),
      record.description ? el("p", { class: "vault-text" }, record.description) : null)
      : record.body ? el("details", { open: showBody },
        el("summary", {}, words.readNote), el("p", { class: "vault-text" }, record.body)) : null,
    record.tags.length ? el("ul", { class: "vault-tags", "aria-label": words.tags },
      record.tags.map(tag => el("li", {}, tag))) : null,
    el("div", { class: "vault-item-actions" },
      visible ? el("a", { href: visible, target: "_blank", rel: "noopener noreferrer", referrerpolicy: "no-referrer",
        "aria-label": `${words.openLink} · ${record.title}` }, words.openLink) : null,
      tools(words, store, record)),
  );
}

export function vaultResults({ vault, text, locale, filters }) {
  const words = text.library;
  const collections = new Map(vault.collections.map(record => [record.id, record.name]));
  const selected = matchingItems(vault, filters, locale);
  const filtered = filters.query.trim() || filters.kind !== "all" || filters.collection !== "all";
  const count = new Intl.NumberFormat(locale).format(selected.length);
  return el("section", { id: "vault-results", "aria-labelledby": "vault-results-title" },
    el("div", { class: "vault-panel-heading" }, el("h2", { id: "vault-results-title" }, words.items),
      el("span", { class: "muted small", role: "status" }, count)),
    selected.length ? el("ul", { class: "vault-list vault-items" }, selected.map(item =>
      itemCard(words, item, collections.get(item.record.collectionId), Boolean(filters.query.trim()))))
      : el("p", { class: "panel muted" }, filtered ? words.noMatches : words.empty));
}

export function vaultPage(context) {
  const { vault, text, locale, filters, notice, loading } = context;
  const words = text.library;
  if (!vault) return page(pageHeader(text.vault, text.vaultSummary),
    el("p", { class: "panel muted" }, loading ? words.loading : words.unavailable));
  return page(
    pageHeader(text.vault, text.vaultSummary, el("div", { class: "button-group" },
      button(words.newBookmark, "new", "bookmarks", undefined, true), button(words.newNote, "new", "notes"))),
    el("div", { class: "vault-filters" },
      el("label", { class: "vault-field" }, words.search,
        el("input", { type: "search", value: filters.query, id: "vault-query", "data-focus": "vault-query", maxlength: 250,
          placeholder: words.searchHint })),
      el("label", { class: "vault-field" }, words.itemType,
        el("select", { id: "vault-kind", "data-focus": "vault-kind" },
          ["all", "bookmarks", "notes"].map(kind => option(kind, kind === "all" ? words.allItems : words[kind], filters.kind)))),
      el("label", { class: "vault-field" }, words.collection,
        el("select", { id: "vault-collection", "data-focus": "vault-collection" },
          option("all", words.allCollections, filters.collection), commonCollections(vault, words, filters.collection))),
    ),
    notice ? el("p", { class: "feedback vault-status" }, words[notice]) : null,
    el("div", { class: "vault-grid" }, vaultResults(context), collectionPanel(vault, words, locale, filters)),
  );
}

function input(label, name, value, attributes = {}) {
  return el("label", { class: "vault-field" }, label, el("input", { name, value: value ?? "", ...attributes }));
}

function area(label, name, value, maxlength, rows) {
  return el("label", { class: "vault-field" }, label, el("textarea", { name, maxlength, rows }, value ?? ""));
}

export function vaultForm({ text, vault, draft, filters }) {
  const { action, store, record } = draft;
  const words = text.library;
  const deleting = action === "delete";
  let fields;
  if (deleting) {
    fields = [el("p", { class: "muted" }, store === "collections" ? words.deleteCollection : words.deleteItem)];
  } else if (store === "collections") {
    fields = [
      input(words.name, "name", record?.name, { autofocus: true, required: true, maxlength: 100 }),
      area(words.description, "description", record?.description, 1000, 3),
    ];
  } else {
    const collectionId = record ? record.collectionId ?? "" : filters.collection === "all" ? "" : filters.collection;
    fields = [
      input(words.title, "title", record?.title, { autofocus: true, required: true, maxlength: 120 }),
      store === "bookmarks" ? input(words.url, "url", record?.url, { type: "url", inputmode: "url", required: true, maxlength: 2048 }) : null,
      store === "bookmarks" ? area(words.description, "description", record?.description, 1000, 3)
        : area(words.body, "body", record?.body, 50000, 7),
      el("label", { class: "vault-field" }, words.collection,
        el("select", { name: "collectionId" }, commonCollections(vault, words, collectionId))),
      input(words.tags, "tags", record?.tags.join(", "), { "aria-describedby": "vault-tags-hint" }),
      el("p", { id: "vault-tags-hint", class: "muted small" }, words.tagsHint),
    ];
  }
  return [
    el("h2", { id: "vault-dialog-title" }, deleting ? words.deleteTitle : words[labels[store][record ? 1 : 0]]),
    el("form", { class: "vault-form" }, fields,
      el("p", { role: "alert", class: "feedback error", tabindex: "-1", hidden: true }),
      el("div", { class: "button-group" },
        el("button", { type: "button", class: "button secondary", "data-vault": "cancel", autofocus: deleting }, text.cancel),
        el("button", { type: "submit", class: `button ${deleting ? "danger" : "primary"}` }, deleting ? words.delete : words.save))),
  ];
}
