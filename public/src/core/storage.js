import { defaultLedger, emptyFinance, financeStores } from "../modules/finance/model.js";
import {
  enforceBackupCapacity, initialPreferences, LifeHubError, makeBackup, measureBackupCapacity, SCHEMA_VERSION,
  updateBackupCapacity, validateBackup, validatedPreferences,
} from "./backup.js";

import { emptyStudy, studyStores } from "../modules/study/model.js";
import { emptyVault, itemStores, vaultStores } from "../modules/vault/model.js";

import { emptyPlanner, plannerStores } from "../modules/planner/model.js";

const baseStores = ["settings", "meta"];
const moduleStores = [...financeStores, ...studyStores, ...vaultStores, ...plannerStores];
const exportStores = ["settings", ...moduleStores];
const migrations = [
  (database, preferences) => {
    database.createObjectStore("settings", { keyPath: "id" }).add(preferences);
    database.createObjectStore("meta", { keyPath: "id" })
      .add({ id: "state", dataRevision: 0, restoreGeneration: 0 });
  },
  database => {
    database.createObjectStore("financePreferences", { keyPath: "id" }).add(defaultLedger);
    database.createObjectStore("subscriptions", { keyPath: "id" }).createIndex("nextDueDate", "nextDueDate");
    const transactions = database.createObjectStore("transactions", { keyPath: "id" });
    transactions.createIndex("date", "date");
    transactions.createIndex("payment", ["subscriptionId", "scheduledDueDate"], { unique: true });
    database.createObjectStore("budgets", { keyPath: "id" })
      .createIndex("monthCategory", ["month", "category"], { unique: true });
  },
  database => {
    const initial = emptyStudy();
    for (const name of studyStores) {
      const store = database.createObjectStore(name, { keyPath: "id" });
      for (const record of initial[name]) store.add(record);
      for (const index of {
        terms: ["startDate"], courses: ["termId"], exams: ["courseId", "date"], studySessions: ["courseId", "date"],
      }[name] ?? []) store.createIndex(index, index);
    }
  },
  database => {
    for (const name of vaultStores) {
      const store = database.createObjectStore(name, { keyPath: "id" });
      if (itemStores.includes(name)) store.createIndex("collectionId", "collectionId");
    }
  },
  database => {
    database.createObjectStore("calendarEvents", { keyPath: "id" }).createIndex("date", "date");
    database.createObjectStore("tasks", { keyPath: "id" }).createIndex("dueDate", "dueDate");
  },
];

export function openStorage({ onStatus = () => {}, languages = navigator.languages } = {}) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("lifehub", SCHEMA_VERSION);
    request.onupgradeneeded = event => {
      for (const migrate of migrations.slice(event.oldVersion, event.newVersion)) {
        migrate(request.result, initialPreferences(languages));
      }
    };
    request.onblocked = () => onStatus("blocked");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        onStatus("reload");
      };
      database.onclose = () => onStatus("unavailable");
      resolve(database);
    };
  });
}

export function transaction(database, stores, mode, execute) {
  return new Promise((resolve, reject) => {
    const tx = database.transaction(stores, mode);
    let result;
    let failure;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure ?? tx.error ?? new LifeHubError("storageError"));
    const guard = callback => (...args) => {
      try {
        callback(...args);
      } catch (error) {
        failure = error;
        tx.abort();
      }
    };
    guard(execute)(tx, value => { result = value; }, guard);
  });
}

function readState(tx, guard, callback) {
  const settings = tx.objectStore("settings").get("preferences");
  const metadata = tx.objectStore("meta").get("state");
  metadata.onsuccess = guard(() => {
    if (!settings.result || !metadata.result) throw new LifeHubError("storageError");
    callback({ preferences: settings.result, ...metadata.result });
  });
}

function readStores(tx, stores, guard, callback) {
  const requests = stores.map(store => tx.objectStore(store).getAll());
  requests.at(-1).onsuccess = guard(() => callback(
    Object.fromEntries(stores.map((store, index) => [store, requests[index].result])),
  ));
}

