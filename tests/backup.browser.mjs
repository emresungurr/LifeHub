// Run against a loopback static server and a temporary Chromium debugging profile.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { BACKUP_LIMIT, backupFile, makeBackup, measureBackupCapacity, updateBackupCapacity } from "../public/src/core/backup.js";
import { emptyFinance } from "../public/src/modules/finance/model.js";
import { emptyPlanner } from "../public/src/modules/planner/model.js";
import { emptyStudy } from "../public/src/modules/study/model.js";
import { emptyVault } from "../public/src/modules/vault/model.js";

const origin = new URL(process.argv[2] ?? "http://127.0.0.1:8092");
const debuggerOrigin = new URL(process.argv[3] ?? "http://127.0.0.1:9231");
for (const url of [origin, debuggerOrigin]) assert.equal(url.hostname, "127.0.0.1");
const directory = await mkdtemp(join(tmpdir(), "lifehub-backup-test-"));
const connections = [];
const contexts = [];

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  connections.push(socket);
  let id = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  };
  return (method, params = {}) => new Promise((resolve, reject) => {
    const request = ++id;
    pending.set(request, { resolve, reject });
    socket.send(JSON.stringify({ method, params, id: request }));
  });
}

async function until(check, name) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const result = await check();
    if (result) return result;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${name}`);
}

function fixture() {
  const date = new Date("2026-12-02T09:00:00Z");
  const timestamp = date.toISOString();
  const vault = emptyVault();
  vault.notes = Array.from({ length: 112 }, (_, index) => ({
    id: `a0000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    revision: 1, createdAt: timestamp, updatedAt: timestamp, title: `Sample note ${index}`,
    body: "İ".repeat(50000), collectionId: null, tags: [],
  }));
  return makeBackup({
    settings: [{ id: "preferences", locale: "en", theme: "dark" }],
    ...emptyFinance(), ...emptyStudy(), ...vault, ...emptyPlanner(),
  }, date);
}

