import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BACKUP_LIMIT, backupFile, initialPreferences, makeBackup, readBackup, validateBackup,
} from "../public/src/core/backup.js";
import { emptyFinance } from "../public/src/modules/finance/model.js";
import { emptyStudy } from "../public/src/modules/study/model.js";
import en from "../public/src/locales/en.js";
import tr from "../public/src/locales/tr.js";

import { emptyVault } from "../public/src/modules/vault/model.js";

import { emptyPlanner } from "../public/src/modules/planner/model.js";

const preferences = { id: "preferences", locale: "tr", theme: "dark" };
const created = new Date("2026-12-01T09:00:00.000Z");
const validBackup = () => makeBackup({ settings: [preferences], ...emptyFinance(), ...emptyStudy(), ...emptyVault(), ...emptyPlanner() }, created);

test("initial preferences prefer the first supported browser locale", () => {
  assert.deepEqual(initialPreferences(["de", "tr-TR", "en-US"]), { ...preferences, theme: "system" });
  assert.equal(initialPreferences(["en-US", "tr"]).locale, "en");
  assert.equal(initialPreferences(["de"]).locale, "en");
});

test("both message catalogs have the same nonempty entries", () => {
  function paths(catalog, prefix = "") {
    return Object.entries(catalog).flatMap(([key, value]) => {
      if (typeof value === "object") return paths(value, prefix + key + ".");
      assert.ok(typeof value === "string" && value.trim());
      return prefix + key;
    }).sort();
  }
  assert.deepEqual(paths(en), paths(tr));
});

test("both locales provide a restore warning for every supported legacy schema", () => {
  for (const catalog of [en, tr]) {
    for (const key of ["legacyBackup", "legacyStudyBackup", "legacyVaultBackup", "legacyPlannerBackup"]) {
      assert.ok(catalog[key]?.trim(), key);
    }
  }
});

test("export serialization round-trips through the file reader", async () => {
  const backup = validBackup();
  const file = backupFile(backup);
  assert.equal(file.name, "lifehub-backup-2026-12-01.json");
  assert.equal(file.blob.type, "application/json");
  assert.deepEqual(await readBackup(file.blob), backup);
  assert.deepEqual(await readBackup(new Blob(["\uFEFF", await file.blob.text()])), backup);
  assert.notEqual(backup.stores.settings[0], preferences);
});

test("invalid JSON or an unreadable or oversized file is rejected", async () => {
  await assert.rejects(readBackup(new Blob(["{broken"])), { code: "invalidBackup" });
  await assert.rejects(readBackup({ size: 1, text: () => Promise.reject() }), { code: "unreadableBackup" });
  await assert.rejects(readBackup({ size: BACKUP_LIMIT + 1, text: assert.fail }), { code: "largeBackup" });
});

test("unknown envelope and schema versions get an upgrade error", () => {
  for (const key of ["formatVersion", "schemaVersion"]) {
    assert.throws(() => validateBackup({ ...validBackup(), [key]: 6 }), { code: "unsupportedBackup" });
    assert.throws(() => validateBackup({ ...validBackup(), [key]: "1" }), { code: "invalidBackup" });
  }
});

test("invalid timestamps, fields, preferences and extra stores are rejected", () => {
  const backup = validBackup();
  const invalid = [
    null, [], {}, { ...backup, extra: true },
    { ...backup, exportedAt: "2026-02-30T09:00:00.000Z" },
    { ...backup, exportedAt: "2026-12-01" },
    { ...backup, stores: { ...backup.stores, meta: [] } },
    { ...backup, stores: { settings: [] } },
    { ...backup, stores: { settings: [preferences, preferences] } },
    { ...backup, stores: { settings: [{ ...preferences, id: "other" }] } },
    { ...backup, stores: { settings: [{ ...preferences, theme: "sepia" }] } },
    { ...backup, stores: { settings: [{ ...preferences, locale: "de" }] } },
    { ...backup, stores: { settings: [{ ...preferences, extra: true }] } },
  ];
  for (const value of invalid) {
    assert.throws(() => validateBackup(value), { code: "invalidBackup" });
  }
});

test("M1 backup remains valid without Finance stores", async () => {
  const legacy = { ...validBackup(), schemaVersion: 1, stores: { settings: [preferences] } };
  assert.deepEqual(await readBackup(backupFile(legacy).blob), legacy);
});

