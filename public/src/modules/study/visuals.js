import { barChart } from "../../charts.js";
import { el } from "../../ui.js";
import { civilDayDistance, shiftCivilDay } from "../planner/model.js";
import { weightedGpa } from "./model.js";

export function studyBuckets(logs, today, monthly) {
  const start = monthly ? today.slice(0, 7) + "-01" : shiftCivilDay(today, -6) ?? "0001-01-01";
  const size = monthly ? 7 : 1;
  const buckets = [];
  for (let offset = 0, days = civilDayDistance(start, today); offset <= days; offset += size) {
    buckets.push({ from: shiftCivilDay(start, offset), to: shiftCivilDay(start, Math.min(days, offset + size - 1)), minutes: 0 });
  }
  for (const log of logs) {
    if (log.date >= start && log.date <= today) buckets[Math.floor(civilDayDistance(start, log.date) / size)].minutes += log.minutes;
  }
  return buckets;
}

export function gpaChart(terms, courses, scale, format, words, empty) {
  const byTerm = new Map(terms.map(term => [term.id, []]));
  for (const course of courses) byTerm.get(course.termId)?.push(course);
  const points = terms.map(term => ({ term, gpa: weightedGpa(byTerm.get(term.id), scale).gpa }))
    .filter(point => point.gpa !== null);
  return el("section", { class: "panel study-chart gpa-chart" }, el("h2", {}, words.gpaTrend),
    points.length ? barChart(points.map(({ term, gpa }) => ({
      name: term.name, caption: term.name, amount: format.gpa(gpa), height: gpa * 25, key: term.id,
    })), words.gpaTrend, [4, 8 / 3, 4 / 3, 0].map(format.gpa)) : el("p", { class: "muted" }, empty));
}

export function studyTimeChart(logs, today, monthly, format, label, minutes, empty) {
  const buckets = studyBuckets(logs, today, monthly);
  const peak = Math.max(...buckets.map(bucket => bucket.minutes));
  return el("section", { class: "panel study-chart" }, el("h2", {}, label),
    peak ? barChart(buckets.map(({ from, to, minutes: duration }) => ({
      name: from === to ? format.day(from) : `${format.day(from)} – ${format.day(to)}`,
      caption: from === to ? format.shortDay(from) : `${from.slice(-2)}–${to.slice(-2)}`,
      amount: `${format.amount(duration)} ${minutes}`, height: duration * 100 / peak, key: from,
    })), label, [peak, Math.round(peak * 2 / 3), Math.round(peak / 3), 0]
      .map(value => `${format.amount(value)} ${minutes}`)) : el("p", { class: "muted" }, empty));
}
