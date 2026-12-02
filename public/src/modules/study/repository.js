import { workspaceWrite } from "../../core/storage.js";
import { scaleFitsCourses, StudyError, studyRecords, validateStudyFields } from "./model.js";

const parents = { courses: ["terms", "termId"], exams: ["courses", "courseId"], studySessions: ["courses", "courseId"] };
const children = { terms: ["courses"], courses: ["exams", "studySessions"] };

function saveRecord(tx, store, fields, record, scale, guard, done, write) {
  validateStudyFields(store.name, fields, scale);
  const save = () => {
    const now = new Date().toISOString();
    write(store, record, {
      ...fields, id: record?.id ?? crypto.randomUUID(), revision: (record?.revision ?? 0) + 1,
      createdAt: record?.createdAt ?? now, updatedAt: now,
    });
    done();
  };
  const parent = parents[store.name];
  if (!parent) {
    save();
    return;
  }
  const [name, key] = parent;
  const request = tx.objectStore(name).getKey(fields[key]);
  request.onsuccess = guard(() => {
    if (!request.result) throw new StudyError("missingParent");
    save();
  });
}

function deleteRecord(tx, store, record, guard, done, write) {
  const remove = () => {
    write(store, record);
    done();
  };
  const dependentStores = children[store.name];
  if (!dependentStores) {
    remove();
    return;
  }
  const requests = dependentStores.map(name => tx.objectStore(name).index(parents[name][1]).count(record.id));
  requests.at(-1).onsuccess = guard(() => {
    if (requests.some(request => request.result > 0)) {
      throw new StudyError(store.name === "terms" ? "termHasCourses" : "courseHasRecords");
    }
    remove();
  });
}

function setScale(tx, id, previous, guard, done, write) {
  const scale = tx.objectStore("gradeScales").get(id);
  const courses = tx.objectStore("courses").getAll();
  courses.onsuccess = guard(() => {
    if (!scale.result) throw new StudyError("invalidGrade");
    if (!scaleFitsCourses(scale.result, courses.result)) throw new StudyError("scaleHasGrades");
    write(tx.objectStore("studyPreferences"), previous, { id: "study", gradeScaleId: id });
    done();
  });
}

export function changeStudy(database, command, generation) {
  const { action, entry, fields, scaleId, store: name } = command;
  if (action !== "scale" && !studyRecords.includes(name)) throw new StudyError("conflict");
  return workspaceWrite(database, (tx, complete, guard, write) => {
    const meta = tx.objectStore("meta");
    const state = meta.get("state");
    const prefs = tx.objectStore("studyPreferences").get("study");
    prefs.onsuccess = guard(() => {
      if (state.result?.restoreGeneration !== generation || !prefs.result) throw new StudyError("conflict");
      if ((action === "scale" || (action === "save" && name === "courses")) && prefs.result.gradeScaleId !== scaleId) {
        throw new StudyError("conflict");
      }
      const done = () => {
        meta.put({ ...state.result, dataRevision: state.result.dataRevision + 1 });
        complete();
      };
      if (action === "scale") {
        setScale(tx, command.newScaleId, prefs.result, guard, done, write);
        return;
      }
      const store = tx.objectStore(name);
      const scale = tx.objectStore("gradeScales").get(prefs.result.gradeScaleId);
      if (action === "save" && !entry) {
        scale.onsuccess = guard(() => saveRecord(tx, store, fields, undefined, scale.result, guard, done, write));
        return;
      }
      if (!entry) throw new StudyError("conflict");
      const request = store.get(entry.id);
      request.onsuccess = guard(() => {
        const record = request.result;
        if (!record || record.revision !== entry.revision) throw new StudyError("conflict");
        if (action === "delete") deleteRecord(tx, store, record, guard, done, write);
        else if (action === "save") saveRecord(tx, store, fields, record, scale.result, guard, done, write);
        else throw new StudyError("conflict");
      });
    });
  });
}
