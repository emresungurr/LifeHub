import assert from "node:assert/strict";
import test from "node:test";
import { reportTrend } from "../public/src/charts.js";

test("Home chart keeps exact minor-unit totals through a year boundary and ignores income", () => {
  const entry = (date, amountMinor, kind = "expense") => ({ date, amountMinor, kind });
  const records = [
    entry("2025-09-25", 500), entry("2025-12-31", 33),
    entry("2026-01-10", 1), entry("2026-01-27", 999999, "income"),
    entry("2026-02-01", 900), entry("2026-02-28", 100),
    entry("2026-03-01", 2000),
  ];
  const long = reportTrend(records, "2026-02", 6);
  assert.equal(long.length, 6);
  assert.deepEqual(long[0], { month: "2025-09", spent: 500n, height: 50 });
  assert.deepEqual(reportTrend(records, "2026-02", 3), [
    { month: "2025-12", spent: 33n, height: 3 },
    { month: "2026-01", spent: 1n, height: 2 },
    { month: "2026-02", spent: 1000n, height: 100 },
  ]);
});

test("Home chart safely handles empty ranges and caps the scale to the selected months", () => {
  assert.ok(reportTrend([], "2026-06", 6).every(({ spent, height }) => spent === 0n && height === 0));
  const transactions = [
    { kind: "expense", date: "2025-12-20", amountMinor: 100000 },
    { kind: "expense", date: "2026-03-10", amountMinor: 2500 },
  ];
  assert.equal(reportTrend(transactions, "2026-03", 6).at(-1).height, 2);
  assert.equal(reportTrend(transactions, "2026-03", 3).at(-1).height, 100);
});
