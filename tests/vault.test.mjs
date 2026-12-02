import assert from "node:assert/strict";
import { test } from "node:test";
import { makeBackup, validateBackup } from "../public/src/core/backup.js";
import { emptyFinance } from "../public/src/modules/finance/model.js";
import { emptyStudy } from "../public/src/modules/study/model.js";
import { bookmarkUrl, emptyVault, matchingItems, vaultFieldsFromForm } from "../public/src/modules/vault/model.js";

import { emptyPlanner } from "../public/src/modules/planner/model.js";

const now = "2026-12-01T09:00:00.000Z";
const preferences = { id: "preferences", locale: "tr", theme: "dark" };
const record = (index, values) => ({
  id: `e0000000-0000-4000-8000-00000000000${index}`, revision: 1, createdAt: now, updatedAt: now, ...values,
});

function fixture() {
  const collection = record(1, { name: "Research", description: "" });
  return {
    collections: [collection],
    bookmarks: [record(2, {
      url: "https://example.test/library", title: "İSTANBUL Archive", description: "Primary sources",
      collectionId: collection.id, tags: ["Geography"],
    })],
    notes: [record(3, {
      title: "ISPARTA Notes", body: "<img src=x onerror=alert(1)>\n  Read later. ",
      collectionId: null, tags: ["café", "Planning"],
    })],
  };
}

test("bookmark URLs are canonical, absolute HTTP(S) addresses without user information", () => {
  assert.equal(bookmarkUrl("HTTPS://EXAMPLE.TEST"), "https://example.test/");
  assert.equal(bookmarkUrl("http://example.test:8080/p?q=test#part"), "http://example.test:8080/p?q=test#part");
  for (const value of [
    "javascript:alert(1)", "data:text/plain,hello", "file:///tmp/foo", "ftp://example.test", "//example.test",
    "www.example.test", "https:example.test", "https:///example.test", "https://", "https://user:pass@example.test",
    "https://@example.test", "https://exa mple.test", "https://exa\nmple.test", "https://example.test\\other",
  ]) assert.throws(() => bookmarkUrl(value), { code: "invalidUrl" });
});

test("search matches titles, text, URLs and tags with Turkish casing and English case folding", () => {
  const vault = fixture();
  const search = (query, locale, filters = {}) => matchingItems(vault, {
    query, kind: "all", collection: "all", ...filters,
  }, locale).map(item => item.record.id);
  const bookmark = vault.bookmarks[0].id;
  const note = vault.notes[0].id;
  assert.deepEqual(search("istanbul sources", "tr"), [bookmark]);
  assert.deepEqual(search("ısparta", "tr"), [note]);
  assert.deepEqual(search("isparta", "tr"), []);
  assert.deepEqual(search("ISPARTA READ", "en"), [note]);
  assert.deepEqual(search("cafe\u0301 planning", "en"), [note]);
  assert.deepEqual(search("example.test Geography", "en"), [bookmark]);
  assert.deepEqual(search("sources", "en", { kind: "notes" }), []);
  assert.deepEqual(search("", "en", { collection: vault.collections[0].id }), [bookmark]);
  assert.deepEqual(search("", "en", { collection: "" }), [note]);
});

test("form parsing normalizes tags and retains plain text exactly", () => {
  const result = vaultFieldsFromForm("notes", {
    title: " Draft ", body: "  <b>text</b>\n ", collectionId: "", tags: "café, cafe\u0301, , Work ",
  });
  assert.deepEqual(result, { title: "Draft", body: "  <b>text</b>\n ", collectionId: null, tags: ["café", "Work"] });
});

test("v5 backs up Vault with existing modules and rejects invalid or detached Vault references", () => {
  const backup = makeBackup({ settings: [preferences], ...emptyFinance(), ...emptyStudy(), ...fixture(), ...emptyPlanner() }, new Date(now));
  assert.equal(backup.schemaVersion, 5);
  assert.deepEqual(validateBackup(JSON.parse(JSON.stringify(backup))), backup);
  for (const change of [
    stores => stores.collections.pop(),
    stores => stores.notes.push(stores.notes[0]),
    stores => { stores.bookmarks[0].url = "javascript:alert(1)"; },
    stores => { stores.notes[0].tags = ["x", "x"]; },
    stores => { stores.notes[0].body = "a".repeat(50001); },
  ]) {
    const candidate = structuredClone(backup);
    change(candidate.stores);
    assert.throws(() => validateBackup(candidate), { code: "invalidBackup" });
  }
});

test("an existing v3 backup keeps Study and Finance without requiring Vault stores", () => {
  const finance = emptyFinance();
  finance.financePreferences[0].currency = "EUR";
  const value = {
    format: "lifehub-backup", formatVersion: 1, schemaVersion: 3, exportedAt: now,
    stores: { settings: [preferences], ...finance, ...emptyStudy() },
  };
  assert.deepEqual(validateBackup(value), value);
  assert.equal(validateBackup(value).stores.bookmarks, undefined);
  assert.deepEqual(emptyVault(), { collections: [], bookmarks: [], notes: [] });
});