let browser;
try {
  const info = await (await fetch(new URL("/json/version", debuggerOrigin))).json();
  browser = await connect(info.webSocketDebuggerUrl);
  async function openSettings() {
    const { browserContextId } = await browser("Target.createBrowserContext");
    contexts.push(browserContextId);
    const { targetId } = await browser("Target.createTarget", { url: "about:blank", browserContextId });
    const target = await until(async () => {
      const targets = await (await fetch(new URL("/json/list", debuggerOrigin))).json();
      return targets.find(item => item.id === targetId);
    }, "browser target");
    const send = await connect(target.webSocketDebuggerUrl);
    async function evaluate(expression) {
      const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    }
    const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    async function text(value, selector = "main") {
      try {
        await until(() => evaluate(
          `document.querySelector(${JSON.stringify(selector)})?.innerText.includes(${JSON.stringify(value)})`,
        ), value);
      } catch (error) {
        const actual = await evaluate(`document.querySelector(${JSON.stringify(selector)})?.innerText`);
        throw new Error(`${error.message}. Observed ${actual?.slice(-1200)}`);
      }
    }
    async function choose(file) {
      const { root } = await send("DOM.getDocument");
      const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector: "#backup-file" });
      await send("DOM.setFileInputFiles", { nodeId, files: [file] });
    }
    const snapshot = () => evaluate(`(async () => {
      const storage = await import("./src/core/storage.js");
      const database = await storage.openStorage();
      try {
        const { stores } = await storage.exportSnapshot(database);
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(stores)));
        const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
        return { hash, notes: stores.notes.length };
      } finally { database.close(); }
    })()`);
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: "Object.defineProperty(navigator, 'languages', { value: ['en-US', 'en'] });",
    });
    await send("Page.navigate", { url: new URL("#/settings", origin).href });
    await until(() => evaluate('document.querySelector("[data-action=import]")?.disabled === false'), "Settings storage");
    return { browserContextId, click, choose, evaluate, snapshot, text };
  }

  const expected = fixture();
  const input = join(directory, "synthetic.json");
  await writeFile(input, Buffer.from(await backupFile(expected).blob.arrayBuffer()));
  const invalid = join(directory, "invalid.json");
  await writeFile(invalid, "{invalid");

  const source = await openSettings();
  await source.choose(input);
  await source.text("112", 'dialog[open]');
  const confirmation = await source.evaluate('document.querySelector("dialog[open]").innerText');
  assert.doesNotMatch(confirmation, /\bnull\b/, "Absent warnings and notices must leave no placeholder text");
  await source.click("[data-action=restore]");
  await source.text("Backup restored");
  const downloads = join(directory, "downloads");
  await browser("Browser.setDownloadBehavior", { browserContextId: source.browserContextId, behavior: "allow", downloadPath: downloads });
  await source.click("[data-action=export]");
  const exported = await until(async () => {
    const entries = await readdir(downloads).catch(error => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    return entries.find(entry => entry.endsWith(".json"));
  }, "JSON download");
  const exportedPath = join(downloads, exported);
  const exportedBytes = await readFile(exportedPath);
  assert.ok(exportedBytes.length > 10 * 1024 * 1024);
  assert.deepEqual(JSON.parse(exportedBytes).stores, expected.stores);

  const destination = await openSettings();
  assert.equal((await destination.snapshot()).notes, 0);
  await destination.choose(exportedPath);
  await destination.text("112", 'dialog[open]');
  await destination.click("[data-action=restore]");
  await destination.text("Backup restored");
  const original = await destination.snapshot();
  assert.equal(original.hash, createHash("sha256").update(JSON.stringify(expected.stores)).digest("hex"));

  await destination.choose(invalid);
  await destination.text("This file is not a valid LifeHub backup.");
  assert.deepEqual(await destination.snapshot(), original);

  const alternate = structuredClone(expected);
  alternate.stores.settings[0].theme = "light";
  alternate.stores.notes.splice(1);
  alternate.stores.notes[0].title = "Replacement note";
  const alternatePath = join(directory, "alternate.json");
  await writeFile(alternatePath, Buffer.from(await backupFile(alternate).blob.arrayBuffer()));
  await destination.choose(alternatePath);
  await until(() => destination.evaluate("document.querySelector('dialog')?.open"), "replacement preview");
  // Force an actual duplicate-key request after replacement has started.
  await destination.evaluate(`(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (value) {
      const request = add.call(this, value);
      if (this.name === "notes") {
        IDBObjectStore.prototype.add = add;
        add.call(this, value);
      }
      return request;
    };
  })()`);
  await destination.click("[data-action=restore]");
  await destination.text("The replacement was not completed.");
  assert.deepEqual(await destination.snapshot(), original);
  await destination.choose(alternatePath);
  await until(() => destination.evaluate("document.querySelector('dialog')?.open"), "retry preview");
  await destination.click("[data-action=restore]");
  await destination.text("Backup restored");
  assert.equal((await destination.snapshot()).hash, createHash("sha256").update(JSON.stringify(alternate.stores)).digest("hex"));
  const near = fixture();
  near.stores.notes = [];
  const capacity = measureBackupCapacity(near.stores);
  const largeNote = { ...expected.stores.notes[0], body: "İ".repeat(50000) };
  const addNote = body => {
    const id = `b0000000-0000-4000-8000-${String(near.stores.notes.length).padStart(12, "0")}`;
    const note = { ...largeNote, id, body };
    updateBackupCapacity(capacity, "notes", undefined, note);
    near.stores.notes.push(note);
  };
  while (BACKUP_LIMIT - capacity.bytes > 100400) addNote(largeNote.body);
  const sizeBeforePadding = capacity.bytes;
  addNote("");
  const padding = BACKUP_LIMIT - capacity.bytes - 400;
  if (padding > 0) {
    const note = near.stores.notes.at(-1);
    const filled = { ...note, body: "İ".repeat(Math.floor(padding / 2)) + "x".repeat(padding % 2) };
    updateBackupCapacity(capacity, "notes", note, filled);
    near.stores.notes[near.stores.notes.length - 1] = filled;
  } else {
    assert.fail(`Invalid near-limit fixture at ${sizeBeforePadding} bytes`);
  }
  const nearPath = join(directory, "near-limit.json");
  await writeFile(nearPath, Buffer.from(await backupFile(near).blob.arrayBuffer()));
  await destination.choose(nearPath);
  await until(() => destination.evaluate("document.querySelector('dialog')?.open"), "near-limit preview");
  await destination.click("[data-action=restore]");
  await destination.text("Backup capacity is nearly full");
  const round = await destination.evaluate(`(async () => {
    const storage = await import("./src/core/storage.js");
    const { changePlanner } = await import("./src/modules/planner/repository.js");
    const { changeVault } = await import("./src/modules/vault/repository.js");
    const db = await storage.openStorage();
    try {
      const state = await storage.getState(db);
      const save = suffix => changePlanner(db, {
        store: "tasks", action: "save", fields: { title: "x".repeat(110) + suffix, description: "", dueDate: null },
      }, state.restoreGeneration);
      const writes = await Promise.allSettled([save("A"), save("B")]);
      const full = await storage.getState(db);
      await changeVault(db, { store: "notes", action: "delete", entry: full.vault.notes[0] }, full.restoreGeneration);
      await save("C");
      const recovered = await storage.getState(db);
      return {
        original: state.backupCapacity.bytes, full: full.backupCapacity.bytes, tasks: full.planner.tasks.length,
        codes: writes.map(result => result.reason?.code ?? result.status).sort(),
        recovered: recovered.backupCapacity.bytes, recoveredTasks: recovered.planner.tasks.length,
        notes: recovered.vault.notes.length,
      };
    } finally { db.close(); }
  })()`);
  assert.equal(round.original, capacity.bytes);
  assert.deepEqual(round.codes, ["backupCapacityExceeded", "fulfilled"]);
  assert.equal(round.tasks, 1);
  assert.ok(round.full <= BACKUP_LIMIT);
  assert.ok(round.recovered < round.full);
  assert.equal(round.recoveredTasks, 2);
  assert.equal(round.notes, near.stores.notes.length - 1);
  console.log("PASS near-limit warning, concurrent write guard and recovery by deletion");

  console.log(`PASS ${exportedBytes.length} byte export, clean-context restore across all 16 stores, invalid-file rejection, and IndexedDB rollback`);
} finally {
  for (const browserContextId of contexts) await browser("Target.disposeBrowserContext", { browserContextId });
  for (const socket of connections) socket.close();
  await rm(directory, { recursive: true, force: true });
}