// All data mutations share the metadata lock and commit their size delta with the records.
export function workspaceWrite(database, execute) {
  return transaction(database, ["meta", ...exportStores], "readwrite", (tx, complete, guard) => {
    function start(capacity, revision) {
      const before = capacity.bytes;
      const write = (store, previous, next, { insert = false } = {}) => {
        updateBackupCapacity(capacity, store.name, previous, next);
        if (insert) store.add(next);
        else if (next) store.put(next);
        else store.delete(previous.id);
      };
      const done = value => {
        enforceBackupCapacity(before, capacity.bytes);
        tx.objectStore("meta").put({ id: "backup-capacity", ...capacity, revision: revision + 1 });
        complete(value);
      };
      execute(tx, done, guard, write);
    }
    const meta = tx.objectStore("meta");
    const state = meta.get("state");
    const request = meta.get("backup-capacity");
    request.onsuccess = guard(() => {
      const revision = state.result?.dataRevision;
      if (revision !== undefined && request.result?.revision === revision) start(request.result, revision);
      else readStores(tx, exportStores, guard, stores => start(measureBackupCapacity(stores), revision));
    });
  });
}

export function getState(database) {
  return transaction(database, [...baseStores, ...moduleStores], "readonly", (tx, done, guard) => {
    const capacity = tx.objectStore("meta").get("backup-capacity");
    readState(tx, guard, state => readStores(tx, moduleStores, guard, stores => {
      const backupCapacity = capacity.result?.revision === state.dataRevision ? capacity.result
        : measureBackupCapacity({ settings: [state.preferences], ...stores });
      const group = names => Object.fromEntries(names.map(name => [name, stores[name]]));
      done({ ...state, backupCapacity, finance: group(financeStores), study: group(studyStores), vault: group(vaultStores), planner: group(plannerStores) });
    }));
  });
}

export function savePreference(database, key, value, previous) {
  if (key !== "locale" && key !== "theme") return Promise.reject(new LifeHubError("storageError"));
  return workspaceWrite(database, (tx, done, guard, write) => {
    readState(tx, guard, current => {
      if (current.restoreGeneration !== previous.restoreGeneration
        || current.preferences[key] !== previous.preferences[key]) {
        throw new LifeHubError("preferenceConflict");
      }
      const preferences = validatedPreferences({ ...current.preferences, [key]: value });
      const dataRevision = current.dataRevision + 1;
      write(tx.objectStore("settings"), current.preferences, preferences);
      tx.objectStore("meta").put({ id: "state", dataRevision, restoreGeneration: current.restoreGeneration });
      done({ ...current, preferences, dataRevision });
    });
  });
}

export function exportSnapshot(database) {
  return transaction(database, exportStores, "readonly", (tx, done, guard) => {
    readStores(tx, exportStores, guard, stores => done(makeBackup(stores)));
  });
}

export async function restoreSnapshot(database, value, expectedRevision) {
  const backup = validateBackup(value);
  const records = {
    ...(backup.schemaVersion < 2 ? emptyFinance() : {}),
    ...(backup.schemaVersion < 3 ? emptyStudy() : {}),
    ...(backup.schemaVersion < 4 ? emptyVault() : {}),
    ...(backup.schemaVersion < 5 ? emptyPlanner() : {}),
    ...backup.stores,
  };
  const capacity = measureBackupCapacity(records);
  enforceBackupCapacity(0, capacity.bytes);
  return transaction(database, ["meta", ...exportStores], "readwrite", (tx, done, guard) => {
    readState(tx, guard, current => {
      if (current.dataRevision !== expectedRevision) throw new LifeHubError("restoreConflict");
      for (const name of exportStores) {
        const store = tx.objectStore(name);
        store.clear();
        for (const record of records[name]) store.add(record);
      }
      tx.objectStore("meta").put({
        id: "state", dataRevision: current.dataRevision + 1, restoreGeneration: current.restoreGeneration + 1,
      });
      tx.objectStore("meta").put({ id: "backup-capacity", ...capacity, revision: current.dataRevision + 1 });
      done();
    });
  });
}