test("v5 backups still reject ledger currency and Finance record inconsistencies", () => {
  const finance = emptyFinance();
  const date = created.toISOString();
  const record = { id: "a0000000-0000-4000-8000-000000000001", createdAt: date, updatedAt: date, revision: 1 };
  finance.subscriptions = [{
    ...record, name: "Internet", category: "utilities", amountMinor: 80001, cadence: "monthly",
    anchorDate: "2026-01-31", nextDueDate: "2026-12-31", trialEndDate: null, active: true, notes: "",
  }];
  finance.transactions = [{
    ...record, id: "a0000000-0000-4000-8000-000000000002", kind: "expense",
    title: "Internet", category: "utilities", amountMinor: 80001, date: "2026-11-30",
    notes: "", subscriptionId: record.id, scheduledDueDate: "2026-11-30",
  }];
  finance.budgets = [{ ...record, id: "a0000000-0000-4000-8000-000000000003", month: "2026-12", category: "all", limitMinor: 0 }];
  const backup = makeBackup({ settings: [preferences], ...finance, ...emptyStudy(), ...emptyVault(), ...emptyPlanner() }, created);
  assert.deepEqual(validateBackup(backup), backup);
  const change = [
    (stores) => stores.financePreferences[0].currency = "JPY",
    (stores) => stores.transactions[0].amountMinor = 0.2,
    (stores) => stores.transactions[0].currency = "GBP",
    (stores) => stores.transactions[0].scheduledDueDate = "2026-12-31",
    (stores) => stores.subscriptions[0].nextDueDate = "2026-12-29",
    (stores) => stores.budgets.push({ ...stores.budgets[0], id: "a0000000-0000-4000-8000-000000000004" }),
    (stores) => stores.transactions.push({ ...stores.transactions[0], id: "a0000000-0000-4000-8000-000000000004" }),
  ];
  for (const mutate of change) {
    const candidate = structuredClone(backup);
    mutate(candidate.stores);
    assert.throws(() => validateBackup(candidate), { code: "invalidBackup" });
  }
  const deletedSubscription = structuredClone(backup);
  deletedSubscription.stores.subscriptions = [];
  assert.equal(validateBackup(deletedSubscription).stores.transactions.length, 1);
});

test("valid backups above 10 MiB round-trip and still reject invalid records", async () => {
  const backup = validBackup();
  const stamp = created.toISOString();
  const body = "İ".repeat(50000);
  backup.stores.notes = Array.from({ length: 112 }, (_, index) => ({
    id: `a0000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    createdAt: stamp, updatedAt: stamp, revision: 1, title: "Synthetic note", tags: [], collectionId: null, body,
  }));
  const { blob } = backupFile(backup);
  assert.ok(blob.size > 10 * 1024 * 1024);
  assert.deepEqual(await readBackup(blob), backup);
  backup.stores.notes.at(-1).collectionId = "a0000000-0000-4000-8000-000000000999";
  await assert.rejects(readBackup(new Blob([JSON.stringify(backup)])), { code: "invalidBackup" });
});

test("export rejects a valid snapshot above the shared UTF-8 byte limit", () => {
  const backup = validBackup();
  const stamp = created.toISOString();
  const body = "İ".repeat(50000);
  backup.stores.notes = Array.from({ length: Math.ceil(BACKUP_LIMIT / 100000) }, (_, index) => ({
    id: `a0000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    createdAt: stamp, updatedAt: stamp, revision: 1, title: "Synthetic note", tags: [], collectionId: null, body,
  }));
  assert.throws(() => backupFile(backup), { code: "largeBackup" });
});

test("capacity accounting matches UTF-8 export bytes through additions, edits and deletions", async () => {
  const { measureBackupCapacity, updateBackupCapacity } = await import("../public/src/core/backup.js");
  const backup = validBackup();
  const capacity = measureBackupCapacity(backup.stores);
  const stamp = created.toISOString();
  const note = {
    id: "a0000000-0000-4000-8000-000000000001", createdAt: stamp, updatedAt: stamp, revision: 1,
    title: "İstanbul", tags: [], collectionId: null, body: 'Quoted "text" and a newline\n🚲',
  };
  assert.equal(capacity.bytes, backupFile(backup).blob.size);
  updateBackupCapacity(capacity, "notes", undefined, note);
  backup.stores.notes.push(note);
  assert.equal(capacity.bytes, backupFile(backup).blob.size);
  const second = { ...note, id: "a0000000-0000-4000-8000-000000000002" };
  updateBackupCapacity(capacity, "notes", undefined, second);
  backup.stores.notes.push(second);
  assert.equal(capacity.bytes, backupFile(backup).blob.size);
  const edited = { ...note, body: "Shorter", revision: 2 };
  updateBackupCapacity(capacity, "notes", note, edited);
  backup.stores.notes[0] = edited;
  assert.equal(capacity.bytes, backupFile(backup).blob.size);
  updateBackupCapacity(capacity, "notes", second);
  updateBackupCapacity(capacity, "notes", edited);
  backup.stores.notes.length = 0;
  assert.deepEqual(capacity, measureBackupCapacity(backup.stores));
});

test("capacity allows the exact limit and permits reducing an older oversized workspace", async () => {
  const { enforceBackupCapacity } = await import("../public/src/core/backup.js");
  for (const [before, after] of [
    [BACKUP_LIMIT - 1, BACKUP_LIMIT],
    [BACKUP_LIMIT + 200, BACKUP_LIMIT + 100],
    [BACKUP_LIMIT + 1, BACKUP_LIMIT + 1],
  ]) assert.doesNotThrow(() => enforceBackupCapacity(before, after));
  for (const before of [BACKUP_LIMIT - 1, BACKUP_LIMIT]) {
    assert.throws(() => enforceBackupCapacity(before, BACKUP_LIMIT + 1), { code: "backupCapacityExceeded" });
  }
  assert.throws(() => enforceBackupCapacity(BACKUP_LIMIT + 1, BACKUP_LIMIT + 2), { code: "backupCapacityExceeded" });
});
