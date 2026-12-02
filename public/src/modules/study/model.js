import { exactKeys, uuidPattern, validDate, validInstant } from "../../core/validation.js";

export const studyRecords = ["terms", "courses", "exams", "studySessions"];
export const studyStores = ["studyPreferences", "gradeScales", ...studyRecords];

const builtInScales = [
  {
    id: "letters4", name: "Letter grades (4.0)",
    grades: { "A": 4, "A-": 3.7, "B+": 3.3, "B": 3, "B-": 2.7, "C+": 2.3, "C": 2, "C-": 1.7, "D+": 1.3, "D": 1, "F": 0 },
  },
  {
    id: "doubleLetters4", name: "Double-letter grades (4.0)",
    grades: { "AA": 4, "BA": 3.5, "BB": 3, "CB": 2.5, "CC": 2, "DC": 1.5, "DD": 1, "FD": 0.5, "FF": 0 },
  },
];

export class StudyError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function emptyStudy() {
  return {
    studyPreferences: [{ id: "study", gradeScaleId: builtInScales[0].id }],
    gradeScales: builtInScales.map(scale => ({ ...scale, grades: { ...scale.grades } })),
    terms: [], courses: [], exams: [], studySessions: [],
  };
}

export function selectedScale(study) {
  return study.gradeScales.find(scale => scale.id === study.studyPreferences[0].gradeScaleId);
}

export function scaleFitsCourses(scale, courses) {
  return courses.every(course => course.gradeCode === null || Object.hasOwn(scale.grades, course.gradeCode));
}

export function weightedGpa(courses, scale) {
  let credits = 0;
  let weightedPoints = 0;
  for (const course of courses) {
    if (course.gradeCode === null || !Object.hasOwn(scale.grades, course.gradeCode)) continue;
    credits += course.credits;
    weightedPoints += course.credits * scale.grades[course.gradeCode];
  }
  return { credits, gpa: credits === 0 ? null : weightedPoints / credits };
}

const fields = {
  terms: ["name", "startDate", "endDate"],
  courses: ["termId", "name", "code", "credits", "gradeCode"],
  exams: ["courseId", "title", "date", "time", "location"],
  studySessions: ["courseId", "date", "minutes", "note"],
};

function isId(value) {
  return typeof value === "string" && uuidPattern.test(value);
}

function validText(value, maximum, minimum = 0) {
  return typeof value === "string" && value === value.trim() && value.length >= minimum && value.length <= maximum;
}

export function validateStudyFields(store, record, scale) {
  if (store === "terms") {
    if (!validText(record.name, 100, 1)) throw new StudyError("invalidName");
    if ((record.startDate !== null && !validDate(record.startDate))
      || (record.endDate !== null && !validDate(record.endDate))
      || (record.startDate !== null && record.endDate !== null && record.startDate > record.endDate)) {
      throw new StudyError("invalidDates");
    }
  } else if (store === "courses") {
    if (!isId(record.termId)) throw new StudyError("missingParent");
    if (!validText(record.name, 100, 1) || !validText(record.code, 40)) throw new StudyError("invalidName");
    if (!Number.isFinite(record.credits) || record.credits <= 0 || record.credits > Number.MAX_SAFE_INTEGER) {
      throw new StudyError("invalidCredits");
    }
    if (record.gradeCode !== null
      && (typeof record.gradeCode !== "string" || !Object.hasOwn(scale.grades, record.gradeCode))) {
      throw new StudyError("invalidGrade");
    }
  } else {
    if (!isId(record.courseId)) throw new StudyError("missingParent");
    if (!validDate(record.date)) throw new StudyError("invalidDates");
    if (store === "exams") {
      if (!validText(record.title, 100, 1)) throw new StudyError("invalidName");
      if (!validText(record.location, 120)) throw new StudyError("invalidText");
      if (record.time !== null
        && (typeof record.time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(record.time))) {
        throw new StudyError("invalidTime");
      }
    } else {
      if (!Number.isSafeInteger(record.minutes) || record.minutes < 1 || record.minutes > 1440) {
        throw new StudyError("invalidMinutes");
      }
      if (!validText(record.note, 1000)) throw new StudyError("invalidText");
    }
  }
}

export function studyFieldsFromForm(store, input) {
  if (store === "terms") {
    return { name: input.name.trim(), startDate: input.startDate || null, endDate: input.endDate || null };
  }
  if (store === "courses") {
    const cleaned = input.credits.trim();
    const credits = /^\d+(?:[.,]\d+)?$/.test(cleaned) ? Number(cleaned.replace(",", ".")) : NaN;
    return { termId: input.termId, name: input.name.trim(), code: input.code.trim(), credits, gradeCode: input.gradeCode || null };
  }
  if (store === "exams") {
    return { courseId: input.courseId, title: input.title.trim(), date: input.date, time: input.time || null, location: input.location.trim() };
  }
  const minutes = /^\d+$/.test(input.minutes) ? Number(input.minutes) : NaN;
  return { courseId: input.courseId, date: input.date, minutes, note: input.note.trim() };
}

function checkBackupScale(record, expected) {
  if (!exactKeys(record, ["id", "name", "grades"]) || record.name !== expected.name
    || !exactKeys(record.grades, Object.keys(expected.grades))
    || Object.entries(expected.grades).some(([code, points]) => points !== record.grades[code])) {
    throw new StudyError("invalidBackup");
  }
}

export function validateStudy(stores) {
  const { studyPreferences, gradeScales } = stores;
  if (!Array.isArray(studyPreferences) || studyPreferences.length !== 1
    || !exactKeys(studyPreferences[0], ["id", "gradeScaleId"]) || studyPreferences[0].id !== "study"
    || !Array.isArray(gradeScales) || gradeScales.length !== builtInScales.length) {
    throw new StudyError("invalidBackup");
  }
  const result = emptyStudy();
  for (const scale of result.gradeScales) checkBackupScale(gradeScales.find(record => record?.id === scale.id), scale);
  const { gradeScaleId } = studyPreferences[0];
  const scale = result.gradeScales.find(item => item.id === gradeScaleId);
  if (!scale) throw new StudyError("invalidBackup");
  result.studyPreferences[0].gradeScaleId = gradeScaleId;

  const ids = {};
  for (const store of studyRecords) {
    if (!Array.isArray(stores[store])) throw new StudyError("invalidBackup");
    const keys = ["id", "createdAt", "updatedAt", "revision", ...fields[store]];
    ids[store] = new Set();
    result[store] = stores[store].map(record => {
      if (!exactKeys(record, keys) || !isId(record.id) || ids[store].has(record.id)
        || !validInstant(record.createdAt) || !validInstant(record.updatedAt)
        || !Number.isSafeInteger(record.revision) || record.revision < 1) throw new StudyError("invalidBackup");
      validateStudyFields(store, record, scale);
      const hasParent = store === "terms" || (store === "courses"
        ? ids.terms.has(record.termId) : ids.courses.has(record.courseId));
      if (!hasParent) throw new StudyError("invalidBackup");
      ids[store].add(record.id);
      return Object.fromEntries(keys.map(key => [key, record[key]]));
    });
  }
  return result;
}
