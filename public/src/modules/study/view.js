import { gpaChart, studyTimeChart } from "./visuals.js";
import { progressRing } from "../../charts.js";
import { civilDayDistance } from "../planner/model.js";
import { el, icon, page, pageHeader } from "../../ui.js";
import { selectedScale, weightedGpa } from "./model.js";

export const studyViews = ["overview", "planning", "exams", "sessions"];

const labels = {
  terms: ["addTerm", "editTerm"],
  courses: ["addCourse", "editCourse"],
  exams: ["addExam", "editExam"],
  studySessions: ["addSession", "editSession"],
};

function control(label, action, { store, id, term, name, primary } = {}) {
  return el("button", {
    type: "button", class: `button ${primary ? "primary" : "secondary"}${action === "delete" ? " quiet-danger" : ""}`,
    "data-study": action, "data-store": store, "data-record": id, "data-term": term,
    "data-focus": `study-${action}-${store ?? "scale"}-${id ?? term ?? ""}`,
    "aria-label": name ? `${label} · ${name}` : null,
  }, label);
}

function panel(title, content, ...actions) {
  return el("section", { class: "panel study-panel" },
    el("header", { class: "study-panel-heading" }, el("h2", {}, title),
      actions.length ? el("div", { class: "button-group" }, actions) : null),
    content);
}

function actions(words, store, record, name) {
  const attributes = { store, id: record.id, name };
  return el("div", { class: "button-group study-actions" },
    control(words.edit, "edit", attributes), control(words.delete, "delete", attributes));
}

function row(title, details, tools, note, source) {
  return el("li", { class: "study-row", "data-source": source },
    el("div", {},
      el("strong", {}, title),
      details.length ? el("p", { class: "muted" }, details.join(" · ")) : null,
      note ? el("p", { class: "study-note" }, note) : null),
    tools);
}

function list(rows, message) {
  return rows.length ? el("ul", { class: "study-list" }, rows) : el("p", { class: "muted study-empty" }, message);
}

function formatters(locale) {
  const shortDay = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" });
  const amount = new Intl.NumberFormat(locale, { maximumSignificantDigits: 8 });
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "always" });
  const gpa = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return {
    shortDay: value => shortDay.format(new Date(`${value}T00:00:00Z`)),
    day: value => day.format(new Date(`${value}T00:00:00Z`)),
    time: value => time.format(new Date(`2000-01-01T${value}:00Z`)),
    amount: value => amount.format(value),
    gpa: value => gpa.format(value),
    relativeDay: value => relative.format(value, "day"),
  };
}

function grades(words, result, format) {
  if (result.gpa === null) return el("p", { class: "muted" }, words.noGrades);
  return el("div", { class: "study-grade" },
    el("strong", { class: "study-score" }, `${format.gpa(result.gpa)} / ${format.gpa(4)}`),
    el("span", { class: "muted" }, `${words.creditsIncluded} · ${format.amount(result.credits)}`));
}

function orderedTerms(terms) {
  return [...terms].sort((first, second) => (second.startDate ?? "").localeCompare(first.startDate ?? "")
    || first.name.localeCompare(second.name));
}

function upcomingExams(study, today) {
  return study.exams.filter(record => record.date >= today)
    .sort((first, second) => first.date.localeCompare(second.date) || (first.time ?? "").localeCompare(second.time ?? ""));
}

function countdown(exam, today, experience, format) {
  const days = civilDayDistance(today, exam.date);
  return days === 0 ? experience.examToday : format.relativeDay(days);
}

function overview(study, words, format, today, experience, refinement) {
  const scale = selectedScale(study);
  const byTerm = new Map(study.terms.map(term => [term.id, []]));
  for (const course of study.courses) byTerm.get(course.termId)?.push(course);
  const cumulative = weightedGpa(study.courses, scale);
  const graded = study.courses.filter(course => course.gradeCode !== null).length;
  const total = study.courses.length;
  const next = upcomingExams(study, today)[0];
  return el("div", { class: "study-grid study-insights" },
    el("section", { class: "panel study-hero" }, el("h2", {}, words.cumulative),
      el("div", { class: "study-visual" },
        cumulative.gpa === null ? null : progressRing(cumulative.gpa, 4),
        grades(words, cumulative, format)),
      el("p", { class: "muted small" }, words.estimate)),
    el("section", { class: "panel academic-progress" }, el("h2", {}, experience.academicProgress),
      el("p", { class: "study-progress-copy" },
        experience.gradedCourses.replace("{graded}", format.amount(graded)).replace("{total}", format.amount(total))),
      total > 0 ? el("progress", { value: graded, max: total, "aria-label": experience.academicProgress }) : null),
    el("section", { class: "panel next-exam" }, el("h2", {}, experience.nextExam),
      next ? el("div", {},
        el("a", { href: `#/study/exams/${next.id}`, "data-focus": "study-next-exam" }, next.title, icon("arrow-up-right")),
        el("p", { class: "muted small" }, `${format.day(next.date)} · ${countdown(next, today, experience, format)}`))
        : el("p", { class: "muted" }, words.noExams)),
    gpaChart([...study.terms].sort((first, second) => (first.startDate ?? first.createdAt).localeCompare(second.startDate ?? second.createdAt)), study.courses, scale, format, refinement, words.noGrades),
    panel(words.termGpa, list(orderedTerms(study.terms).map(term => row(term.name, [],
      grades(words, weightedGpa(byTerm.get(term.id), scale), format))), words.noTerms)),
    panel(words.gradeScale, el("div", { class: "study-stack" },
      el("p", {}, words[scale.id]), el("p", { class: "muted small" }, words.scaleWarning)),
      control(words.changeScale, "scale")),
  );
}

