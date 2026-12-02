import { workspaceWrite } from "../../core/storage.js";
import { bookmarkUrl, itemStores, validateVaultFields, VaultError, vaultStores } from "./model.js";

function savedRecord(fields, record) {
  const now = new Date().toISOString();
  return {
    ...fields, id: record?.id ?? crypto.randomUUID(), revision: (record?.revision ?? 0) + 1,
    createdAt: record?.createdAt ?? now, updatedAt: now,
  };
}

function saveRecord(tx, store, fields, record, guard, done, write) {
  validateVaultFields(store.name, fields);
  const save = () => {
    const values = store.name === "bookmarks" ? { ...fields, url: bookmarkUrl(fields.url) } : fields;
    write(store, record, savedRecord(values, record));
    done();
  };
  if (!fields.collectionId) {
    save();
    return;
  }
  const request = tx.objectStore("collections").getKey(fields.collectionId);
  request.onsuccess = guard(() => {
    if (!request.result) throw new VaultError("invalidCollection");
    save();
  });
}

function deleteRecord(tx, store, record, guard, done, write) {
  write(store, record);
  if (store.name !== "collections") {
    done();
    return;
  }
  const requests = itemStores.map(name => tx.objectStore(name).index("collectionId").getAll(record.id));
  requests.at(-1).onsuccess = guard(() => {
    itemStores.forEach((name, index) => {
      const items = tx.objectStore(name);
      for (const item of requests[index].result) {
        write(items, item, savedRecord({ ...item, collectionId: null }, item));
      }
    });
    done();
  });
}

export function changeVault(database, command, generation) {
  const { action, entry, fields, store: name } = command;
  if (!vaultStores.includes(name)) throw new VaultError("conflict");
  return workspaceWrite(database, (tx, complete, guard, write) => {
    const meta = tx.objectStore("meta");
    const request = meta.get("state");
    request.onsuccess = guard(() => {
      const state = request.result;
      if (!state || state.restoreGeneration !== generation) throw new VaultError("conflict");
      const done = () => {
        meta.put({ ...state, dataRevision: state.dataRevision + 1 });
        complete();
      };
      const store = tx.objectStore(name);
      if (action === "save" && !entry) {
        saveRecord(tx, store, fields, undefined, guard, done, write);
        return;
      }
      if (!entry) throw new VaultError("conflict");
      const existing = store.get(entry.id);
      existing.onsuccess = guard(() => {
        const record = existing.result;
        if (!record || record.revision !== entry.revision) throw new VaultError("conflict");
        if (action === "delete") deleteRecord(tx, store, record, guard, done, write);
        else if (action === "save") saveRecord(tx, store, fields, record, guard, done, write);
        else throw new VaultError("conflict");
      });
    });
  });
}
