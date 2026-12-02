import assert from "node:assert/strict";
import { test } from "node:test";
import { makeBackup, validateBackup } from "../public/src/core/backup.js";
import { emptyFinance } from "../public/src/modules/finance/model.js";
import {
  emptyStudy, scaleFitsCourses, selectedScale, studyFieldsFromForm, validateStudyFields, weightedGpa,
} from "../public/src/modules/study/model.js";

import { emptyVault } from "../public/src/modules/vault/model.js";

import { emptyPlanner } from "../public/src/modules/planner/model.js";

const timestamp = "2026-12-01T09:00:00.000Z";
const preferences = { id: "preferences", locale: "tr", theme: "dark" };
const record = (index, fields) => ({
  id: `d0000000-0000-4000-8000-00000000000${index}`,
  revision: 1, createdAt: timestamp, updatedAt: timestamp, ...fields,
});

function fixture() {
  const study = emptyStudy();
  const term = record(1, { name: "Fall", startDate: "2026-09-01", endDate: null });
  const course = record(2, { termId: term.id, name: "Writing", code: "", credits: 3, gradeCode: "A" });
  study.terms.push(term);
  study.courses.push(course);
  study.exams.push(record(3, { courseId: course.id, title: "Final", date: "2026-12-20", time: "14:30", location: "" }));
  study.studySessions.push(record(4, { courseId: course.id, date: "2026-12-01", minutes: 45, note: "Revision" }));
  return study;
}

test("weighted GPA excludes ungraded credits, includes failing grades and rounds only in the UI", () => {
  const scale = selectedScale(emptyStudy());
  assert.deepEqual(weightedGpa([], scale), { credits: 0, gpa: null });
  assert.deepEqual(weightedGpa([{ credits: 5, gradeCode: null }], scale), { credits: 0, gpa: null });
  assert.deepEqual(weightedGpa([{ credits: 1, gradeCode: "F" }], scale), { credits: 1, gpa: 0 });
  assert.deepEqual(weightedGpa([
    { credits: 3, gradeCode: "A" }, { credits: 1.5, gradeCode: "B" },
    { credits: 1, gradeCode: "F" }, { credits: 7, gradeCode: null },
  ], scale), { credits: 5.5, gpa: 16.5 / 5.5 });
  assert.equal(weightedGpa([{ credits: 3, gradeCode: "B+" }, { credits: 2, gradeCode: "A" }], scale).gpa,
    (3 * 3.3 + 2 * 4) / 5);
});

test("grade scale switching requires compatible grade codes", () => {
  const study = fixture();
  const [letters, doubleLetters] = study.gradeScales;
  assert.equal(scaleFitsCourses(letters, study.courses), true);
  assert.equal(scaleFitsCourses(doubleLetters, study.courses), false);
  assert.equal(scaleFitsCourses(doubleLetters, [{ ...study.courses[0], gradeCode: null }]), true);
  assert.deepEqual(weightedGpa([{ credits: 3, gradeCode: "BA" }], doubleLetters), { credits: 3, gpa: 3.5 });
});

test("validates date boundaries, reversed terms, invalid credits, time and study duration", () => {
  const study = fixture();
  const scale = selectedScale(study);
  const entry = studyFieldsFromForm("courses", { ...study.courses[0], credits: "2,5" });
  assert.equal(entry.credits, 2.5);
  validateStudyFields("courses", entry, scale);
  const options = [
    ["terms", { ...study.terms[0], endDate: "2026-08-31" }, "invalidDates"],
    ["courses", { ...entry, credits: 0 }, "invalidCredits"],
    ["courses", { ...entry, credits: Infinity }, "invalidCredits"],
    ["courses", { ...entry, gradeCode: "ZZ" }, "invalidGrade"],
    ["exams", { ...study.exams[0], date: "2026-02-29" }, "invalidDates"],
    ["exams", { ...study.exams[0], time: "24:00" }, "invalidTime"],
    ["studySessions", { ...study.studySessions[0], minutes: 1.5 }, "invalidMinutes"],
  ];
  for (const [store, fields, code] of options) {
    assert.throws(() => validateStudyFields(store, fields, scale), { code });
  }
  validateStudyFields("exams", { ...study.exams[0], date: "2028-02-29", time: "00:00" }, scale);
});

test("a v5 backup round-trips Study and Finance and rejects dangling or corrupted Study records", () => {
  const backup = makeBackup({ settings: [preferences], ...emptyFinance(), ...fixture(), ...emptyVault(), ...emptyPlanner() }, new Date(timestamp));
  assert.equal(backup.schemaVersion, 5);
  assert.deepEqual(validateBackup(JSON.parse(JSON.stringify(backup))), backup);

  for (const mutate of [
    stores => stores.terms.pop(),
    stores => stores.courses.pop(),
    stores => stores.exams.push(stores.exams[0]),
    stores => { stores.studyPreferences[0].gradeScaleId = "doubleLetters4"; },
    stores => { stores.gradeScales[0].grades.A = 10; },
  ]) {
    const candidate = structuredClone(backup);
    mutate(candidate.stores);
    assert.throws(() => validateBackup(candidate), { code: "invalidBackup" });
  }
});

test("schema v2 still imports without Study and preserves its Finance currency", () => {
  const finance = emptyFinance();
  finance.financePreferences[0].currency = "EUR";
  const value = {
    format: "lifehub-backup", formatVersion: 1, schemaVersion: 2, exportedAt: timestamp,
    stores: { settings: [preferences], ...finance },
  };
  assert.deepEqual(validateBackup(value), value);
  assert.equal(validateBackup(value).stores.terms, undefined);
});

test("study periods use local civil dates and seven-day month buckets", async () => {
  const { studyBuckets } = await import("../public/src/modules/study/visuals.js");
  const logs = [
    { date: "2028-02-24", minutes: 20 },
    { date: "2028-02-29", minutes: 40 },
    { date: "2028-03-01", minutes: 75 },
    { date: "2028-03-02", minutes: 10 },
  ];
  const weekly = studyBuckets(logs, "2028-03-01", false);
  assert.equal(weekly.length, 7);
  assert.equal(weekly[0].from, "2028-02-24");
  assert.equal(weekly.reduce((sum, bucket) => sum + bucket.minutes, 0), 135);
  const monthly = studyBuckets(logs, "2028-02-29", true);
  assert.deepEqual(monthly.at(-1), { from: "2028-02-29", to: "2028-02-29", minutes: 40 });
  assert.equal(monthly.reduce((sum, bucket) => sum + bucket.minutes, 0), 60);
});