function planning(study, words, format) {
  const addTerm = control(words.addTerm, "new", { store: "terms", primary: true });
  return el("div", { class: "study-stack" },
    el("div", { class: "study-panel-heading" }, el("h2", {}, words.terms), addTerm),
    study.terms.length ? orderedTerms(study.terms).map(term => {
      const details = [];
      if (term.startDate) details.push(format.day(term.startDate));
      if (term.endDate) details.push(format.day(term.endDate));
      const matches = study.courses.filter(record => record.termId === term.id);
      const termCard = panel(term.name, el("div", {},
        details.length ? el("p", { class: "muted" }, details.join(" – ")) : null,
        list(matches.map(course => row(course.name, [
          course.code, `${words.credits} ${format.amount(course.credits)}`, course.gradeCode ?? words.ungraded,
        ].filter(Boolean), actions(words, "courses", course, course.name), null, `courses:${course.id}`)), words.noCourses)),
        control(words.addCourse, "new", { store: "courses", term: term.id, name: term.name }),
        control(words.edit, "edit", { store: "terms", id: term.id, name: term.name }),
        control(words.delete, "delete", { store: "terms", id: term.id, name: term.name }));
      termCard.dataset.source = `terms:${term.id}`;
      return termCard;
    }) : el("div", { class: "panel" }, el("p", { class: "muted" }, words.noTerms)),
  );
}

function exams(study, words, format, today, experience) {
  const names = new Map(study.courses.map(course => [course.id, course.name]));
  const compare = (first, second) => first.date.localeCompare(second.date) || (first.time ?? "").localeCompare(second.time ?? "");
  const examRow = record => row(record.title, [
    names.get(record.courseId), format.day(record.date), record.time && format.time(record.time), record.location,
    record.date >= today ? countdown(record, today, experience, format) : null,
  ].filter(Boolean), actions(words, "exams", record, record.title), null, `exams:${record.id}`);
  return el("div", { class: "study-grid" },
    panel(words.upcomingExams, list(upcomingExams(study, today).map(examRow),
      study.courses.length ? words.noExams : words.noExamCourse),
      ...(study.courses.length ? [control(words.addExam, "new", { store: "exams", primary: true })] : [])),
    panel(words.pastExams, list(study.exams.filter(record => record.date < today)
      .sort((first, second) => compare(second, first)).map(examRow), words.noPastExams)),
  );
}

function sessions(study, words, format, today, experience, refinement) {
  const names = new Map(study.courses.map(course => [course.id, course.name]));
  const total = study.studySessions.reduce((sum, session) => sum + session.minutes, 0);
  const rows = [...study.studySessions].sort((first, second) => second.date.localeCompare(first.date))
    .map(session => row(names.get(session.courseId), [
      format.day(session.date), `${format.amount(session.minutes)} ${words.minutes.toLocaleLowerCase()}`,
    ], actions(words, "studySessions", session, names.get(session.courseId)), session.note, `studySessions:${session.id}`));
  return el("div", { class: "study-stack" },
    el("div", { class: "study-grid" },
      studyTimeChart(study.studySessions, today, false, format, refinement.weekStudy, refinement.minutes, refinement.noPeriodLogs),
      studyTimeChart(study.studySessions, today, true, format, refinement.monthStudy, refinement.minutes, refinement.noPeriodLogs)),
    panel(words.sessions, el("div", {},
    total ? el("p", { class: "muted" }, `${words.totalStudy} · ${format.amount(total)} ${words.minutes.toLocaleLowerCase()}`) : null,
    list(rows, study.courses.length ? words.noSessions : words.noSessionCourse)),
    ...(study.courses.length ? [control(words.addSession, "new", { store: "studySessions", primary: true })] : [])));
}

