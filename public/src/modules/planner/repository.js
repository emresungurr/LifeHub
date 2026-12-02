import { workspaceWrite } from "../../core/storage.js";
import { PlannerError, plannerStores, validatePlannerFields } from "./model.js";

export function changePlanner(database, command, generation) {
  const { action, store: name, entry, fields } = command;
  if (!plannerStores.includes(name)) throw new PlannerError("conflict");
  return workspaceWrite(database, (tx, complete, guard, write) => {
    const meta = tx.objectStore("meta");
    const request = meta.get("state");
    request.onsuccess = guard(() => {
      const state = request.result;
      if (!state || state.restoreGeneration !== generation) throw new PlannerError("conflict");
      const store = tx.objectStore(name);
      const done = () => {
        meta.put({ ...state, dataRevision: state.dataRevision + 1 });
        complete();
      };
      const save = (values, previous) => {
        validatePlannerFields(name, values);
        const now = new Date().toISOString();
        write(store, previous, {
          ...values, id: previous?.id ?? crypto.randomUUID(), revision: (previous?.revision ?? 0) + 1,
          createdAt: previous?.createdAt ?? now, updatedAt: now,
        });
        done();
      };
      if (action === "save" && !entry) {
        save(name === "tasks" ? { ...fields, completedAt: null } : fields);
        return;
      }
      if (!entry) throw new PlannerError("conflict");
      const lookup = store.get(entry.id);
      lookup.onsuccess = guard(() => {
        const record = lookup.result;
        if (!record || record.revision !== entry.revision) throw new PlannerError("conflict");
        if (action === "delete") {
          write(store, record);
          done();
        } else if (action === "save") {
          save(name === "tasks" ? { ...fields, completedAt: record.completedAt } : fields, record);
        } else if (name === "tasks" && action === "complete" && record.completedAt === null) {
          save({ ...record, completedAt: new Date().toISOString() }, record);
        } else if (name === "tasks" && action === "reopen" && record.completedAt !== null) {
          save({ ...record, completedAt: null }, record);
        } else {
          throw new PlannerError("conflict");
        }
      });
    });
  });
}