export function studyPage({ study, text, locale, view, today, loading, notice }) {
  const words = text.academic;
  const heading = pageHeader(text.study, text.studySummary);
  if (!study) return page(heading, panel(words.overview, el("p", { class: "muted" }, loading ? words.loading : words.unavailable)));
  const format = formatters(locale);
  const views = { overview, planning, exams, sessions };
  return page(heading,
    el("div", { class: "study-switch", role: "group", "aria-label": text.study },
      studyViews.map(key => el("button", {
        type: "button", "data-study": "view", "data-view": key, "data-focus": `study-view-${key}`,
        "aria-pressed": String(key === view),
      }, words[key]))),
    notice ? el("p", { class: "feedback study-status" }, words[notice]) : null,
    views[view](study, words, format, today, text.experience, text.refinement),
  );
}

function field(label, name, value, attributes = {}) {
  return el("label", { class: "study-field" }, label, el("input", { name, value: value ?? "", ...attributes }));
}

function select(label, name, options, value, attributes = {}) {
  return el("label", { class: "study-field" }, label,
    el("select", { name, ...attributes }, options.map(([id, title]) =>
      el("option", { value: id, selected: id === value }, title))));
}

function dateField(label, name, value, required = false) {
  return field(label, name, value, { type: "date", min: "0001-01-01", max: "9999-12-31", required });
}

function fieldsFor(store, study, words, record, term, locale, today) {
  if (store === "terms") return [
    field(words.name, "name", record?.name, { required: true, maxlength: 100, autofocus: true }),
    dateField(words.startDate, "startDate", record?.startDate),
    dateField(words.endDate, "endDate", record?.endDate),
  ];
  if (store === "courses") {
    const value = record
      ? new Intl.NumberFormat(locale, { useGrouping: false, maximumSignificantDigits: 17 }).format(record.credits) : "";
    const format = formatters(locale);
    return [
      select(words.term, "termId", study.terms.map(item => [item.id, item.name]), record?.termId ?? term),
      field(words.name, "name", record?.name, { required: true, maxlength: 100, autofocus: true }),
      field(words.code, "code", record?.code, { maxlength: 40 }),
      field(words.credits, "credits", value, { required: true, inputmode: "decimal" }),
      select(words.grade, "gradeCode", [["", words.ungraded], ...Object.entries(selectedScale(study).grades)
        .map(([code, point]) => [code, `${code} · ${format.amount(point)}`])], record?.gradeCode ?? ""),
    ];
  }
  const course = select(words.course, "courseId", study.courses.map(item => [item.id,
    [item.code, item.name, study.terms.find(termRecord => termRecord.id === item.termId)?.name].filter(Boolean).join(" · "),
  ]), record?.courseId, { autofocus: true });
  if (store === "exams") return [
    course,
    field(words.title, "title", record?.title, { required: true, maxlength: 100 }),
    dateField(words.date, "date", record?.date ?? today, true),
    field(words.time, "time", record?.time, { type: "time" }),
    field(words.location, "location", record?.location, { maxlength: 120 }),
  ];
  return [
    course,
    dateField(words.date, "date", record?.date ?? today, true),
    field(words.minutes, "minutes", record?.minutes, { required: true, type: "number", min: 1, max: 1440, step: 1 }),
    el("label", { class: "study-field" }, words.note, el("textarea", { name: "note", maxlength: 1000, rows: 3 }, record?.note ?? "")),
  ];
}

export function studyForm({ text, study, locale, today, draft }) {
  const { action, store, record, term } = draft;
  const words = text.academic;
  let title;
  let fields;
  if (action === "delete") {
    title = words.deleteTitle;
    fields = [el("p", { class: "muted" }, words.deleteConfirm)];
  } else if (action === "scale") {
    title = words.changeScaleTitle;
    fields = [el("p", { class: "muted" }, words.scaleWarning),
      select(words.gradeScale, "gradeScaleId", study.gradeScales.map(scale => [scale.id, words[scale.id]]),
        selectedScale(study).id, { autofocus: true })];
  } else {
    title = words[labels[store][record ? 1 : 0]];
    fields = fieldsFor(store, study, words, record, term, locale, today);
  }
  return [
    el("h2", { id: "study-dialog-title" }, title),
    el("form", { class: "study-form" }, fields,
      el("p", { role: "alert", class: "feedback error", tabindex: "-1", hidden: true }),
      el("div", { class: "button-group" },
        el("button", { type: "button", class: "button secondary", "data-study": "cancel", autofocus: action === "delete" }, text.cancel),
        el("button", { type: "submit", class: `button ${action === "delete" ? "danger" : "primary"}` },
          action === "delete" ? words.delete : words.save))),
  ];
}
